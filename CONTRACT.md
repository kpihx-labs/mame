# Runtime Contract — mame

## Content neutrality

- The harness owns no game titles, driver names, ROM filenames, BIOS labels,
  or content strings in code. All content identity arrives from JSON pack
  manifests referencing immutable files inside `assets/`.
- `assets/`, `work/`, and `target/` are never tracked. A clone without assets
  must still build, validate config, and launch the shell with an explicit
  "bootstrap assets" diagnostic.

## Browser runtime

- Browser-first WebAssembly execution (EmulatorJS / FBNeo WASM) is the single
  supported runtime path. Neo Geo is handled as a content/driver subset of the
  same core; no separate native install or Windows executable is required.
- Rendering, input, audio, saves, and overlays stay inside the browser or
  static web origin; no host service, account, telemetry, or CDN is required.
- Browser-side save state is isolated per origin and never mutates `assets/`.

## JSON configuration

- Every domain in `config/` is a versioned JSON document validated before use:
  `core`, `packs`, `controls`, `display`, `rules`, `i18n`.
- Invalid schema versions, duplicate bindings, missing required fields, or
  unresolved pack references fail fast with actionable errors before launch.
- Unknown optional fields are ignored for forward compatibility; no behaviour
  is hardcoded outside these documents.

## Visual research gate

- Any UI, canvas, overlay, typography, or theme change requires prior visual
  research (capture and inspect screenshots / references, record findings in
  `research/visual-notes.md`) and post-change visual verification.
