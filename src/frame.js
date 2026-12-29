// The only integration point for the pinned EmulatorJS runtime.
let emulator;
let runtimeLoaded;

function loadRuntime(dataPath) {
  if (runtimeLoaded) return runtimeLoaded;
  runtimeLoaded = new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = new URL("emulator.min.css", dataPath);
    document.head.append(css);
    const script = document.createElement("script");
    script.src = new URL("emulator.min.js", dataPath);
    script.onload = resolve;
    script.onerror = () => reject(new Error("bootstrap.vendor"));
    document.head.append(script);
  });
  return runtimeLoaded;
}

function asset(name, body) {
  return new File([body], name, {type: "application/zip"});
}

window.arcadeRuntime = {
  async boot(session, callbacks) {
    const {profile, pack, bios, biosName, parent, settings, dataPath, audit, filter, color, rom, volume, sram} = session;
    document.documentElement.dataset.filter = filter;
    window.EJS_DEBUG_XX = audit;
    await loadRuntime(dataPath);
    if (typeof window.EmulatorJS !== "function") throw new Error("bootstrap.vendor");

    // Supply the already-verified ZIP as a File so the core sees its canonical
    // shortname. Firmware travels through the same file object path.
    const options = {
      dataPath: dataPath.href,
      system: profile.core,
      gameUrl: asset(`${pack.driver}.zip`, rom),
      gameName: pack.title,
      startOnLoad: false,
      noAutoFocus: true,
      volume: audit ? 0 : volume,
      color,
      disableDatabases: true,
      disableLocalStorage: true,
      forceLegacyCores: true,
      threads: false,
      cacheLimit: 0,
      controlScheme: profile.controlScheme,
      defaultControllers: {0: {}, 1: {}, 2: {}, 3: {}},
      defaultOptions: settings,
      shaders: {...window.EJS_SHADERS}
    };

    class Runtime extends window.EmulatorJS {
      getCores() {
        const cores = super.getCores();
        const family = profile.controlScheme === "mame" ? "mame" : "arcade";
        if (!cores[family].includes(profile.core)) cores[family].push(profile.core);
        return cores;
      }

      async downloadBios() {
        if (typeof this.Module._get_video_dimensions !== "function") {
          const raster = pack.video;
          this.gameManager.functions.getVideoDimensions = type => type === "aspect"
            ? raster.aspectx / raster.aspecty || 4 / 3 : raster[type] || 0;
          const manager = this.gameManager;
          manager.writeFile("/home/web_user/retroarch/userdata/retroarch.cfg",
            manager.FS.readFile("/home/web_user/.config/retroarch/retroarch.cfg"));
        }
        // MAME 2000 derives its ROM search path from the archive directory.
        // A ZIP placed at the filesystem root leaves that search path empty.
        let directory = "/";
        if (["mame2000", "mame2010"].includes(profile.core)) {
          directory = "/roms/";
          this.gameManager.mkdir(directory);
          const original = this.fileName;
          this.gameManager.FS.rename("/" + original, directory + original);
          this.fileName = directory.slice(1) + original;
        }
        // The pinned BIOS loader treats File as a URL in its caching path.
        // Write the already verified archive where the arcade core looks for it.
        if (bios) this.gameManager.FS.writeFile(directory + biosName, new Uint8Array(bios));
        if (parent) this.gameManager.FS.writeFile(`${directory}${pack.parent}.zip`, new Uint8Array(parent));
      }

      startGameError(message) {
        callbacks.error(message);
        return super.startGameError(message);
      }

      checkForUpdates() {
        // The runtime and core are pinned and checked by the bootstrap script.
      }
    }

    emulator = new Runtime("#game", options);
    if (profile.core !== "mame2003_plus") emulator.on("saveDatabaseLoaded", fs => {
      // The launcher stores SRAM by verified pack and core. Use a private save
      // directory so another core using the same shortname cannot seed it.
      fs.unmount("/data/saves");
      fs.mount(fs.filesystems.MEMFS, {}, "/data/saves");
    });
    const settled = new Promise(resolve => emulator.on("start", resolve));
    emulator.startButtonClicked(emulator.elements.parent.querySelector(".ejs_start_button"));
    await settled;
    if (sram) {
      try { this.loadSram(sram); }
      catch (error) { callbacks.saveError(error.message); }
    }
    callbacks.ready();
  },

  input(player, index, active) {
    if (emulator?.started) emulator.gameManager.simulateInput(player, index, Number(active));
  },

  setPaused(paused) {
    if (emulator?.started) {
      if (paused) emulator.pause();
      else emulator.play();
    }
  },

  supportsSave() {
    return Boolean(emulator?.started && emulator.gameManager.supportsStates());
  },

  frameCount() { return emulator?.started ? emulator.gameManager.getFrameNum() : 0; },
  async verifyBoot(signal) {
    const canvas = new OffscreenCanvas(48, 36);
    const context = canvas.getContext("2d", {willReadFrequently: true});
    let first;
    while (!signal.aborted) {
      await new Promise(resolve => setTimeout(resolve, 750));
      signal.throwIfAborted();
      if (this.frameCount() < 60) continue;
      const bytes = await emulator.gameManager.screenshot();
      signal.throwIfAborted();
      const blob = new Blob([bytes], {type: "image/png"});
      const image = await createImageBitmap(blob);
      const {width, height} = image;
      context.drawImage(image, 0, 0, 48, 36);
      image.close();
      const pixels = context.getImageData(0, 0, 48, 36).data;
      const colors = new Set();
      let lit = 0;
      for (let offset = 0; offset < pixels.length; offset += 4) {
        const [r, g, b] = pixels.subarray(offset, offset + 3);
        colors.add((r >> 4) * 256 + (g >> 4) * 16 + (b >> 4));
        if (Math.max(r, g, b) > 24) lit++;
      }
      if (colors.size < 12 || lit < 104) continue;
      if (first && pixels.some((byte, index) => byte !== first[index])) return {blob, width, height};
      first = pixels;
    }
    signal.throwIfAborted();
  },
  getState() { return emulator.gameManager.getState(); },
  async loadState(state) {
    if (state.byteLength !== this.getState().byteLength) throw new Error("save.incompatible");
    // RetroArch services the queued load in its main loop. A paused WASM
    // loop cannot consume it until the application briefly runs the core.
    const paused = emulator.paused;
    const first = this.frameCount();
    const deadline = performance.now() + 3000;
    emulator.gameManager.loadState(state);
    if (paused) emulator.play();
    try {
      while (this.frameCount() < first + 8) {
        if (performance.now() > deadline) throw new Error("save.loadTimeout");
        await new Promise(resolve => setTimeout(resolve, 10));
        if (paused && this.frameCount() > first + 1
            && this.getState().every((byte, index) => byte === state[index])) return;
      }
    } finally {
      if (paused) emulator.pause();
    }
  },
  getSram() {
    const manager = emulator.gameManager;
    if (!manager.getSaveFilePath()?.startsWith("/data/saves/")) return null;
    return manager.getSaveFile();
  },
  loadSram(data) {
    const manager = emulator.gameManager;
    const path = manager.getSaveFilePath();
    const supported = path?.startsWith("/data/saves/") && manager.getSaveFile();
    if (!supported?.length) throw new Error("save.noSram");
    if (supported.length !== data.byteLength) throw new Error("save.incompatible");
    manager.writeFile(path, new Uint8Array(data));
    manager.loadSaveFiles();
  },
  setVolume(volume) { if (emulator?.started) emulator.setVolume(volume); },
  setFilter(filter) { document.documentElement.dataset.filter = filter; }
};
