# Mandatory visual-research note for future agents

This repository is a **browser-first prototype**. Before implementing or
modifying any user-facing visual surface — canvas layout, cabinet frame,
overlay, control legend, theme, typography, responsive/touch layout, or
error/bootstrap screen — you **must** perform visual research first:

1. Capture screenshots of the current browser build (and of any reference
   direction being targeted) using the browser/visual tooling available in the
   environment.
2. Inspect those images directly; note layout, hierarchy, contrast, spacing,
   scaling behaviour, focus states, and mobile/touch behaviour.
3. Record the observations and design decisions in `research/visual-notes.md`
   before editing UI code.
4. After the change, re-capture and visually verify at desktop and narrow/touch
   viewports.

Do not design UI from text descriptions alone, and do not assume the look of a
native emulator frontend. This gate applies to every future agent working in
this repository.

## Current baseline

- No UI exists yet (`src/` is planned). The first visual-research pass must
  happen before the initial shell is implemented.
