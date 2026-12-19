# Architecture notes

This document describes how **The Free 2D App** is put together. It is a technical reference for contributors and is not shown in the app UI.

## 1. Runtime overview

- **UI:** React 19 + TypeScript + Vite, with a small Zustand store (`src/store.ts`) for UI state.
- **Engine:** a framework-agnostic Canvas 2D engine (`src/engine/StudioEngine.ts`). React never owns artwork pixels; it renders tool options, layers, colour, timeline and modals, and talks to the engine through callbacks in `src/bridge.ts` and `src/engineInstance.ts`.
- **Persistence:** browser IndexedDB database `free2d-gallery` with two object stores: `artworks` (documents + thumbnails) and `journals` (timelapse capture blobs). See `src/gallery.ts` and `src/galleryService.ts`.
- **No backend:** everything runs locally in the browser; there is no account, cloud sync or telemetry.

## 2. Document model and workspaces

A document has:

- **Illustration workspace** — `illustrationFrame`, its own layer stack, active layer id, selection-independent pixels and its own undo/redo stack.
- **Animation workspace** — owns the animation timeline and its own separate layers, plus an `animationInitialized` flag and its own undo/redo stack. It has two interchangeable timeline presentations, stored in `timelineStyle`:
  - **`frames` — frame strip (default):** `frames[]` with `activeFrameId`. Each frame owns a complete layer stack (layer ids, canvases, opacity, blend mode, visibility, lock, alpha-lock, clip).
  - **`layers` — layer tracks (Flash-style):** `layerTracks[]` (bottom → top), each row with layer-level settings `{ name, visible, opacity, blendMode, locked, alphaLock, clipping }` and sorted `keyframes[]` of `{ id, frame, layer }`; plus `layerFrameCount` (columns), `activeTrackId` and `activeColumn`. Every keyframe owns a layer object with its own canvas. The resolved picture of a frame column is built on demand: for each row, the latest keyframe at or before that column is used (held cells point to that keyframe's layer object, so painting on a held cell edits the owning keyframe). Every row always keeps a keyframe at frame 0.
- Shared metadata: title, width, height, fps, play mode, onion-skin settings and the timelapse journal.

New documents can be created as **Illustration** or **Animation**. Animation documents also choose a timeline style (Frame strip or Layer tracks) in the New Artwork dialog.

- An Illustration starts with an empty animation workspace (`frames: []`, `animationInitialized: false`). Nothing done in Animate can alter it until the user switches modes.
- An Animation document starts directly in Animate with a dedicated frame/layer stack that is independent of the Illustration stack. In Layer tracks mode the initial blank frame is immediately converted to one layer row with a keyframe at frame 1.
- The first switch from an Illustration to Animate deep-copies the illustration into frame 1: new frame and layer ids and new canvas elements, so the two workspaces never share mutable state.

Within a frame strip, **+ Add frame** inserts the next frame as a copy of the current frame's layers (so the previous drawing can be tweaked), while **Blank** adds an empty frame. Frames can be reordered and deleted. Within layer tracks, **+ Keyframe** (F6) clones the visible drawing into a new independent keyframe at the playhead, **Blank** (F7) creates an empty keyframe, **Clear** (Shift+F6) removes a keyframe so the cell becomes held (frame 1 clears to a blank keyframe), **Frame** (F5) inserts a plain frame column after the playhead and shifts later keyframes right, and the trash button deletes the active frame column. Row actions mirror the Layers panel: add, rename (double-click), visibility, opacity/blend, lock/alpha lock/clip, duplicate (copy-on-write canvases), move up/down, merge down (composites the union of both rows' keyframe columns), delete. Limits: 600 columns, 64 rows, 1000 keyframes per row.

**Timeline style switching.** `setTimelineStyle` is an undoable history action:

- `frames → layers`: layers are matched across frames by name (duplicate names disambiguated by order). First-seen layer settings become the row settings; each layer drawing becomes that row's keyframe. A layer missing in a frame yields a blank keyframe at the start of the gap (and at frame 0 if absent there) so the composite is preserved. Sources with identical layer settings/order convert losslessly.
- `layers → frames`: every column is materialised as a frame whose layers are fresh metadata objects sharing each resolved keyframe's canvas copy-on-write.
- Both directions clear caches (`frameThumbCache`, ghost cache) and push a timelapse capture. Snapshots carry the timeline style, so undo/redo moves cleanly between presentations.

## 3. History

History is copy-on-write and scoped per workspace:

- `hist.illustrate` and `hist.animate` each hold labelled entries with a byte budget (40 entries, 220 MB).
- Illustration snapshots hold the illustration frame metadata; animation snapshots hold either the frame strip (`frames[]`, `activeFrameId`) or the layer timeline (`layerTracks[]` copies, `layerFrameCount`, `activeTrackId`, `activeColumn`, `timelineStyle`). Layer/keyframe metadata is copied while canvases are shared references.
- Pixel editing clones only the active layer before drawing; duplicating frames or layers and switching timeline styles share canvases until one side is edited.
- Each committed action carries a timelapse **capture token** so the journal can follow undo and redo (see §4).
- UI instrument changes (tool, size, colour, toggles) and playhead/cell selection are not history entries and never enqueue captures.

## 4. Timelapse journal

The timelapse is an always-on, change-driven background recorder (`src/engine/timelapse.ts`).

- **Change-driven:** each committed history action (`pushHistory`) queues exactly one capture job. Idle time queues nothing.
- **Capture pipeline:** the engine renders the committed state of the active workspace onto a private snapshot canvas and hands that canvas to an ordered asynchronous encoder (`canvas.toBlob('image/webp', 0.82)`), scaled to at most 1280 px on the long edge. One job encodes at a time; no raw RGBA frames are retained.
- **Undo/redo tokens:** every action gets a monotonic sequence number and a unique token. The journal keeps:
  - `frames` — visible captures ordered by sequence, each `{ seq, label, blob, width, height }`;
  - `archive` — captures hidden by undo, keyed by token, so redo can restore them at their original position;
  - `hidden` / `dropped` token sets, consulted by pending encode jobs so that rapid undo/redo before a capture finishes encoding cannot misorder, leak, or resurrect frames;
  - `redoStack` — tokens of undone actions in redo order, bounded by the engine's redo limit.
- `undoToken` hides the action's capture (or marks it dropped if still pending); `redoToken` reinserts it at its original sequence; a new action after undo calls `dropToken` on the cleared redo branch, revoking those blobs and object URLs.
- **Thinning:** when the journal exceeds 64 MB or 360 frames, every other older capture is dropped while the **first and newest** captures are always preserved. The newest capture is therefore always the latest state for recovery.
- **UI:** the studio has no recording indicator, pause button or rate selector. Captures are inspected and exported at the end via Export → Timelapse video / GIF…, or a gallery card's Timelapse… action.

## 5. Persistence, autosave and recovery

- **Autosave (documents):** document commits debounce a full project write (1.6 s) to the `artworks` store. Leaving the studio or pressing Ctrl/Cmd+S flushes it.
- **Journal save (lightweight):** timelapse changes separately debounce a journal write (450 ms) to the `journals` store. Journal frames are stored as binary Blobs, not base64.
- **Leaving the studio** flushes both writes and generates a thumbnail from the composited artwork; new artworks created in the studio are inserted into the gallery on first flush.
- **Startup:** `App` opens on My Gallery and lists IndexedDB artwork metadata. Opening a card calls `openArtworkFromGallery(id)`:
  1. read the `artworks` record and load its project payload (`.f2d` v2 loader);
  2. verify the payload decodes on a scratch canvas, with a timeout guard;
  3. if that fails, read the independent `journals` record, walk frames from newest to oldest, decode the first valid Blob, rebuild a single flattened layer named **Recovered capture**, title the document `… (Recovered)`, keep every valid journal frame as timelapse history, show a toast and re-save the recovered result locally.
- **Corruption isolation:** because `artworks` holds project JSON/base64 layer PNGs and `journals` holds raw Blob captures, damage in one store does not destroy the other. A corrupt newest journal frame falls back to the next valid capture.
- **Gallery actions:** open, Timelapse…, Download `.f2d`, Rename, Delete (deletes both the artwork and its journal). Open File imports a local `.f2d` and saves it as a new local artwork when flushed.

## 6. Project file format (`.f2d`)

Version 2 is portable JSON:

```text
{
  format: 'the-free-2d-app', version: 2,
  title, width, height, fps, playMode, onion,
  mode: 'illustrate' | 'animate', animationInitialized,
  activeFrameIndex,
  timelineStyle: 'frames' | 'layers',
  illustration: { layers: [...], activeLayerIndex },        // PNG data URLs + layer metadata
  // frame-strip documents:
  frames: [ { layers: [...], activeLayerIndex } ],
  // layer-track documents (frames is [] to avoid duplicating drawings):
  layerTimeline: {
    frameCount, activeColumn, activeTrackIndex,
    tracks: [ {                                  // bottom -> top
      name, visible, opacity, blendMode, locked, alphaLock, clipping,
      keyframes: [ { frame, png } ]              // each keyframe owns its drawing
    } ]
  },
  timelapse: { fps: 10, frames: [ { webp, label, workspace, seq } ] }
}
```

Legacy version 1 projects (single frame + layers + timelapse) still load. Layer pixel data and layer-timeline keyframes are encoded as PNG data URLs on save; timelapse frames as WebP/PNG data URLs. Layer-track documents are saved without duplicating composed frames; deleting `layerTimeline` or damaging any keyframe PNG makes the project unreadable, which triggers recovery from the independent timelapse journal. Gallery `frameCount` metadata uses `layerTimeline.frameCount` when present.

## 7. Rendering and view transform

- The canvas view renders into one `<canvas class="view-canvas">` sized to the available stage (device pixel ratio up to 2).
- **View state** is `{ scale (zoom), tx, ty (pan), rot (radians) }`. Document space maps to view space through the rotation + scale + translation matrix; pointer positions use the exact inverse so drawing, panning, zooming, rotating and hit-testing stay aligned at any orientation.
- Rendering order: clear → view transform → light transparency checkerboard inside document bounds → onion-skin ghosts (Animate, when enabled) → composited active frame → document edge → symmetry guide → selection marching ants.
- Layer compositing (`renderFrameTo`) applies clipping masks, visibility, opacity, blend modes and the active frame. Offscreen canvases (`view`, `comp`, `group`, stroke preview) are reused across frames.

## 8. Media export

- **PNG / JPEG:** current frame rendered at the full document resolution; JPEG fills white behind transparency.
- **Animation video (MP4 / WebM):** WebCodecs H.264 with `mp4-muxer` when supported, otherwise `MediaRecorder` (WebM). Frame-accurate, faster than real time because encoding is not tied to playback clock.
- **GIF:** `gifenc`, up to 256 colours per frame, no dithering; animation at document fps, timelapse at 10 fps / up to 640 px.
- **Timelapse video:** decodes journal WebP blobs sequentially through a one-frame cached image canvas and feeds the encoder; a MediaRecorder fallback handles browsers without a usable H.264 configuration.
- **Layer-timeline animation export:** `getExportSequence()` and `getFrameForExport(index)` return resolved column composites when `timelineStyle === 'layers'`, so MP4/WebM/GIF exports, playback and onion ghosts all treat layer columns as animation frames. The layer timeline does not generate per-column PNG thumbnails in `DocInfo` (the row grid renders keyframe dots and layer-row thumbnails instead).
- **`.f2d` download:** serialized v2 project including timelapse and, for layer-track documents, `layerTimeline`.

## 9. Installable PWA, versions and deployment

- **Build-time manifest & worker generation.** `vite.config.ts` uses `base: './'` so all asset, manifest, icon and worker URLs are relative and work both at a domain root and under a GitHub Pages project subpath like `/the-free-2d-app/`. The `free2d-pwa-plugin` (applied only to production builds) walks `dist/` in `closeBundle`, then writes:
  - `sw.js` with a versioned precache name `free2d-precache-<version>-<build>`, the list of every emitted file plus `./`, install/activate handlers, a `SKIP_WAITING` message handler and the fetch strategy:
    - navigations — network-first, falling back to the cached shell when offline;
    - `/version.json` and `/sw.js` — never intercepted;
    - other same-origin GET requests — cache-first, with network fetch + runtime cache fill for new hashed assets.
  - `version.json` containing `{ name, version, build, releasedAt, builtAt }`.
- **Version injection.** The same Vite config reads `package.json` version, computes a UTC build id (`YYYYMMDDHHmmss`), and defines `__APP_VERSION__`, `__APP_BUILD__`, `__APP_BUILD_DATE__` for the client. `src/version.ts` re-exports them and holds the `CHANGELOG` array (version, date, title, changes). The modal shows the installed build (from the bundle, not from the network), so a stale shell is always visible as an older build id.
- **Manifest & installability.** `public/manifest.webmanifest` is served at the app root with relative `id`, `start_url` and `scope`, `display: standalone`, `theme_color` / `background_color`, and icons `icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-maskable-192.png`, `icons/icon-maskable-512.png` (the two maskable icons use a full-bleed gradient). `index.html` adds `theme-color`, `mobile-web-app-capable`, `apple-mobile-web-app-*` meta tags and an `apple-touch-icon`. Chrome DevTools `Page.getInstallabilityErrors` reports `[]` for the build.
- **Client update state (`src/pwa.ts`).** A small Zustand store (`usePwa`) holds `status` (`idle | checking | up-to-date | available | offline | error`), messages, current/latest version + build, install flags and offline state. `initPwa()` (called from `main.tsx`):
  - captures `beforeinstallprompt` / `appinstalled` for the **Install app** action, and tracks `online`/`offline` events;
  - in production registers `new URL('sw.js', document.baseURI)` with scope `new URL('./', document.baseURI).href`, listens for `updatefound` / worker `statechange`, and marks a waiting worker only when an existing controller exists (so the first install does not offer a pointless update);
  - reloads once on `controllerchange` after an older worker is replaced.
  - `checkForUpdates()` short-circuits with an offline result when `navigator.onLine` is false, otherwise fetches `version.json?t=<now>` with `cache: 'no-store'`, calls `registration.update()`, waits briefly for a new worker to install if the remote build differs, and sets `up-to-date` (remote build equals local), `available` (waiting worker or differing remote build, with latest version/date/build), `offline`, or `error`.
  - `applyUpdate()` posts `{ type: 'SKIP_WAITING' }` to the waiting/installing worker, waits for `controllerchange` to reload (with a timed fallback), or reloads directly so the network-first navigation picks up the new shell. Activating the new worker deletes every other `free2d-precache-*` cache and claims clients.
- **UI.** `UpdatesModal.tsx` (modal type `updates`) shows the installed version/build, status pills, Check for updates, Install app (when offered), Update to … when available, Android install guidance in browser mode, and the full changelog with an Installed badge on the current release. It opens from the gallery header version badge (`v2.3.0` + update dot), the studio main menu (**Versions & updates…**), and the **Changelog & updates** button in About. The gallery badge and menu item show a green dot when a waiting worker or remote update is known.
- **Hosting & releases.** GitHub Pages serves the repository's `gh-pages` branch root. `npm run deploy` runs `npm run build`, then uses the `gh-pages` package (`gh-pages -d dist -b gh-pages --dotfiles`) to publish `dist/` to that branch; the Vite PWA plugin writes an empty `.nojekyll` into `dist/` so Pages serves the static files as-is. The production build is at `https://minicookiewolf.github.io/the-free-2d-app/`. To release: bump `package.json`, add the matching top entry to `CHANGELOG`, commit and push the source to `master`, then run `npm run deploy`; the generated build id, `version.json` and precache name change automatically, and installed apps detect the new build through Check for updates or on a later launch.

## 10. Touchscreen navigation, gestures and responsive layout

### Multi-touch gesture coordinator (`StudioEngine.ts`)

All pointer input arrives on the single view canvas with `touch-action: none`. Mouse and pen pointers keep the original single-pointer path; touch pointers go through a per-session coordinator (`touchSession`) that handles contact grouping and gesture intent:

- **Contact tracking.** A session tracks every active touch (id, current/start coordinates, maximum distance, start time), the maximum simultaneous contact count, whether navigation moved the view, whether a long-press occurred, whether tap actions are suppressed, and an optional two-finger navigation transform.
- **First finger.** The first touch starts the normal tool gesture through the shared `startPrimaryPointer` path (brush/eraser/smudge/shapes/gradient/selection/hand/zoom/text/bucket). For the Brush tool, if Quick Eyedropper is enabled, a long-press timer is armed.
- **Second finger.** When another touch lands, any pending long-press timer is cleared. If a single-finger gesture is active it is immediately cancelled via `cancelActiveGesture()`: stroke/smudge/shape/gradient/selection-move restore the original layer canvas reference (and base selection for pixel moves), clear the preview, and add neither history nor a timelapse capture. If the first finger had already been drawing for more than 150 ms, tap actions are suppressed for that session so "cancel drawing" never doubles as undo. The two contacts then form a navigation pair tracked by midpoint, distance and angle.
- **Dead zone & transforms.** Navigation stays inactive until the midpoint moves at least 8 px, pinch changes the distance by 8 %, or (when rotation is enabled) the angle changes by ~0.09 rad. Until then, the view is untouched, so two- and three-finger taps cannot drift the canvas. Once active, each event applies incremental `panBy`, `zoomAt` around the current midpoint, and (if `twoFingerRotate` is on) `rotateAt` with the wrapped angle delta. A third contact is recorded for tap classification and otherwise ignored during navigation.
- **Lift & tap classification.** Lifting one of the navigating fingers ends navigation; remaining fingers are ignored until all are up. When the last touch lifts, the session is classified as a two-finger tap (undo) or three-finger tap (redo) only if it was not cancelled, never moved the view, had no long-press, was not suppressed, had at least two contacts, finished within 520 ms of the second contact landing, and never strayed more than 14 px. Undo/redo use the normal engine methods, so timelapse capture tokens and history stay aligned.
- **Long-press Quick Eyedropper.** While the first finger holds the Brush (movement ≤ 10 px), the timer fires after `quickEyedropperDelay` seconds (0.1–2.0 s): the temporary stroke is cancelled, the composite color under the finger is sampled through `pickColor`, the primary color updates, and a toast confirms the picked color. The rest of that touch is inert until lift. A second finger arriving before or after activation cancels/ends the Quick Eyedropper; if it was already active, tap actions are suppressed.
- **Palm rejection & pen takeover.** Active pen pointer ids are tracked separately. With `palmRejection` on, finger touches that arrive while a pen is drawing are ignored (preventDefault only). With it off, a finger can take over: the pen gesture is cancelled, the finger starts its own tool gesture, and later pen moves/lifts are ignored by pointer-id checks. When a pen lands while fingers are touching, the touch session is cancelled (and tap actions skipped) and the pen immediately becomes the active pointer.
- **Settings.** `TouchGestureSettings` (two-finger undo, three-finger redo, two-finger rotate, Quick Eyedropper on/off + delay, palm rejection) lives in the Zustand store, is persisted as `free2d-touch-settings-v1` in localStorage, and is pushed into the engine through `setTouchSettings`. Defaults live in `DEFAULT_TOUCH_SETTINGS` (`src/engine/types.ts`). The `TouchSettingsModal` (modal type `touch`) is opened from **Menu → Gestures & touch…** and from the **Touch settings** button in the shortcuts sheet; it includes always-on gesture guidance, the five toggles, the delay slider (disabled when Quick Eyedropper is off), and Reset to defaults.

### Canvas-first paint studio (`PaintStudio.tsx`, `PaintTopBar.tsx`, `PaintSliders.tsx`, `PaintBottomBar.tsx`, `PaintSheets.tsx`, `PaintBits.tsx`, `paint-studio.css`)

- **Shell.** `PaintStudio` renders a dark `.pst-ui` frame around the existing `CanvasStage` and `BottomDock`: `PaintTopBar` (Undo/Redo circular buttons plus six popover buttons), `.pst-stage` (the canvas with a floating-sheet host), `BottomDock` when Animate is active, `PaintSliders` (two contextual rows) and `PaintBottomBar` (swap, active tool, size disc, colour square, tool picker, layers count and menu). App keeps drag/drop, boot/drop overlays, hidden file input, all modals and the global shortcut/touch-gesture key listeners. The gallery keeps its light layout.
- **Top popovers.** `PaintTopBar` owns six `TopMenu` buttons using `usePopover` for outside-click/Escape dismissal. `PaintPopover` is rendered with fixed positioning, measures its anchor with `getBoundingClientRect()` in `useLayoutEffect`, clamps its left edge to the viewport (8 px gutter) and places itself below the button; widths are min(actual, viewport?16). Contents: View (mode switch, title rename, zoom ?/+/Fit/100%/Reset, timeline collapse in Animate), Selection (select all/deselect/copy/cut/paste/clear), Stabilizer (smoothing slider and on/off switch for Brush/Eraser), Shape tool (kind, stroke/fill/both, width, opacity, activate Shape tool), Ruler & symmetry (Mirror X switch) and Materials & import (import image, add text, add layer, save, timelapse, new artwork).
- **Floating sheets.** `PaintSheetHost` receives the single `sheet` state from `PaintStudio` and renders a full-stage transparent backdrop plus a `.pst-sheet` surface inside `.pst-stage`, so the top bar, sliders and bottom bar remain visible and usable. `Tools` (two-column 11-tool grid + symmetry strip), `Brush`, `Color`, `Layers`, `Menu` and `Export` dock bottom-left, centre or bottom-right via auto margins and have `max-height: 100%` with internal scrolling. Backdrop pointer-down closes; the ? button closes. The Menu can switch directly to Export via `onOpen`; selecting a tool closes the Tools sheet.
- **Color sheet canvas.** `ColorWheelSheet` draws a 236 px logical canvas at DPR: a 112?86 px hue ring rendered per pixel from `hsvToRgb(atan2(dy,dx))` and an inner diamond of vertex radius 68 px. The diamond is a 45?-rotated HSV square: `x=(S+V?1)?R, y=(S?V)?R`; the inverse for a pointer is `S=(1+(dx+dy)/R)/2, V=(1+(dx?dy)/R)/2`. Hue and S/V values are preserved when the other control is dragged (with black/white fallbacks so dragging hue from dark grey reveals a colour). The base wheel is cached per hue in an offscreen canvas and thumbs are redrawn on top. Palette tab shows 8 fixed recent slots plus 24 swatches (fixed slots prevent layout jumps while picking); RGB/HSB tabs use `RangeField` rows; hex input commits on blur/Enter; alpha and the Eyedropper shortcut sit below.
- **Brush, Layer and Menu/Export sheets.** `BrushSheet` filters `BRUSH_PRESETS` by group/search, selects presets through the store, edits nested `mixer` objects immutably, renders a live `mix` model hint and 5-swatch blue?yellow sample, and exposes Brush lab in a `<details>`. `LayerSheet` reuses the existing engine layer APIs (add/duplicate/merge/move/delete/rename/visibility/lock/alphaLock/clipping/blend/opacity with beginInteraction/endInteraction) over light cards plus a large preview. `MenuSheet` keeps workspace switch, title edit, save, export switch, timelapse, touch settings, shortcuts, updates, about and back-to-gallery. `ExportSheet` exposes PNG/JPEG/animation video/GIF/timelapse/project/gallery save with disabled animation actions for single-frame documents. Both use `usePwa` for the update dot.
- **Bottom controls.** `PaintSliders` builds rows from `activeTool` (Brush: thickness/opacity; Eraser: thickness/opacity; Smudge: thickness/strength; Shape: stroke width/opacity; Gradient: opacity; Bucket: tolerance) and renders ?/range/+/readout; each ? click changes by the control step. `PaintBottomBar` shows the active tool from `TOOLS`, a live size disc (brush size, eraser size, smudge size or shape stroke width), primary/secondary colour square and layer count badge; the tool button opens Brush settings for Brush or the Tools sheet otherwise. It has no old drawer toggles.

### Responsive layout in the paint studio (`paint-studio.css`, `StudioEngine.fitView`, `BottomDock.tsx`)

- **Breakpoints and phone sizing.** `.pst-top-circle` is 37 px (35 px ?390 px, 40 px ?760 px) so eight circles fit a 360 px phone without overflow; `.pst-top-menus` distributes the six menus evenly in the remaining width. Sheets use `width: min(designWidth, 100%)` inside the 8 px stage padding; Tools is 244 px, Color 342 px, Brush 548 px, Layers 390 px, Menu 340 px and Export 430 px. Bottom sliders/bars use 75 px + 54 px on phones and compress in short landscape.
- **Short landscape.** At `(max-height: 520px) and (orientation: landscape)`, top circles shrink to 31 px with a 38 px top bar, sliders drop their label captions and use 23 px rows with 17 px step buttons, the bottom bar is 40 px with a 34 px size disc and 32 px tool buttons, and sheet padding/gaps shrink. Combined with the existing auto-collapsed timeline, the stage stays usable at 800?360.
- **Animate timeline.** `.pst-studio .bottom-dock` is overridden to a dark surface aligned with the studio palette (header buttons, FPS/play-mode groups, frame cards, layer-timeline grid, popovers). At ?600 px `.tl-settings` takes its own full-width horizontally scrollable row, `.tl-spacer` is hidden and frame actions wrap below so toolbar buttons are never clipped; `min-height`/padding stay compact. At ?600 px the timeline body keeps its own internal scrolling and max-height.
- **Fit view.** `StudioEngine.fitView` uses a 10 px margin when the container is ?520 px wide (previously 12% capped at 56 px), so a 1280?800 document fills ~370 px of a 390 px phone stage instead of ~296 px. Desktop keeps the 56 px margin; `fitView(padding)` retains its parameter.
- **Gallery & modals.** Unchanged from 2.2.0: gallery stays light and responsive (two-column phone grid, compact header, centred card menu, fitted modals, `100dvh`, safe areas); touch settings/shortcuts/new-artwork/timelapse/updates/about modals remain the existing accessible light dialogs.

### Wet paint-mixing brush engine (`colorMix.ts`, `StudioEngine.ts`, `brushes.ts`, `types.ts`)

- **Settings.** `BrushSettings.mixer?: MixerSettings` (optional; absent or disabled means ordinary brush). `DEFAULT_MIXER_SETTINGS` and `resolveMixer` clamp: enabled, wet, load, mix, colorMixing ('regular' | 'perceptual' | 'pigment'), perceptual, paintLife, diffusion, hueBlend, autoLoad, autoClean, sampleAllLayers, mixWithCanvas. `brushFromPreset` deep-copies the nested mixer so preset selection cannot mutate shared objects; store updates replace `brush.mixer` immutably. Existing v2 project serialization is unaffected because the current brush is session state rather than document data.
- **Colour models.** `mixStraightRgb`/premultiplied helpers implement: Regular = sRGB channel lerp; Perceptual = linear interpolation in OKLab with alpha-share weighting and an optional strength that blends the result back toward Regular; Pigment = subtractive OKLCh interpolation (lightness/chroma linear, hue along the shorter arc) with denser mid-darkening, wider-arc chroma loss, a green bend when a blue?yellow arc crosses that region, strong muting for near-complementary non-green arcs, and `hueBlend` preserving chroma/vividness. Colours are converted through cached OKLab values keyed by 8-bit RGB to keep per-pixel mixing fast; conversion back clamps to sRGB gamut.
- **Premultiplied wet mixing.** `mixPremultipliedPixel(aRGBA, bRGBA, t, mode, config, out)` computes plain premultiplied lerp plus alpha-partitioned chromatic mix: `sA=aA?(1?t)`, `sB=bA?t`, `alpha=sA+sB`; straight colours are blended at weight `sB/alpha` and re-premultiplied by `alpha`. If either side is transparent, or colours are within 1e-4 total channel difference, it returns the plain lerp; this quantisation-tolerant equality guard prevents repeated subtractive passes from darkening a colour mixed with itself (the scratch output is `Float64Array` for the same reason).
- **Reservoir helpers.** `mixerLoadRetention(distance, diameter, mixer) = exp(?distance / max(1, diameter?(0.25 + paintLife/100?30)))`; `mixerPickupRate = 1?exp(?travel?wet/100?2.8)` with `travel=1` on first contact and `distance/diameter` (clamped 0?1.4) on later dabs; wet=0 disables pickup. `mixerGrain` is deterministic hash-to-unit noise used for texture and jitter.
- **Stroke lifecycle.** `BrushSettings.mixer.enabled` routes a Brush stroke through a `StrokeGesture.mixer` state without changing gesture kinds: initial carried paint is the primary colour with alpha `load/100` (so load 0 starts transparent = clean blender) unless `autoLoad=false` and a remembered `mixerReservoir` exists. Each dab (`mixerDab`) jitters deterministically, performs a coverage-weighted pick-up pass over the active layer bounding box (or one merged composite sample at the dab centre when Sample merged is on), blends the picked colour into the carried paint at `pickupRate?mix/100` in the selected model, adds pick-up gain `pickupRate?pickedA?(1?oldA)`, decays carried alpha with Paint carry, records the dab position for distance calculations, and deposits carried paint with `mixerDepositAt` (mirrored at `width?x` when Mirror X is on). A second-finger cancel or Quick Eyedropper cancels via `cancelActiveGesture`, which restores both canvas and previous reservoir. At stroke end, `autoClean` clears the reservoir, otherwise the carried paint is kept for the next stroke; `cleanMixerReservoir()` clears it manually.
- **Per-pixel deposit.** For each covered pixel the tip falloff combines hardness, optional flat nib angle/thickness, procedural texture and deterministic grain. `Bristle blend` adds a local tint of the underlying pixel's hue (streaks over boundaries). Coverage?flow?carriedAlpha?opacity gives the deposit weight `t`. With Mix with canvas, the pixel is `mixPremultipliedPixel(pre, carried, t, model)`: opaque paint mixes with the canvas in the chosen colour model, transparent pixels receive carried colour with alpha `t`. With Mix with canvas off, standard straight-alpha source-over is used. Alpha lock keeps existing alpha and limits deposit to opaque pixels; selection bounds clip the bounding box; Mirror X deposits a second mirrored dab. Because mixing writes directly into the working layer canvas, `finishGesture` skips the ordinary stroke-preview flush for mixer strokes, runs `canvasesDiffer` to drop no-op strokes, and pushes history labels `Pigment mixing stroke` or `Paint mixing stroke`, which keeps timelapse tokens and undo/redo aligned.
- **Presets and previews.** `BRUSH_PRESETS` now has 15 entries, including five `group: 'Mix'` presets: Pigment Mixer (pigment, medium load/wetness), Wet Oil Blend (texture tip, high wet/mix/carry), Watercolor Blend (soft tip, very high wet and diffusion), Clean Blender (load 0, wet 95, mix 100) and Perceptual Glaze (perceptual model, 85 perceptual strength). `renderBrushPreview` routes mixer-enabled brushes to `renderMixerPreview`, which paints a yellow?red?blue colour band on a checker-paper card and simulates carried paint moving across it, so every list thumbnail and hero preview shows actual mixing behaviour.
- **Known scope.** This is a CPU Canvas-2D reservoir, not the GPU compute bristle system of a native desktop painter: the reservoir is one carried colour/alpha per stroke (plus per-pixel local tint and coverage masks) rather than a 128?128 per-texel paint volume, and there is no layer height/relief simulation. Pigment mixing is an OKLCh artistic-subtractive model rather than spectral Kubelka?Munk. Mixing brushes therefore have a small per-dab bounding-box cost proportional to brush area squared-ish via coverage pixels; ordinary presets keep their original fast stamping path.

## 11. UI structure

- `App.tsx` ? routes between My Gallery and the studio, installs global shortcuts and gesture key listeners, handles drag/drop and paste, mounts `PaintStudio` and the modal/overlay set. The old drawer/panel effects remain harmless legacy state in `store.ts`.
- `PaintStudio.tsx` ? new shell and single `sheet` state; composes `PaintTopBar`, `CanvasStage`, `BottomDock`, `PaintSheetHost`, `PaintSliders`, `PaintBottomBar`.
- `PaintTopBar.tsx` ? history circles, six popover menus and fixed, viewport-clamped `PaintPopover`.
- `PaintSliders.tsx` ? contextual slider rows with ?/+/range controls derived from the active tool.
- `PaintBottomBar.tsx` ? swap, active tool, size disc, colour square, tool picker, layers badge and menu buttons.
- `PaintSheets.tsx` ? floating sheet host plus `ToolSheet`, `BrushSheet`, `ColorWheelSheet`, `LayerSheet`, `MenuSheet` and `ExportSheet`.
- `PaintBits.tsx` ? shared `ModeSwitch`, `TitleField`, `RangeField` and `BrushPreview` primitives.
- `CanvasStage.tsx` ? unchanged engine host (canvas, brush ring, launch/attach lifecycle, playback pill); its old floating Tools/Color toggles and zoom pill remain in the DOM but are hidden inside `.pst-stage` by `paint-studio.css`.
- `BottomDock.tsx` ? unchanged frame-strip/layer-tracks timeline markup, restyled dark inside `.pst-studio` and wrapped on narrow phones.
- `Gallery.tsx`, `NewArtworkModal.tsx`, `TimelapseModal.tsx`, `Overlays.tsx`, `UpdatesModal.tsx`, `TouchSettingsModal.tsx`, `TextModal.tsx` ? unchanged light gallery/modals/PWA dialogs.
- `TopBar.tsx`, `ToolRail.tsx`, `ToolPanel.tsx`, `ColorPanel.tsx`, `LayersPanel.tsx` ? earlier chrome retained in the tree for reference/legacy tests but no longer mounted by `App.tsx` (tree-shaken from production builds).
- `clean-theme.css` ? light theme for gallery/modals plus the original timeline styles that the dark overrides build on.
- `paint-studio.css` ? all dark paint-studio chrome, popovers, sheets, sliders, bottom bar, timeline overrides and responsive/landscape rules; every selector is scoped under `.pst-studio` or a `.pst-` component class.
- `colorMix.ts` ? shared colour-space mixing, premultiplied wet blending and reservoir helpers described above.
- `store.ts` ? UI state; `touchSettings` persistence and `timelineCollapsed` remain; no dedicated sheet state is needed outside `PaintStudio`.

## 12. Testing

Current 2.3.0 verification uses fresh Chromium contexts against the Vite dev server plus production-build PWA tests (scripts live outside the repository in the local temp test folder):

- **Suite F ? paint studio, floating sheets & paint mixing (162 checks).** Covers the colour-mixing math assertions, phone chrome structure and no-overflow layout, top undo/redo and slider/step controls, all six top popovers, Color wheel interactions (ring, diamond, palette, RGB/HSB, hex, alpha, eyedropper link), Brush sheet filters/search/preset selection/mixer controls/Brush lab, Layer sheet actions, Menu + Export sheets with real PNG and `.f2d` downloads, all five dialogs opened from Menu, Animate timeline + frame add + return to Illustration, image import adding a layer, and engine-level wet mixing tests on a yellow field (Pigment Mixer green shift, history label, undo/redo pixels, Regular vs Pigment difference, Clean Blender on plain yellow, Auto clean/load reservoir persistence, cleanMixerReservoir, Mirror X symmetry, touch pan). Forbidden-name scan covers studio chrome and dialogs.
- **PWA suite (34 checks).** Two production builds (A and B with different build ids and hashed bundles) served under a GitHub-Pages-style `/the-free-2d-app/` subpath by a switchable static server. Covers manifest/link resolution, mobile/Apple meta tags, manifest fields, real icon PNG dimensions, SW registration scope, activated/controlling state, versioned precache contents (index, JS, CSS, manifest, icons, fonts), `version.json`, Chrome DevTools manifest parsing and zero installability errors, gallery version badge, updates modal content/changelog/current badge/Android guidance, Check for updates ? up to date, offline reload from cache with offline modal/check status, reconnect ? up to date, switching the server to build B ? update available with build details, **Update now** ? reload into build B with only the new cache remaining and the modal reporting the new build.
- **Touch regression script.** Synthetic Pointer Events verify two-/three-finger tap undo/redo, second-finger drawing cancel, long-press Quick Eyedropper, second-finger Quick Eyedropper cancel, pan/pinch/rotate and the undo/rotation toggles on the new stage. (Its printed timelapse-count assertions predate the always-present seed frame; behaviour itself is correct: undo returns the capture list to 1, redo restores 2.)
- **Legacy suites A?E (2.2.0).** These 338 historical checks were written against the former three-column/drawer DOM; unchanged engine behaviours they describe are retained, but their old selectors are superseded by Suite F for 2.3.0 and they are not counted in the current release total.
- `tsc --noEmit` and `npm run build` pass; production smoke tests open the gallery, create artwork, paint with real UI, reload and confirm persistence; the PWA two-build flow passes. Live checks run against the deployed GitHub Pages URL.
- Current 2.3.0 total: **196 automated checks** (Suite F 162 + PWA 34), plus the touch interaction checks, typecheck, build, production smoke and live verification.
