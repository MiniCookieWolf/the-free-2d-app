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
- **UI.** `UpdatesModal.tsx` (modal type `updates`) shows the installed version/build, status pills, Check for updates, Install app (when offered), Update to … when available, Android install guidance in browser mode, and the full changelog with an Installed badge on the current release. It opens from the gallery header version badge (`v2.2.0` + update dot), the studio main menu (**Versions & updates…**), and the **Changelog & updates** button in About. The gallery badge and menu item show a green dot when a waiting worker or remote update is known.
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

### Responsive studio layout (`clean-theme.css`, `App.tsx`, `CanvasStage.tsx`, `BottomDock.tsx`, `store.ts`)

- **Breakpoints.** ≤ 1360 px narrows desktop side columns slightly; ≤ 1100 px switches to drawer mode; ≤ 760 px applies phone/small-tablet refinements (compact top bar, two-col gallery, scrollable one-row timeline toolbar, fitted modals); ≤ 600 px refines phone cards/typography and centres the artwork options menu; ≤ 480 px hides the document title and mode-tab labels so only icons + counts remain; a `(max-height: 520px) and (max-width: 1100px)` query compacts the top bar, stage chrome and gallery for landscape phones. Coarse-pointer (`(hover: none), (pointer: coarse)`) rules enlarge controls and force hover-only actions (frame quick buttons) visible.
- **Drawer mode.** `App` checks `matchMedia('(max-width: 1100px)')` on mount and on breakpoint changes: compact widths start with `panels.left/right` false; crossing back to desktop opens both. The existing `.toolrail`, `.left-panel` and `.right-panel` elements are fixed-positioned by CSS as left and right drawers with elevation, a dimmed `.panel-backdrop`, and `.drawer-close` buttons; `CanvasStage`'s floating buttons display labels (**Tools**, **Color & Layers**) and, on compact screens, close the opposite drawer before opening the requested one. On desktop all of these drawer-only elements are hidden and the original three-column flex layout is unchanged.
- **Stage & viewport.** `.stage-wrap`/`.canvas-stage` padding and radii shrink at each breakpoint; the floating panel buttons and zoom pill use 32–40 px touch targets; phone layouts keep the canvas nearly full-screen. The app shell uses `100dvh` (with `100vh` fallback) and bottom paddings include `env(safe-area-inset-bottom)`.
- **Timeline.** On ≤ 760 px `.timeline-toolbar` becomes a single horizontally scrollable row, the FPS/play-mode/onion groups follow frame/keyframe actions via flex `order`, the frame counter hides its secondary line, and the Frames/Layers switch and layer cells use compact heights. `store.timelineCollapsed` toggles the `is-collapsed` dock state (body omitted, toolbar only); App starts it collapsed when the landscape short-height query matches. A collapse/expand button lives beside the frame counter.
- **Gallery & modals.** Phone header labels selectively collapse (Open File becomes icon-only, version badge and New Artwork remain), artwork options menus become viewport-centred fixed popovers on ≤ 600 px (and `.art-card:hover` transforms are disabled there so fixed positioning is not trapped by the card), modals use reduced padding, single-column shortcut/touch layouts, 2-column size grid, 1-column background cards, and full-width footer action rows where needed.

## 11. UI structure

- `App.tsx` — routes between My Gallery and the studio, installs global shortcuts and gesture key listeners, handles drag/drop and paste, and manages responsive drawer/backdrop state.
- `Gallery.tsx` — empty state, artwork cards, thumbnail, per-card menu, rename/delete dialogs, new-artwork modal trigger, open-file input, demo link.
- `TopBar.tsx` — Gallery back, title/size, Illustrate/Animate switch, undo/redo, Export menu, main menu.
- `ToolRail.tsx` / `ToolPanel.tsx` — tool selection and per-tool options with pixel-verified behaviour; no verbose helper cards.
- `CanvasStage.tsx` — hosts the engine canvas, floating panel-toggle buttons, zoom pill and empty/busy states.
- `ColorPanel.tsx` / `LayersPanel.tsx` — HSV field, hue/alpha bars, HEX, swatches, recent colours; layer management with workspace-aware title (`Illustration Layers`, `Frame N Layers` or `Animation Layers` in layer-timeline mode). In layer mode the rows map to animation layer tracks (rename, visibility, opacity/blend, lock, alpha lock, clip, duplicate, merge down, reorder, delete).
- `BottomDock.tsx` — rendered only in Animate mode. Contains the shared playback/FPS/play-mode/Onion toolbar plus a **Frames / Layers** style switch at the left of the timeline body:
  - `FrameStrip` renders draggable frame cards with thumbnails and quick copy/delete actions.
  - `LayerTimeline` renders a sticky-header grid (`160px` layer column + `24px` frame columns): ruler with playhead/playing highlight, layer-row headers (visibility eye, thumbnail, double-click rename, lock badge), and cells typed `kf` / `held` / `empty` with keyframe dots, hold shading and active-column/selected/playing states. Clicking a cell calls `setTimelineCell(row, column)`; the ruler calls `setActiveColumn(column)`; double-clicking a held/empty cell inserts a keyframe. Toolbar actions switch between frame-strip buttons (Add frame / Blank / Delete) and layer-track buttons (Keyframe / Blank / Clear / Frame / Delete).
- `NewArtworkModal.tsx` — Illustration/Animation cards, timeline-style picker for Animation (`Frame strip` or `Layer tracks`), name, size presets and background choice.
- `TimelapseModal.tsx` — Timelapse & Recovery preview player, filmstrip, MP4/GIF export.
- `Overlays.tsx` — shortcuts sheet (including touch gestures and a Touch settings shortcut) and About dialog (kept free of third-party product names).
- `TouchSettingsModal.tsx` — Gestures & touch settings dialog (always-on gesture guide, toggles, Quick Eyedropper activation-time slider, palm rejection, Reset to defaults).
- `clean-theme.css` — light flat theme layered over the original base `styles.css`, including touch settings modal, timeline, update modal, PWA UI and all responsive/mobile rules.
- `store.ts` — UI state including persisted `touchSettings` (`setTouchSettings`, `resetTouchSettings`) and `timelineCollapsed` (`toggleTimelineCollapsed`).

## 12. Testing

Seven Playwright suites run against a fresh Chromium profile in headless mode (kept outside the repository under the local temp test folder):

- **Suite A (76 checks):** gallery-first launch, new artwork, every painting tool with pixel assertions, undo/redo, eraser pixel removal and keyboard switching after slider focus, selection, all gesture shortcuts, separate workspace layers/history/timeline behaviour, playback.
- **Suite B (50 checks):** change-driven capture timing, labels, undo/redo token behaviour (including rapid undo/redo during pending encode), no manual capture controls, timelapse GIF/MP4 export, autosave, IndexedDB project + journal integrity, reload persistence, corrupt-project recovery from the journal, new Animation document, gallery rename/download/open/delete, forbidden-name scan.
- **Suite C (11 checks):** immediate-leave autosave, demo artwork export matrix (animation GIF/MP4, illustration PNG, v2 project), separate workspaces, onion popover, gallery listing.
- **Suite D (116 checks):** layer-tracks creation from the gallery, keyframe painting with timelapse undo/redo, add layer row, insert frame (F5), insert keyframe (F6) with independent keyframe layer canvases, blank keyframe (F7), held-frame editing, clear keyframe (Shift+F6), double-click and toolbar actions, row operations (rename/visibility/lock/reorder/duplicate/merge/delete), frame-column deletion, playback, onion, layer-mode GIF/MP4/PNG exports, `.f2d`/IndexedDB/reload/reopen round-trip, style switching with composite hashes and undo/redo, demo 6-layer conversion, shortcut/About copy and forbidden-name scan.
- **Edge D (15 checks):** mixed per-frame layer sets converting to blank keyframes with preserved composites; saving/reopening an artwork while in the Illustrate workspace with hidden layer-timeline state and returning to Animate.
- **Suite E (86 checks):** touchscreen gestures via synthetic Pointer Events (two-finger tap undo incl. timelapse capture, three-finger tap redo, second-finger cancel drawing, two-finger pan/pinch/rotate), long-press Quick Eyedropper with mark discard and second-finger cancel, Gestures & touch dialog toggles + activation-time slider + disabled state + localStorage persistence + Reset to defaults, rotation-off and undo/redo-off behaviour, stylus palm rejection on/off and finger takeover; responsive layouts at phone portrait 360×800, phone landscape 800×360, tablet portrait 768×1024 and tablet landscape 1280×800 (drawers, backdrop, close buttons, labels, compact top bar, auto-collapsed timeline, collapse/expand, scrollable toolbar, centred card menu, two-column gallery, viewport-fitted modals, zero horizontal overflow, touch target sizes).
- **PWA suite (34 checks):** two production builds (A and B with different build ids and hashed bundles) served under a GitHub-Pages-style `/the-free-2d-app/` subpath by a switchable static server. Covers manifest/link resolution, mobile/Apple meta tags, manifest fields, real icon PNG dimensions, SW registration scope, activated/controlling state, versioned precache contents (index, JS, CSS, manifest, icons, fonts), `version.json`, Chrome DevTools manifest parsing and zero installability errors, gallery version badge, updates modal content/changelog/current badge/Android guidance, Check for updates → up to date, offline reload from cache with offline modal/check status, reconnect → up to date, switching the server to build B → update available with build details, **Update now** → reload into build B with only the new cache remaining and the modal reporting the new build.

`tsc --noEmit`, `npm run build` and production smoke tests (empty gallery, brush and eraser pixels via the real UI, gallery persistence after reload, and layer-timeline creation/F5/F6/reload in the built bundle) complete the verification (388 automated checks total).
