#!/usr/bin/env bash
# Build the legacy libretro cores against the pinned EmulatorJS frontend.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
arcade_root=$PWD
arcade_build=$arcade_root/work/legacy-build
arcade_output=$arcade_root/vendor/emulatorjs/data/cores
arcade_sdk=${ARCADE_EMSDK:-$arcade_build/emsdk}
arcade_jobs=${ARCADE_BUILD_JOBS:-6}
mkdir -p "$arcade_build" "$arcade_output/reports"

if (($# == 0)); then set -- mame2000 fbalpha2012 fbalpha2012_neogeo mame2010; fi
for arcade_core; do
  case $arcade_core in
    mame2000|fbalpha2012|fbalpha2012_neogeo|mame2010) ;;
    *) printf 'Unknown core %s\n' "$arcade_core" >&2; exit 2 ;;
  esac
done

arcade_version=$(python3 -c 'import json; print(json.load(open("config/legacy-build.json"))["emscripten"])')
if [[ ! -x "$arcade_sdk/upstream/emscripten/emcc" ]]; then
  if [[ ! -x "$arcade_sdk/emsdk" ]]; then
    git clone --depth 1 https://github.com/emscripten-core/emsdk.git "$arcade_sdk"
  fi
  "$arcade_sdk/emsdk" install "$arcade_version"
  "$arcade_sdk/emsdk" activate "$arcade_version"
fi
# The SDK environment script also supports shells without nounset.
set +u
source "$arcade_sdk/emsdk_env.sh"
set -u
emcc --version | head -1

for arcade_source in frontend "$@"; do
  read -r arcade_repo arcade_ref arcade_sha < <(python3 - "$arcade_source" <<'PY'
import json
import sys
record = json.load(open("config/legacy-build.json"))["sources"][sys.argv[1]]
print(record["repository"], record["revision"], record["sha256"])
PY
  )
  archive="$arcade_build/$arcade_ref.tar.gz"
  if [[ ! -f $archive ]]; then
    curl -fsSL --retry 2 "https://codeload.github.com/$arcade_repo/tar.gz/$arcade_ref" -o "$archive.next"
    mv "$archive.next" "$archive"
  fi
  printf '%s  %s\n' "$arcade_sha" "$archive" | sha256sum --check
  directory="$arcade_build/$arcade_source-$arcade_ref"
  if [[ ! -d $directory ]]; then
    mkdir -p "$directory"
    tar -xzf "$archive" --strip-components=1 -C "$directory"
  fi
  if [[ $arcade_source == frontend ]]; then
    arcade_frontend=$directory
    sed -i 's/LDFLAGS += -O3/LDFLAGS += $(ARCADE_LINK_OPT)/' "$directory/Makefile.emscripten"
    continue
  fi
  makefile=Makefile
  arcade_async=1
  arcade_opt=-O3
  options=(platform=emscripten)
  case $arcade_source in
    mame2000)
      # Match the return type of the frontend's newer libretro-common ABI.
      python3 - "$directory/src/libretro/libretro-common" <<'PY'
import sys
from pathlib import Path
common = Path(sys.argv[1])
header = common / "include/file/file_path.h"
header.write_text(header.read_text().replace("void path_basedir(char *path);", "char *path_basedir(char *path);"))
source = common / "file/file_path.c"
text = source.read_text()
if "void path_basedir(char *path)" in text:
    start = text.index("void path_basedir(char *path)")
    end = text.index("\n}", start)
    function = text[start:end].replace("void path_basedir", "char *path_basedir").replace("return;", "return path;")
    source.write_text(text[:start] + function + "\n   return path;" + text[end:])
PY
      ;;
    fbalpha2012) directory="$directory/svn-current/trunk"; makefile=makefile.libretro ;;
    fbalpha2012_neogeo) makefile=makefile.libretro ;;
    mame2010)
      arcade_async=0
      arcade_opt=-O1
      options=(platform=unix STATIC_LINKING=1 "TARGETLIB=${arcade_source}_libretro_emscripten.bc"
        PTR64=0 FORCE_DRC_C_BACKEND=1 ARCADE_SINGLE_THREADED=1)
      # libc++ does not ship legacy GCC's TR1 header. The traits are standard C++.
      python3 - "$directory" <<'PY'
import sys
from pathlib import Path
directory = Path(sys.argv[1])
path = directory / "src/emu/state.h"
body = path.read_bytes()
for newline in (b"\r\n", b"\n"):
    body = body.replace(b"#include <tr1/type_traits>" + newline + b"#define DEF_NAMESPACE std::tr1",
                        b"#include <type_traits>" + newline + b"#define DEF_NAMESPACE std")
path.write_bytes(body)
header = directory / "src/osd/retro/libretro-common/include/file/file_path.h"
header.write_bytes(header.read_bytes().replace(b"void path_basedir(char *path);", b"char *path_basedir(char *path);"))
makefile = directory / "Makefile.common"
body = makefile.read_bytes()
for newline in (b"\r\n", b"\n"):
    old = b"ifeq ($(platform), wiiu)" + newline + b"OSDCOREOBJS"
    new = b"ifeq ($(ARCADE_SINGLE_THREADED),1)" + newline + b"OSDCOREOBJS"
    body = body.replace(old, new)
makefile.write_bytes(body)
PY
      ;;
  esac

  emmake make -j"$arcade_jobs" -C "$directory" -f "$makefile" "${options[@]}" \
    CC=emcc CXX=em++ AR=emar LD=em++ "GIT_VERSION=\" ${arcade_ref:0:7}\""
  core_object="$directory/${arcade_source}_libretro_emscripten.bc"
  if [[ $arcade_source == mame2010 ]]; then
    # This upstream target produces a relocatable WASM object, not an archive.
    emar rcs "$arcade_build/mame2010-frontend.a" "$core_object"
    core_object="$arcade_build/mame2010-frontend.a"
  fi
  cp "$core_object" "$arcade_frontend/libretro_emscripten.a"
  output_name="${arcade_source}_libretro"
  emmake make -j"$arcade_jobs" -C "$arcade_frontend" -f Makefile.emscripten \
    HAVE_CHD=1 PTHREAD=0 ASYNC="$arcade_async" ARCADE_LINK_OPT="$arcade_opt" \
    WASM=1 HAVE_OPENGLES3=0 STACK_MEMORY=8388608 \
    HEAP_MEMORY=268435456 TARGET="$output_name.js"

  stage="$arcade_build/package-$arcade_source"
  mkdir -p "$stage"
  cp "$arcade_frontend/$output_name.js" "$arcade_frontend/$output_name.wasm" "$stage/"
  printf '{"minimumEJSVersion":"4.2.2","version":"2.0.2"}\n' >"$stage/build.json"
  printf '{"name":"%s","extensions":["zip"],"save":false,"options":{},"repo":"https://github.com/%s"}\n' \
    "$arcade_source" "$arcade_repo" >"$stage/core.json"
  bundle="$arcade_source-legacy-wasm.data"
  package=$(mktemp -d "$stage/pack.XXXXXX")
  (cd "$stage" && 7z a -t7z -mtm=off "$package/$bundle" "$output_name.js" "$output_name.wasm" build.json core.json)
  mv "$package/$bundle" "$arcade_output/$bundle"
  rmdir "$package"
  printf '{"core":"%s","revision":"%s","options":{}}\n' "$arcade_source" "$arcade_ref" \
    >"$arcade_output/reports/$arcade_source.json"
done
