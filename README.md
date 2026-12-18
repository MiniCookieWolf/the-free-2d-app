<p align="center">
  <img src="assets/icon.svg" width="76" height="76" alt="The Free 2D App icon">
</p>

<h1 align="center">The Free 2D App</h1>

<p align="center"><strong>Draw. Animate. Replay.</strong><br>
A free, local-first illustration, frame-animation and speedpaint timelapse studio that runs entirely in your browser — installable as an offline web app.</p>

<p align="center"><strong>Installable PWA</strong> · <strong>Version 2.2.0</strong> · <strong>Offline-ready</strong> · <strong>GitHub Pages</strong><br><a href="https://minicookiewolf.github.io/the-free-2d-app/"><strong>Open The Free 2D App →</strong></a></p>

![My Gallery](docs/screenshots/gallery.png)

## What is this?

**The Free 2D App** is a complete 2D art studio for the web. It opens on **My Gallery**, where your artworks are saved locally on this device. From there you can create an **Illustration** with its own layers, or an **Animation** using either a **Frame strip** (every frame owns a separate layer stack) or **Layer tracks** (a Flash-style timeline with layers as separate rows and independent keyframes across frames). Timelapse recording is always on in the background and driven by changes, so a speedpaint can be exported at the end — or used to recover the artwork if saved data is ever damaged.

It is an **installable Progressive Web App**: served statically from GitHub Pages, it can be installed from Chrome or Edge on an Android tablet, phone or desktop, launches full-screen, and keeps working offline from a versioned service-worker cache. The **Versions & updates** dialog lists app versions with a full changelog and includes a **Check for updates** button that compares the installed build with the latest published build and installs it in one tap.

The interface adapts from large desktops down to phones: on compact screens the tool and colour/layers panels become overlay drawers, the timeline dock compacts and can be minimised, and the gallery reflows to a two-column grid. On touchscreens you can navigate and edit with familiar gestures — drag two fingers to move the canvas, pinch to zoom, circle to rotate, tap two fingers to undo, tap three fingers to redo, long-press with the Brush for Quick Eyedropper, and touch with a second finger while drawing to cancel the stroke. All touch shortcuts and the Quick Eyedropper delay are configurable under **Gestures & touch**.

![Versions & updates — installed version, Check for updates and changelog](docs/screenshots/versions-updates.png)

| Illustration workspace | Animation — Frame strip |
| --- | --- |
| ![Illustration workspace](docs/screenshots/illustrate.png) | ![Animation workspace](docs/screenshots/animate.png) |

| Animation — Layer tracks (Flash-style) | Demo converted to Layer tracks |
| --- | --- |
| ![Layer tracks timeline](docs/screenshots/layer-timeline.png) | ![Demo artwork on the Layer tracks timeline](docs/screenshots/layer-timeline-demo.png) |

| Timelapse & Recovery | Gestures & shortcuts |
| --- | --- |
| ![Timelapse & Recovery](docs/screenshots/timelapse.png) | ![Shortcut sheet](docs/screenshots/shortcuts.png) |

| New Artwork — Illustration or Animation | Timeline style picker for Animation |
| --- | --- |
| ![New Artwork dialog](docs/screenshots/new-artwork.png) | ![Animation timeline style picker](docs/screenshots/new-artwork-animation.png) |

## Quick start

Requirements: **Node.js 22.12+ (or 24 LTS)** and npm.

```bash
npm install
npm run dev        # http://127.0.0.1:5173
```

Production build:

```bash
npm run build
npm run preview    # http://127.0.0.1:4173
npm run typecheck
```

The app opens with an empty **My Gallery**. Create a new artwork, open a local `.f2d` project with **Open File**, or choose **Demo artwork** to load the ready-made *Moonlit Lake* animation and its 21-stage timelapse.

- `npm run dev` serves the source with hot reload (the service worker is only registered in production builds).
- `npm run build` creates `dist/` with relative asset paths, `manifest.webmanifest`, versioned icons, `sw.js` (generated service worker) and `version.json` (update manifest) — ready for a domain root, a GitHub Pages project subpath, or `npm run preview`.
- `npm run deploy` builds the production bundle and publishes `dist/` (including `.nojekyll`) to the `gh-pages` branch with the `gh-pages` package; GitHub Pages serves the app from that branch. From a clean checkout with the repo remote configured, run `npm install` once before deploying.
- **Live app:** https://minicookiewolf.github.io/the-free-2d-app/

## How the app is organised

### 1. My Gallery first

- The app always starts on a clean gallery screen backed by **IndexedDB** (`free2d-gallery`), stored entirely on this device.
- With no saved work, the gallery shows a short prompt: **New Artwork**, **Open File** (`.f2d` files from this device), and a subtle demo link.
- Saved artworks appear as cards with a thumbnail, title, canvas size, frame/layer count, edit time and an animation badge.
- Each card has an options menu: **Open**, **Timelapse…**, **Download .f2d**, **Rename**, **Delete**.
- New Artwork lets you choose a type — **Illustration** or **Animation** — plus canvas size (Square, Widescreen, Full HD, Portrait, Story, A4 Print, Custom up to 4096 px) and background (White, Warm paper, Transparent).
- When you pick **Animation**, choose a **Timeline style**: **Frame strip** (each frame owns its own layer stack) or **Layer tracks** (separated layer rows with independent keyframes across frames).
- Use **‹ Gallery** in the studio top bar or `Ctrl/Cmd + S` to save. Everything is autosaved locally while you work and flushed when you return to the gallery.

### 2. Illustration and Animation are separate workspaces

- **Illustration** has its own layer stack (`illustrationFrame`). It is never modified by Animate mode.
- **Animation** owns the animation timeline and its own separate layers. The first time you switch an illustration to Animate, frame 1 is created as an independent copy of the current illustration layers (new frame, layer IDs and canvases).
- Each workspace has its own undo/redo history, so undoing in Animate never touches the illustration's history (and vice versa).
- New Animation documents start directly in Animate mode with their own animation layers.

#### Animation timeline styles — switch any time with **Frames / Layers**

At the left of the timeline body in Animate mode, a **Frames / Layers** style switch toggles between two presentations of the same animation:

| | **Frames** — Frame strip (default) | **Layers** — Layer tracks (Flash-style) |
| --- | --- | --- |
| Structure | A strip of frame cards; each frame owns its own complete layer stack | Separated layer rows with frame columns; each layer row holds keyframes across the frames |
| Layers panel | **Frame N Layers** shows the active frame's layer stack | **Animation Layers** shows the layer rows; one layer row = one animation layer |
| Adding content | **Add frame** copies the current frame's layers; **Blank** adds an empty frame | **+ Keyframe** (F6) copies the visible drawing into a new independent keyframe at the playhead; **Blank** (F7) starts an empty keyframe; **Clear** (Shift+F6) removes a keyframe so the cell becomes a held frame; **Frame** (F5) inserts a plain frame column after the playhead and shifts later keyframes right; trash deletes the active frame column |
| Drawing | Each frame has its own layer canvases | Each keyframe owns its own illustration layer canvas; drawing on a keyframe edits only that drawing. Drawing on a **held** cell edits the keyframe that owns it (like a classic keyframe timeline) |
| Reordering | Drag frame cards | Move layer rows up/down with the Layers panel; reorder/duplicate/merge/delete layer rows |
| Timeline grid | Thumbnail cards with layer counts | Layer rows with visibility eyes, thumbnails, double-click rename, lock badges, keyframe dots, shaded held cells, numbered ruler and playhead highlight |

- **Each keyframe owns its own layer drawing:** inserting a keyframe clones the visible drawing onto a new canvas, so tweaking it never changes the previous keyframe. Keyframes on other layer rows stay untouched. Row-level settings (visibility, opacity, blend mode, clipping, alpha lock, lock) apply to the whole layer row, while the artwork inside every keyframe is independent.
- **Selecting cells:** click any cell to select that layer row and frame column together. The ruler moves the playhead. Double-clicking a held or empty cell inserts an independent keyframe there.
- **Converting existing animations:** switching **Frames → Layers** converts an existing frame-strip animation into layer rows. Layers are matched across frames by name; every layer drawing becomes a keyframe on its row, and layers missing in a frame become blank keyframes so the composite is preserved. Switching **Layers → Frames** materialises every column as a frame whose own layer stack holds the resolved keyframe drawings. Both directions are undoable history actions and preserve the Illustration workspace.
- **Shared controls:** playback, ping-pong/once modes, FPS, onion skins, GIF/MP4/PNG exports, timelapse, autosave and the `.f2d` project format all work with layer columns. The Animate tab badge, frame counter and playback pill show the layer timeline's column count.
- **Limits:** up to 600 frame columns, 64 layer rows and 1000 keyframes per layer row. Conversion keeps the first-seen layer row settings (name/visibility/opacity/blend/lock) when the same-named layer had different settings on different frames.

### 3. Timelapse & Recovery — always on, change-driven, undo-aware

Timelapse is intentionally **not** part of the main drawing chrome: there is no recording pill, bottom strip, pause button or capture-rate control. It is always recording in the background and is exported at the end from **Export → Timelapse video / GIF…** (or from a gallery card's **Timelapse…** menu).

- **Change-driven:** every committed action (stroke, erase, smudge, fill, gradient, shape, text, layer/frame edit) queues exactly one capture. Idle time produces zero captures.
- **Undo/redo aware:** each capture is bound to the history entry that produced it. Undo removes that action's capture from the timeline; redo restores it at its original position. A new action after undo replaces the undone future capture. This also works while a capture is still encoding.
- **Efficient:** captures are compressed WebP snapshots (max 1280 px long edge), encoded asynchronously in strict order. No raw RGBA frames are kept.
- **Bounded memory:** 64 MB budget and 360-frame cap; when exceeded, older captures are thinned while the first and newest captures are always preserved.
- **Recovery journal:** alongside each project, an independent `journals` record is written to IndexedDB. If an artwork's main project data is damaged or cannot be decoded, opening it from My Gallery automatically rebuilds the artwork from the newest decodable journal capture (older ones are used if the newest is corrupt). The recovered artwork is titled `… (Recovered)`, keeps every valid journal frame as timelapse history, and is re-saved locally.
- **Export at the end:** the Timelapse & Recovery dialog previews the journal at 10 fps with scrubbing, speed controls and a filmstrip, and exports H.264 MP4 via WebCodecs (with a MediaRecorder WebM fallback) or 640 px GIF. The journal is also embedded in saved `.f2d` project files and restored on reopen.

### 4. Illustration tools

- **Brushes:** 10 original presets — Ink Liner, Dip Pen, Soft Pencil, Charcoal, Studio Marker, Calligraphy, Airbrush, Gouache, Watercolor and Neon Glow — with size, opacity, flow, stabilizer, hardness, spacing, texture, jitter, nib angle/thickness, pressure → size/opacity and blend modes. Tip types include round, soft gradient, flat nib, procedural grain and glow.
- **Eraser:** size, opacity, flow, hardness, stabilizer, pressure and Mirror X; verified pixel removal with no-op protection (erasing blank pixels never creates empty undo steps).
- **Smudge:** samples paint under the cursor and carries it along the stroke.
- **Bucket fill:** contiguous or global, tolerance 0–100, respects alpha and selections.
- **Gradient:** linear/radial, primary → transparent or primary → secondary, reverse, opacity, Shift-constrained.
- **Shapes:** line, rectangle, ellipse; stroke, fill or both; Shift constrains to 45°/squares/circles.
- **Text:** multi-line, font, size, bold/italic, alignment, outline and live preview.
- **Eyedropper:** merged or active-layer sampling, plus **right-click Quick Eyedropper** with painting tools.
- **Rectangular selection:** select all, copy, cut, paste, clear, drag-move pixels, deselect; all painting tools respect the active selection.
- **Mirror X symmetry** for brush, eraser and shapes.

### 5. Layers and color

- Layers: add, duplicate, merge down, reorder, rename (double-click), delete, opacity, 17 blend modes, visibility, lock, alpha lock and clipping masks; thumbnails and a clear active state.
- Color: HSV field, hue and alpha bars, HEX input, 24 curated swatches, recent picks, primary/secondary swatches and swap.
- Light, flat studio UI: white panels, one blue accent, compact tool panel, no verbose helper cards; the Layers panel has no footer chrome and Color hides unused rows.

### 6. Canvas navigation, gestures and shortcuts

| Action | Gesture / key |
| --- | --- |
| Move canvas | Hold `Space` + drag (or Hand tool / middle mouse) |
| Zoom canvas | `Alt` + `Space` + drag, or hold `Z` + drag; mouse wheel; pinch |
| Rotate canvas | `Shift` + `Space` + drag, or hold `R` + drag; `Shift` + wheel |
| Change brush size | `Ctrl` + `Alt` + drag (or `[` / `]`) |
| Quick Eyedropper | Right-click while painting |
| Brush / Eraser | `B` / `E` (works even after touching a slider) |
| Other tools | `S` Smudge · `G` Bucket · `F` Gradient · `U` Shapes · `T` Text · `I` Eyedropper · `M` Select · `H` Pan |
| Swap colors | `X` |
| Copy / Cut / Paste | `Ctrl/Cmd + C` / `X` / `V` |
| Undo / Redo | `Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z` (or `Ctrl + Y`) |
| Select all / Deselect | `Ctrl/Cmd + A` / `Ctrl/Cmd + D` |
| Clear selected pixels | `Delete` / `BackSpace` |
| Save to My Gallery | `Ctrl/Cmd + S` |
| Fit / Reset zoom | `0` / `1` |
| Play / pause animation | `P` |
| Onion skin (Animate) | `O` |
| Previous / next frame | `←` / `→` (Animate) |
| Layer timeline: insert keyframe | `F6` (copies the visible drawing; Animate → Layers) |
| Layer timeline: insert blank keyframe | `F7` (Animate → Layers) |
| Layer timeline: clear keyframe | `Shift + F6` (cell becomes a held frame; Animate → Layers) |
| Layer timeline: insert frame column | `F5` (after the playhead, shifting later keyframes right; Animate → Layers) |
| Layer timeline: insert keyframe on a held/empty cell | Double-click the cell |
| Shortcut sheet | `Shift + /` |

Shortcuts are ignored while typing in text fields, but range sliders, color inputs and checkboxes never swallow shortcuts. The in-app sheet opens with `Shift + /`.

### 7. Touchscreen gestures, shortcuts & mobile layout

**Canvas touch navigation** works with every tool and needs no toggle for pan/pinch:

| Touch gesture | Action |
| --- | --- |
| Drag with two fingers | Move / pan the canvas |
| Pinch with two fingers | Zoom in and out around your fingers |
| Circle with two fingers | Rotate the canvas view (can be turned off with **View rotation**) |
| Tap with two fingers | Undo, including its timelapse capture — toggle **Undo by two-finger tap** |
| Tap with three fingers | Redo — toggle **Redo by three-finger tap** |
| Touch with a second finger while drawing | Cancel the current brush, eraser, smudge, shape, gradient or pixel-move stroke with no history entry, timelapse capture or accidental undo |
| Long-press with the Brush tool | **Quick Eyedropper:** picks the colour under your finger, discards the temporary brush mark and keeps the Brush active. Touch with a second finger while holding to cancel without undoing |
| Draw with a stylus pen | A pen takes over from fingers; with **Palm rejection** on, resting finger touches are ignored while the pen is drawing |

- Two- and three-finger taps use a movement dead zone (and a short tap window) so taps never nudge the view, while multi-finger navigation starts smoothly once fingers move or pinch. The first finger's temporary contact is cancelled the moment a second finger lands, leaving no stray mark.
- **Gestures & touch dialog:** open **Menu → Gestures & touch…** in the studio, or **Touch settings** in the Gestures & keyboard shortcuts sheet. It includes always-on navigation guidance and toggles for **Undo by two-finger tap**, **Redo by three-finger tap**, **View rotation**, **Quick Eyedropper by long press** and **Palm rejection**, plus an **Activation time** slider from **0.1 s to 2.0 s** (disabled while Quick Eyedropper is off), **Reset to defaults** and automatic saving per device (`free2d-touch-settings-v1` in local storage).
- **Keyboard, mouse and stylus shortcuts keep working alongside touch:** `Ctrl+Z`/`Ctrl+Shift+Z`/`Ctrl+Y`, tool keys, right-click Quick Eyedropper, `Ctrl+Alt+drag` brush resize, space-drag pan and the `Z`/`R` hold gestures are unchanged.

**Responsive layout for phones and tablets:**

- **≤ 1100 px wide (tablet portrait, most phones, narrow windows):** the left tools panel and right colour/layers panel become overlay drawers and start closed, giving the canvas the full width. Floating **Tools** and **Color & Layers** buttons on the canvas open them; the dimmed backdrop or the drawer's X button closes them. Only one drawer opens at a time.
- **Phone top bar:** a compact 48 px bar (44 px in short landscape). Below 480 px the document title is hidden and Illustrate/Animate switch to icon + count so undo, redo, export and menu stay reachable without overflow. The export and main menu popovers become viewport-fitted panels.
- **Timeline dock:** on phones the toolbar becomes a single horizontally scrollable row with frame/keyframe actions ordered right after playback; the Frames/Layers style switch and card/layer grid stay full-width. A **Minimize timeline / Expand timeline** button collapses the dock to a single row, and landscape phones start with the timeline minimised so the canvas stays usable.
- **Gallery:** compact header keeps the version/update badge, Open File icon and New Artwork; empty state and title rows reflow; the artwork grid becomes two columns on phones; each artwork's options menu is centred in the viewport instead of clipping at the edge; footer text wraps cleanly.
- **Modals:** New Artwork, Gestures & touch, Gestures & keyboard shortcuts, Versions & updates, Timelapse and About fit inside the visual viewport with scrollable bodies, stacked one-column layouts and touch-sized footer buttons. The New Artwork work-mode, size and background choices reflow to one or two columns.
- **Touch devices:** coarse-pointer devices get 40 px canvas panel buttons, larger zoom/play/tool controls, always-visible frame quick actions and artwork menu buttons, and no hover-only controls.
- **Dynamic viewport & safe areas:** studio and gallery shells use `100dvh`, with bottom safe-area padding on timeline, gallery footer, drawers and modal footers.

| Touch settings dialog | Phone studio | Phone color & layers drawer |
| --- | --- | --- |
| ![Gestures & touch settings](docs/screenshots/touch-gestures.png) | ![Phone studio](docs/screenshots/mobile-studio.png) | ![Phone color and layers drawer](docs/screenshots/mobile-layers.png) |

| Tablet portrait layer timeline | Phone Animate timeline |
| --- | --- |
| ![Tablet portrait layer timeline](docs/screenshots/tablet-animate.png) | ![Phone Animate timeline](docs/screenshots/mobile-animate.png) |

### 8. Installable web app, versions & updates (PWA)

- **Manifest & icons:** `public/manifest.webmanifest` declares `The Free 2D App` / `Free 2D`, standalone display, relative `start_url`/`scope`, theme/background colours and 192, 512 plus maskable 192/512 PNG icons. `index.html` links the manifest, icons and theme-colour / mobile / Apple web-app meta tags.
- **Service worker:** production builds generate `sw.js` with a versioned precache (`free2d-precache-<version>-<build>`) of the app shell, icons, manifest, scripts, styles and fonts. Navigations are network-first with an offline fallback to the cached shell; versioned assets are cache-first; unknown same-origin assets are cached at runtime; `version.json` and `sw.js` are never intercepted. A new worker waits (no automatic `skipWaiting`) so the page can offer an update; activating it deletes old app caches and claims clients.
- **Installing on an Android tablet:** open the hosted app in Chrome, tap the menu (⋮) and choose **Add to Home screen** / **Install app** (or press the **Install app** button in Versions & updates when Chrome offers the install prompt). It launches full-screen without browser chrome. On desktop Chrome/Edge, use the install icon in the address bar. On iPhone/iPad Safari, use Share → Add to Home Screen.
- **Offline use:** after the first online load the app opens and paints, animates and edits from the local cache; artworks are already stored locally in IndexedDB. Updates are fetched the next time you are online.
- **Versions & changelog:** the current version comes from `package.json` (`2.2.0`) and is injected at build time alongside a unique build id and build date. The changelog lives in `src/version.ts` and lists each release's title, date and highlights. Open **Versions & updates** from the gallery header version badge (`v2.1.0`), the studio main menu, or the **Changelog & updates** button in About.
- **Check for updates:** the modal’s **Check for updates** button fetches `version.json` from the current deployment with `cache: 'no-store'`, triggers a service-worker update check, and reports one of: up to date (with current version), update available (latest version/build and release date), offline, or couldn’t reach the update server. When an update is available, **Update to …** activates the waiting service worker (`SKIP_WAITING`), reloads into the new version and removes the old cache. A waiting worker discovered passively on launch also lights up a green dot on the version badge and menu item.
- **Release flow:** bump `version` in `package.json`, prepend a matching entry to `CHANGELOG` in `src/version.ts` (and optionally add notes to `README.md`), commit and push the source to `master`. Then run `npm run deploy` to publish the new `dist/` to the `gh-pages` branch. Each build gets a fresh build id and service-worker precache; installed apps detect it through **Check for updates** or automatically on a later launch.
- **Live app:** https://minicookiewolf.github.io/the-free-2d-app/ — hosted on GitHub Pages from the `gh-pages` branch of `MiniCookieWolf/the-free-2d-app`.

### 9. Files and export formats

| Format | Notes |
| --- | --- |
| `.f2d` (v2) | Portable JSON project: illustration layers + animation workspace, active IDs, FPS/play/onion settings, workspace mode and timelapse frames. Frame-strip animations store `frames[]`; layer-track animations store `timelineStyle: 'layers'` and a `layerTimeline` block with each layer row's keyframe PNGs (no duplicated frames). Legacy v1 files and earlier v2 frame-strip files open too. |
| PNG | Current frame at full resolution, transparency preserved. |
| JPEG | Current frame, white background. |
| MP4 / WebM | Animation or timelapse video; WebCodecs H.264 MP4 first, MediaRecorder fallback. |
| GIF | Animated GIF from the timeline (project fps) or timelapse (10 fps, 640 px). |
| Import | Images dropped, pasted or chosen via **Import image as layer…** (PNG/JPEG/WebP/GIF/BMP). |

## Architecture

```
src/
  engine/
    StudioEngine.ts    Canvas 2D engine: illustration + animation workspaces, frame-strip and layer-keyframe timelines, tools, history, timelapse queue, project I/O, exports
    brushes.ts         Brush presets, stamp rendering, procedural grain, previews
    timelapse.ts       Always-on change-driven journal: tokenised captures, undo/redo sync, bounded thinning
    exporters.ts       WebCodecs H.264 + mp4-muxer, MediaRecorder fallback, gifenc GIF
    demo.ts            Procedural Moonlit Lake artwork: 4 animation frames + 21 timelapse stages
    types.ts           Shared types, colour helpers, project schema
  components/          Gallery, TopBar, ToolRail/Panel, CanvasStage, ColorPanel, LayersPanel, BottomDock, TouchSettingsModal, UpdatesModal, modals, overlays
  gallery.ts           IndexedDB stores: artworks + journals
  galleryService.ts    Autosave, journal persistence, recovery, gallery launch/open helpers
  store.ts             Zustand UI store
  bridge.ts            Engine ↔ store wiring
  engineInstance.ts    Shared engine instance
  pwa.ts               Service-worker registration, update detection/apply, install prompt, PWA state store
  version.ts           App version/build constants + CHANGELOG entries
  App.tsx              Gallery/studio routing, shortcuts, gesture keys, drag/drop, mobile drawer state
  styles.css           Base studio layout
  clean-theme.css      Clean light theme, timeline, updates/touch modals, PWA UI & responsive mobile layout
public/
  manifest.webmanifest PWA manifest (standalone, relative start_url/scope, icons)
  icons/               192/512 + maskable + apple-touch icon PNGs
  icon.svg             App icon source
vite.config.ts         Relative base, version/build defines, generated sw.js + version.json + .nojekyll
docs/
  architecture.md      Contributor architecture notes (engine, timeline, touch gestures, journal, persistence, PWA, exports)
  screenshots/         Desktop, tablet and phone app screenshots
```

Key engineering decisions:

- **Copy-on-write layer history, per workspace.** A history snapshot stores layer metadata referencing immutable canvases; pixel edits clone only the active layer first, while duplicate frames/layers share canvases until edited. Illustration and Animation each have their own undo/redo stacks and byte budgets.
- **Layer-keyframe timeline as a first-class animation model.** A layer-track document stores `layerTracks[]` (bottom → top), each with layer-level presentation and sorted `keyframes[]` (`{ id, frame, layer }`) where every keyframe owns a layer object with its own canvas. A column view is resolved on demand: the visible layer for a layer row at a given frame is its latest keyframe at or before that frame (held frames reuse that keyframe's canvas directly, so painting on a held cell edits its owner). Switching between frame strip and layer tracks converts the model (keyframes ↔ frames) with shared copy-on-write canvases; both styles are snapshots in the same history stack and both serialize as v2 projects.
- **Tokenised timelapse queue.** Each committed history action gets a unique capture token and sequence number. The engine renders that exact state onto a private snapshot canvas; the recorder encodes jobs sequentially as WebP. `undoToken` hides/archives a capture, `redoToken` reinserts it by sequence, `dropToken` releases captures whose redo branch was cleared. Pending captures are handled by `hidden`/`dropped` sets, so rapid undo/redo never misorders or leaks frames.
- **Thinning that protects recovery.** When over budget, every other older capture is dropped, but the first and newest captures are always kept — the newest state is always available for recovery.
- **Autosave + journal split.** Document commits debounce a full project autosave (PNG layer encoding, IndexedDB `artworks`). Timelapse changes separately debounce a lightweight journal save (Blob frames only, IndexedDB `journals`). Leaving the studio flushes both. If the project payload is corrupt, recovery reads the independent journal, so corruption in one store does not destroy the other.
- **Rotation-aware view transform.** The canvas supports pan, zoom and rotation with correct pointer-to-document inverse mapping for all tools, plus fit/reset and on-canvas orbiting/zooming gestures.
- **Onion-skin cache.** Tinted ghost frames (past/future, 1–3 each side, custom colours/opacity) are cached per document version and drawn behind the active cel.
- **PWA build pipeline without a runtime dependency.** A small Vite plugin in `vite.config.ts` emits `sw.js` (versioned precache list, network-first navigation with cache fallback, cache-first assets, `SKIP_WAITING` message handler) and `version.json` after each production build, while `define` injects the app version, build id and build date. `base: './'` keeps every URL relative so the same build works at a domain root or under a GitHub Pages project path. The update flow is explicit: checking reads `version.json` with `no-store`, calls `registration.update()`, waits for the new worker, and only activates it when the user chooses **Update**.
- **Installability & offline safety.** The manifest supplies 192/512/maskable icons and standalone display; `initPwa()` in `src/pwa.ts` captures `beforeinstallprompt` for an in-app Install button, tracks online/offline and installed state, and exposes update status through a small Zustand store used by `UpdatesModal` and the version badges. Artworks remain local in IndexedDB, so the service worker only caches static app assets.
- **Multi-touch gesture coordinator.** The engine keeps one touch session per contact group: the first finger starts the normal tool gesture; a second contact cancels that temporary gesture (restoring the original layer canvas/selection with no history or timelapse capture) and starts two-finger pan/pinch/rotate tracking with a dead zone so taps stay still. Taps are classified on the final lift (two contacts = undo, three = redo), a long-press timer on the Brush cancels the temporary mark and samples the composite for Quick Eyedropper, and an active pen pointer lets palm rejection ignore finger contacts. Every toggle and the activation delay come from the persisted `TouchGestureSettings` store.
- **Responsive drawers with CSS-only layout.** Above 1100 px the studio keeps its three columns unchanged. At 1100 px and below, `App` starts with both side panels closed and styles the existing toolrail/left-panel/right-panel as fixed overlay drawers (with a backdrop and explicit close buttons) while the canvas takes the full width; `matchMedia` listeners reset panel state when crossing the breakpoint. Phones get a compact top bar, labelled floating panel buttons, a horizontally scrollable one-row timeline toolbar with a minimise/expand control, viewport-fitted modals and a two-column gallery. Coarse-pointer rules enlarge controls and make hover-only actions always visible.

## Verification

Automated Playwright/Chromium suites (headless, fresh browser contexts) cover:

- **Suite A — tools, gestures & workspaces (76 checks):** gallery empty state; new illustration; brush pixels + undo/redo; real eraser pixel removal and `E` after slider focus; smudge; bucket; gradient colour transition; shape; text; eyedropper and right-click quick eyedropper; selection copy/paste/delete; Space pan, wheel zoom, Shift+wheel rotate, R+drag rotate, Z+drag zoom, Ctrl+Alt drag brush size, `[` `]`, B/E; shortcut sheet and About copy checks; separate Animate layers/canvases, Frame N Layers labels, Add frame copy, Blank frame, per-frame pixel isolation, independent undo, playback start/stop.
- **Suite B — timelapse journal, gallery & recovery (50 checks):** idle produces no captures; each stroke produces one capture with label; undo removes captures, redo restores order/labels; new action replaces undone future; rapid draw→undo→redo and draw→undo with pending encoding; no manual capture controls; GIF and MP4 export; Ctrl+S/autosave; IndexedDB project + journal integrity and counts; persistence across full page reload; corrupt project payload → recovered artwork from newest journal capture; gallery re-save; new Animation document with separate layers; gallery autosave, rename, `.f2d` download/open, delete; forbidden-name scan.
- **Suite C — autosave & demo export (11 checks):** immediate leave saves work; demo opens in Animate (4 frames, 21 timelapse stages), animation GIF/MP4, switch to Illustrate with separate layers and no timeline, PNG, v2 project download, onion popover, local gallery listing.
- **Suite D — layer tracks (Flash-style) timeline (116 checks):** New Artwork Layer tracks option; layer rows/keyframes on creation; timelapse capture + undo/redo while painting keyframes; add layer row; F5 insert frame; F6 insert keyframe (own independent layer canvas); F7 blank keyframe; held-frame editing edits the owning keyframe; Shift+F6 clear keyframe → held frame; toolbar Keyframe/Blank/Clear/Frame buttons; undo/redo of all keyframe actions; double-click held cell inserts keyframe; row rename, visibility eye, lock, move up/down, duplicate (copy-on-write), merge down (lossless composite), delete row, delete frame column; playback/P key; onion popover; layer-mode GIF/MP4/PNG exports; `.f2d` with `layerTimeline` (no duplicated frames), IndexedDB metadata, reload persistence, reopen + `.f2d` round-trip with identical composites; switching to Frames preserves every composite and is undoable/redoable; demo frame strip → 6 layer rows × 4 keyframes preserving composites; updated shortcut sheet, About copy and forbidden-name scan.
- **Edge D — conversion & persistence edge cases (15 checks):** frame strip → layer tracks when layers differ between frames (missing layers become blank keyframes, composites preserved, undo restores original frame sets); saving an artwork while in the Illustrate workspace keeps hidden layer-timeline state, reopening restores Illustrate without timeline, switching to Animate restores layer timeline and identical animation composites.
- **Suite E — touchscreen gestures & responsive layouts (86 checks):** touch setup with drawers closed by default; two-finger tap undo (pixels + timelapse capture) and three-finger tap redo; second-finger cancel drawing (no pixels, history, timelapse or undo/redo side effects); two-finger pan, pinch zoom and circular rotate; long-press Quick Eyedropper with confirmation, mark discard and second-finger cancel; Gestures & touch dialog toggles, 1.5 s activation-time slider behaviour, disabled slider while off, localStorage persistence across reload, Reset to defaults, View rotation off (with pan still working), Undo/Redo tap toggles off while keyboard shortcuts still work; stylus palm rejection on/off with pen-to-finger takeover; phone 360×800 gallery/header/modals/Tools & Color & Layers drawers/close buttons/backdrop/menu/Animate dock collapse-expand/add-frame/card menu; phone landscape 800×360 auto-minimised timeline and compact top bar; tablet portrait 768×1024 layer-timeline layout and overlays; tablet landscape 1280×800 three-column layout with horizontal touch-friendly Tools / Color & Layers buttons and single-line layer heading; zero horizontal overflow at every size.
- **PWA suite (34 checks, run against production builds served under a GitHub-Pages-style `/the-free-2d-app/` subpath):** relative manifest/link resolution, theme + mobile/Apple meta tags, manifest fields and all four icons (real PNG dimensions), service-worker scope and activation, versioned precache contents, `version.json` build, Chrome CDP manifest parse and zero installability errors, gallery version badge, Versions & updates modal content (installed version/build, 3 changelog releases, current badge, install guidance), Check for updates → up to date, offline reload from cache, offline modal state and offline check result, reconnect → up to date, switching the server to a newer build → update available with build details, Update now → reload, only the new cache remains, new worker controls the page, modal reports the new build and no further update action.
- `tsc --noEmit` and `npm run build` pass; production smoke tested (empty gallery, brush + eraser pixels via real UI, gallery persistence after reload) plus production layer-timeline UI checks.
- Total: **388 automated checks** across seven fresh-context suites.

## Known limitations

- Local gallery data lives in this browser's IndexedDB; clearing site data removes it. Use **Download .f2d** for backups. There is no cloud sync or account system.
- The studio is responsive from desktop down to phones: phone portrait/landscape, tablet portrait/landscape and desktop layouts are covered by automated tests at 360×800, 800×360, 768×1024, 1024×768 and 1280×800. Canvas performance on very large artworks still depends on the device's browser and CPU. Touch gestures are implemented with Pointer Events, so they need a modern browser (Chrome/Edge/Firefox/Safari); system-level edge swipes and iOS Safari multitasking gestures are outside the app's control.
- Touch tuning: two-/three-finger taps accept up to 14 px of finger movement within a 520 ms window after the second finger lands; a second finger arriving more than 150 ms into a drawing gesture cancels the stroke without triggering undo. Quick Eyedropper long-press applies to the Brush tool with touch input and can be adjusted from 0.1 s to 2.0 s. Stylus barrel buttons, squeeze gestures and hover previews are not mapped by the app (right-click Quick Eyedropper, pressure and the `Ctrl+Alt` brush-size drag continue to work).
- The smudge tool carries sampled colour rather than displacing pixels; wet-media effects remain approximated with textured/soft tips.
- Not included: effects/filter gallery, materials library, multi-ruler guides beyond Mirror X, audio tracks, vector/3D/adjustment layer types, AI features, or a mobile app.
- GIF export is limited to 256 colours per frame (no dithering). Timelapse capture size is capped at 1280 px on the long edge.
- Recovery restores the newest valid capture as a flattened layer (plus the timelapse history); per-layer structure is retained when the main project data is readable.
- Layer tracks limits: 600 frame columns, 64 layer rows and 1000 keyframes per row. Layer settings (visibility, opacity, blend, clipping, lock, alpha lock) are shared by the whole row, while each keyframe's drawing is independent. Frame strip → layer tracks conversion matches layers across frames by name and uses the first-seen settings for each row; missing layers become blank keyframes. Drawing on a held cell edits the keyframe that owns it — press F6 or double-click first to give that frame its own drawing. Layer-track documents saved by this version store their animation only in `layerTimeline`, so an older build that does not know that field cannot open the animation part.
- PWA notes: the service worker and install/update flow only activate in production builds (the dev server never registers a worker). The **Install app** button appears only when the browser fires `beforeinstallprompt` (Chrome/Edge); otherwise use the browser menu's **Add to Home screen** / **Install app**, or Safari's Share → Add to Home Screen on iOS. Offline support caches static app files — artworks, journals and settings live in this browser's IndexedDB and are not uploaded. A service worker needs HTTPS (GitHub Pages provides it) or `localhost`; browser private/incognito windows may not keep installed apps or caches. Completely clearing site data removes local artworks, so keep `.f2d` backups.

## Credits

Built with React, Vite, TypeScript, Zustand, gifenc, mp4-muxer, Lucide, and the variable Manrope and Space Grotesk typefaces via Fontsource.

Contributor architecture notes live in [docs/architecture.md](docs/architecture.md); they are not part of the app's UI or About screen.
