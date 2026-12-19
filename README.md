<p align="center">
  <img src="assets/icon.svg" width="76" height="76" alt="The Free 2D App icon">
</p>

<h1 align="center">The Free 2D App</h1>

<p align="center"><strong>Draw. Animate. Replay.</strong><br>
A free, local-first illustration, frame-animation and speedpaint timelapse studio that runs entirely in your browser — installable as an offline web app.</p>

<p align="center"><strong>Installable PWA</strong> · <strong>Version 2.6.0</strong> · <strong>Offline-ready</strong> · <strong>GitHub Pages</strong><br><a href="https://minicookiewolf.github.io/the-free-2d-app/"><strong>Open The Free 2D App →</strong></a></p>

![My Gallery](docs/screenshots/gallery.png)

## What is this?

**The Free 2D App** is a complete 2D art studio for the web. It opens on **My Gallery**, where your artworks are saved locally on this device. From there you can create an **Illustration** with its own layers, or an **Animation** using either a **Frame strip** (every frame owns a separate layer stack) or **Layer tracks** (a Flash-style timeline with layers as separate rows and independent keyframes across frames). Timelapse recording is always on in the background and driven by changes, so a speedpaint can be exported at the end — or used to recover the artwork if saved data is ever damaged.

It is an **installable Progressive Web App**: served statically from GitHub Pages, it can be installed from Chrome or Edge on an Android tablet, phone or desktop, launches full-screen, and keeps working offline from a versioned service-worker cache. The **Versions & updates** dialog lists app versions with a full changelog and includes a **Check for updates** button that compares the installed build with the latest published build and installs it in one tap.

The studio uses a canvas-first layout on every screen size: a full-bleed stage between dark circular top controls (Undo, Redo and View, Selection, Stabilizer, Shape, Ruler & symmetry, Materials & import popovers), two contextual bottom sliders and a compact bottom tool bar. On landscape tablets and desktop windows it adds a persistent labelled **tool rail** whose capacity follows the available height - all 12 tools fit at 1024x768, and extra tools move behind **More** on shorter screens; portrait tablets get a three-column Tools sheet and roomier touch controls. **Tools, Brush, Color, Layer, Filters & adjustments, Export and Menu** open as floating dark sheets over the stage so the canvas and sliders stay visible. The **Color sheet** pairs a hue ring with an inner saturation/brightness diamond, recent/palette swatches, RGB/HSB tabs, hex and alpha. The **Brush sheet** lists 15 presets with search, group filters, live previews, paint-mixing controls and a collapsible Brush lab. **Shape** fill and outline colors can each follow the current brush color, the secondary color or a custom color picked in the Shape popover. The **canvas background** (white, transparent, warm paper or any custom color) is a document setting behind every layer and is not a layer itself. A **Blur tool**, freehand **Lasso** selection, **Mirror X / Mirror Y / 4-way / Radial** symmetry modes and a live **Filter Studio** (blur, sharpen, brightness & contrast, hue/saturation/lightness, posterize, invert, grayscale, sepia) round out the drawing toolkit. The **Blur tool** and **paint-mixing brushes** are optimized for smooth real-time strokes, and the **Layer sheet** adds nested **folders**, long-press or grip **drag reorder** with folder drop zones and group/ungroup shortcuts. A floating **reference window** can import any image, be dragged and resized, and have its colors picked with its eyedropper or Alt+click. On touchscreens you can navigate and edit with familiar gestures - drag two fingers to move the canvas, pinch to zoom, circle to rotate, tap two fingers to undo, tap three fingers to redo, long-press with the Brush for Quick Eyedropper, and touch with a second finger while drawing to cancel the stroke. All touch shortcuts and the Quick Eyedropper delay are configurable under **Menu > Gestures & touch**.

![Versions & updates — installed version, Check for updates and changelog](docs/screenshots/versions-updates.png)

| Illustration workspace | Animation — Frame strip |
| --- | --- |
| ![Illustration workspace](docs/screenshots/illustrate.png) | ![Animation workspace](docs/screenshots/animate.png) |

| Brush sheet — paint mixing | Color sheet — wheel & diamond |
| --- | --- |
| ![Brush sheet with Paint mixing controls](docs/screenshots/brush-mixer.png) | ![Color wheel and diamond sheet](docs/screenshots/color-wheel.png) |

| Tablet landscape — persistent tool rail & reference window | Real-time blend stroke (green → olive → orange) |
| --- | --- |
| ![Tablet landscape studio with tool rail and reference window](docs/screenshots/tablet-landscape.png) | ![Real-time paint blend stroke over yellow and red paint](docs/screenshots/live-mixing.png) |

| Shape fill & outline colours | Canvas background panel (separate from layers) |
| --- | --- |
| ![Shape tool fill and outline colour options](docs/screenshots/shape-colors.png) | ![Layer sheet with canvas background controls](docs/screenshots/background-layers.png) |

| Animation — Layer tracks (Flash-style) | Demo converted to Layer tracks |
| --- | --- |
| ![Layer tracks timeline](docs/screenshots/layer-timeline.png) | ![Demo artwork on the Layer tracks timeline](docs/screenshots/layer-timeline-demo.png) |

| Freehand lasso & Blur tool | Symmetry modes - radial copies |
| --- | --- |
| ![Freehand lasso outline with the Blur tool active](docs/screenshots/blur-lasso.png) | ![Radial symmetry mode with mirrored guides](docs/screenshots/symmetry-modes.png) |

| Live Filter Studio - Posterize preview |
| --- |
| ![Filter Studio with a live Posterize preview on the demo artwork](docs/screenshots/filter-studio.png) |

| Layer folders, nesting & long-press drag reorder |
| --- |
| ![Layer sheet with nested folders, child layers and a floating drag ghost above a drop indicator](docs/screenshots/layer-folders.png) |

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

- **Brushes:** 15 presets — Ink Liner, Dip Pen, Soft Pencil, Charcoal, Studio Marker, Calligraphy, Airbrush, Gouache, Watercolor, Neon Glow, plus five paint-mixing brushes: **Pigment Mixer, Wet Oil Blend, Watercolor Blend, Clean Blender and Perceptual Glaze** — with size, opacity, flow, stabilizer, hardness, spacing, texture, jitter, nib angle/thickness, pressure → size/opacity and blend modes. Tip types include round, soft gradient, flat nib, procedural grain and glow. Open the **Brush sheet** from the bottom tool button or size disc to filter/search presets, preview strokes, enable or tune **Paint mixing**, or expand **Brush lab**.
- **Wet paint mixing:** a reservoir of carried paint blends in real time. Every dab picks up colour from the canvas (weighted by dab falloff and **Wetness**), mixes it into the reservoir by **Mix strength**, keeps carried paint alive according to **Paint carry**, and deposits the mixture with wet blending or plain over. A softly blurred local paint field sampled from the canvas under the brush footprint feeds into the carried paint per pixel, so adjacent colours melt across edges while you drag instead of waiting for the stroke to finish; the live carried colour is also streamed to the bottom colour square (pulsing live ring) and the rail brush button. Three colour models: **Regular** (direct digital blend), **Perceptual** (OKLab blend with strength blending) and **Pigment** (subtractive OKLCh blend that carries hue, bends blue→yellow through green, darkens dense mixes and mutes near-complementary pairs). Controls also include **Paint load** (0 = clean blender), **Bristle blend**, **Hue vividness**, **Auto load**, **Auto clean**, **Sample merged** and **Mix with canvas**, with a live blue→green→yellow blend sample. Five presets ship ready to use: **Pigment Mixer, Wet Oil Blend, Watercolor Blend, Clean Blender and Perceptual Glaze**. Mixing strokes support undo/redo, timelapse capture, Mirror X/Y, 4-way and radial symmetry, selections, alpha lock and second-finger/Quick Eyedropper cancellation. The mixing engine uses CPU-backed working canvases, coarse pick-up sampling for large brushes, radial falloff LUTs, sparse per-cell local-field diffusion, a per-dab typed colour cache and adaptive dab spacing for 4-way/radial copies, so large wet brushes stay smooth.
- **Paint studio controls:** **View** popover (workspace switch, artwork rename, zoom −/+/Fit/100%/Reset and timeline collapse); **Selection** popover; **Stabilizer** popover; **Shape tool** popover (including fill/outline colour sources); **Ruler & symmetry** popover; **Materials & import** popover (import image as layer, open a **Reference window**, add text, add layer, save, timelapse, new artwork). The bottom bar swaps colours, opens the active tool sheet, shows a live size disc (and live mixed-paint colour while blending), opens the Color sheet, opens the Tools sheet, shows the layer count and opens the Menu. Two contextual bottom slider rows expose the active tool's primary controls with −/+ step buttons.
- **Eraser:** size, opacity, flow, hardness, stabilizer, pressure and Mirror X; verified pixel removal with no-op protection (erasing blank pixels never creates empty undo steps).
- **Smudge:** samples paint under the cursor and carries it along the stroke.
- **Blur (`K`):** a feathered local blur brush with Thickness and Strength sliders, a live size ring and Ctrl+Alt drag resizing. At stroke start the active layer is pre-blurred once through native Canvas 2D Gaussian filtering with replicated edges; every dab then composites a feathered crop of that blurred source with canvas drawing, skipping empty regions via a tiny alpha proxy and never reading pixels back during the drag. Blur respects lasso/rectangular selections, alpha lock, every symmetry mode and each stroke is one undoable, timelapse-aware Blur stroke. In benchmarks, 120 px radial-12 blur reaches 2.1 ms p95 per pointer move with zero long frames.
- **Bucket fill:** contiguous or global, tolerance 0–100, respects alpha and selections.
- **Gradient:** linear/radial, primary → transparent or primary → secondary, reverse, opacity, Shift-constrained.
- **Shapes:** line, rectangle and ellipse; stroke, fill or both; Shift constrains to 45°/squares/circles. **Fill color** and **Outline color** can each follow the current brush color, the secondary color or a custom color picked in the Shape popover; line shapes get a Line color selector and Brush-sourced colours update immediately when the brush colour changes.
- **Text:** multi-line, font, size, bold/italic, alignment, outline and live preview.
- **Eyedropper:** merged or active-layer sampling, plus **right-click Quick Eyedropper** with painting tools.
- **Select tool - Rectangle or Lasso:** click the Select tool, then switch its shape in the Selection popover or the Tools sheet, or press `M` for a rectangle and `L` for freehand lasso. Drag to draw the selection (marching ants trace the freehand outline). Copy, cut, paste, clear and drag-move act on the precise masked pixels; brush, eraser, smudge, blur, shapes, gradients, bucket fill and filters stay inside the outline and skip bounding-box-only pixels. Select all, deselect, and a second finger cancels a new lasso drag and restores the previous selection.

### 5. Layers and color

- **Layer sheet:** FX button for Filters & adjustments, Add folder, active-layer/folder preview, light layer cards with thumbnails or folder icons, visibility eye, index, expand/collapse chevrons, lock badges, drag grips, indentation, double-click rename, blend mode and opacity footer; add layer, add folder, duplicate, merge down, move up/down, delete, lock, alpha lock and clipping actions.
- **Layer folders:** click **Add folder** in the Layer sheet to create a folder above the active layer/folder. New layers created while a folder is selected go inside it at the top; folders can contain layers and other folders (nested indentation, expand/collapse chevrons, folder preview glyph, item counts). Visibility, opacity, blend mode and clipping masks set on a folder apply to the composited group; folders are undoable/timelapse-aware, duplicate with their entire subtree, delete safely (locked descendants block deletion), and survive `.f2d` save/load while legacy flat projects still open unchanged. Ctrl+G wraps the active layer/folder in a new folder and Ctrl+Shift+G ungroups the active folder. Layer folders are available in Illustration and frame-strip stacks; Layer tracks stays flat and disables Add folder.
- **Drag reorder:** press and hold a layer/folder row on touch (380 ms; 280 ms mouse) or drag its grip handle to pick it up with a floating ghost card. Drop above or below another row, or onto the middle of a folder row to move a layer/folder inside that folder; folders cannot be dropped into their own descendants, the list auto-scrolls near its edges, drop indicators highlight the destination, and releasing records one undoable **Reorder layer** step (also works for Layer tracks rows).
- **Canvas background (separate from layers):** the document background is white, transparent, warm paper or any custom colour and sits behind every layer. It is not a layer: the first layer starts empty, erasing, hiding or deleting layers never removes the background, and changing the background never edits layer pixels. Choose it when creating an artwork or any time from the **Canvas background** panel in the Layer sheet; changes are undoable and timelapse-aware, exported correctly (PNG keeps true transparency only in Transparent mode, JPEG/video/GIF composite on the background with white fallback for transparent), saved in `.f2d` projects and loaded with a transparent fallback for older projects that already have their own Paper layers.
- **Symmetry modes:** the Ruler & symmetry popover offers Off, Mirror X, Mirror Y, 4-way mirror and Radial symmetry with 2-12 copies. Dashed mirror lines or radial spokes are drawn inside the canvas, and stamps, wet-mixing brushes, smudge, blur, eraser and Shape strokes all follow the active mode. The quick on/off switch still turns Mirror X on when symmetry is off.
- **Filter Studio (FX):** the FX button in the Layer sheet opens live filters for the active layer: Blur (0-40 px radius), Sharpen, Brightness & Contrast, Hue/Saturation/Lightness, Posterize (2-16 levels), Invert, Grayscale and Sepia. The composited canvas updates while you drag sliders without changing layer pixels; Reset restores defaults, Cancel or closing discards the preview, and Apply commits one undoable, timelapse-aware Filter history step. Filters respect rectangular and lasso selections, preserve alpha under alpha lock, and show a lock note with Apply disabled on locked layers.
- **Reference window:** open it from **Materials & import → Reference window…** or **Menu → Reference window…** and choose any image. The floating window starts near the upper-left of the stage, drags by its header, resizes from its corner grip, clamps inside the stage, and offers replace, close and an eyedropper toggle. With picking active click the image to sample a pixel; Alt+click picks at any time. Picked colours update the brush colour and recent colours with a confirmation toast. The reference window is a studio aid only — it is never embedded in exported artwork or project files.
- **Color sheet:** an interactive 236 px hue ring with an inner saturation/brightness diamond (drag either directly), recent colours (eight fixed slots so the sheet never jumps), 24 curated palette swatches, RGB and HSB slider tabs, a HEX field, alpha slider and an Eyedropper shortcut. Primary/secondary swatches and swap remain on the bottom bar.
- **Brush sheet:** group tabs (All, Inking, Sketch, Paint, Mix), search, 15 preview presets, a live hero preview, paint-mixing panel, and Brush lab (flow, hardness, spacing, texture, jitter, stabilizer, nib angle/thickness, pressure → size/opacity and brush blend mode). The stabilizer also has its own top-bar popover.
- **Sheets and popovers** are dark, translucent, rounded surfaces over the canvas; tools and colour sheets dock bottom-left, brush/export sheets centre, layer/menu sheets dock bottom-right. The gallery, New Artwork, Touch settings, Shortcuts, Updates, Timelapse, About and Text dialogs keep their light, accessible layouts.

### 6. Canvas navigation, gestures and shortcuts

| Action | Gesture / key |
| --- | --- |
| Move canvas | Hold `Space` + drag (or Hand tool / middle mouse) |
| Zoom canvas | `Alt` + `Space` + drag, or hold `Z` + drag; mouse wheel; pinch |
| Rotate canvas | `Shift` + `Space` + drag, or hold `R` + drag; `Shift` + wheel |
| Change brush size | `Ctrl` + `Alt` + drag (or `[` / `]`) |
| Quick Eyedropper | Right-click while painting |
| Brush / Eraser | `B` / `E` (works even after touching a slider) |
| Other tools | `S` Smudge - `K` Blur - `G` Bucket - `F` Gradient - `U` Shapes - `T` Text - `I` Eyedropper - `M` Rectangular select - `L` Lasso select - `H` Pan |
| Swap colors | `X` |
| Copy / Cut / Paste | `Ctrl/Cmd + C` / `X` / `V` |
| Undo / Redo | `Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z` (or `Ctrl + Y`) |
| Select all / Deselect | `Ctrl/Cmd + A` / `Ctrl/Cmd + D` |
| Clear selected pixels | `Delete` / `BackSpace` |
| Layers & folders | `Ctrl+Shift+N` new layer - `Ctrl+J` duplicate - `Ctrl+E` merge down - `Ctrl+G` / `Ctrl+Shift+G` group / ungroup |
| Move layers | `Ctrl+]` / `Ctrl+[` up / down - `Ctrl+Shift+]` / `Ctrl+Shift+[` bring to front / send to back |
| Select layers | `Alt+]` / `Alt+[` or `PageUp` / `PageDown` select above / below |
| Zoom & view | `+` / `-` zoom in / out - `Ctrl+0` / `Ctrl+1` fit / 100% - `0` / `1` fit / reset |
| Save / project | `Ctrl+S` save to gallery - `Ctrl+Shift+S` download `.f2d` project - `Ctrl+N` new artwork |
| Reset colors | `D` black primary / white secondary - `X` swap colors |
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

**Adaptive tablet, phone and desktop layout:**

- **Autodetected tool rail:** when the viewport is at least 960 px wide, 560 px tall and has a landscape-style aspect ratio of 1.2 or more (landscape tablets, laptops and desktops), the studio enters wide mode and renders a persistent 82 px labelled tool rail on the left. The rail has a round Brush settings button at the top (with a live brush-colour dot) and a 41 px tile for each tool with icon and label, highlighted in blue when active. Tool clicks switch immediately and close any open sheet.
- **Capacity follows available space:** a ResizeObserver measures the rail tools area and fits as many 41 px tool tiles as the height allows. At 1024×768 and 1280×800 all 12 tools fit; on shorter wide screens (for example 1024×600) the remaining tools collapse into a **More** tile that opens the full Tools sheet. Rotating a tablet or resizing the window recalculates both wide mode and rail capacity live.
- **Tablet sizing & sheets:** tablets and large touch screens (≥700 px wide and ≥600 px tall) get 42 px top circles, 40 px bottom-bar buttons, a 46 px size disc, a 58 px bottom bar, 35 px slider rows and wider floating sheets. The Tools sheet switches to a three-column grid with larger vertical tiles so all 12 tools are visible at once in both landscape and portrait. The Shape, Layer, Color, Brush, Menu and Export sheets remain docked over the stage.
- **Phones & compact landscape:** phone portrait keeps the compact sheet-based layout with two-column Tools sheet, 8 circular top controls, two contextual slider rows and the bottom bar. Short landscape viewports (≤520 px tall) compress top circles to 31 px, sliders to 23 px rows and the bottom bar to 40 px; landscape phones also start with the timeline minimised.
- **Stage, popovers and bottom controls:** the stage is always full-bleed; popovers are measured against the viewport and clamped inside it. The bottom slider stack hides when the active tool has no slider controls (for example Pan, Select or Eyedropper), giving those tools more canvas room. Phone fit-view uses a 10 px margin so artwork fills nearly the full width.
- **Timeline dock:** in Animate mode the timeline sits between the stage and sliders with a dark surface. On narrow phones the FPS/playback-mode strip takes its own horizontally scrollable row, frame/keyframe actions stay grouped with compact buttons, the Frames/Layers switch and cards/layer grid remain full-width, and **Minimize timeline / Expand timeline** collapses the dock.
- **Gallery, modals & touch devices:** the gallery keeps its light responsive layout (two-column phone grid, compact header, centred card menu); modals reflow to one column with touch-sized footers; coarse-pointer devices get larger tap targets and always-visible frame/artwork menu actions. Studio and gallery use `100dvh` with safe-area padding.

### 8. Installable web app, versions & updates (PWA)

- **Manifest & icons:** `public/manifest.webmanifest` declares `The Free 2D App` / `Free 2D`, standalone display, relative `start_url`/`scope`, theme/background colours and 192, 512 plus maskable 192/512 PNG icons. `index.html` links the manifest, icons and theme-colour / mobile / Apple web-app meta tags.
- **Service worker:** production builds generate `sw.js` with a versioned precache (`free2d-precache-<version>-<build>`) of the app shell, icons, manifest, scripts, styles and fonts. Navigations are network-first with an offline fallback to the cached shell; versioned assets are cache-first; unknown same-origin assets are cached at runtime; `version.json` and `sw.js` are never intercepted. A new worker waits (no automatic `skipWaiting`) so the page can offer an update; activating it deletes old app caches and claims clients.
- **Installing on an Android tablet:** open the hosted app in Chrome, tap the menu (⋮) and choose **Add to Home screen** / **Install app** (or press the **Install app** button in Versions & updates when Chrome offers the install prompt). It launches full-screen without browser chrome. On desktop Chrome/Edge, use the install icon in the address bar. On iPhone/iPad Safari, use Share → Add to Home Screen.
- **Offline use:** after the first online load the app opens and paints, animates and edits from the local cache; artworks are already stored locally in IndexedDB. Updates are fetched the next time you are online.
- **Versions & changelog:** the current version comes from `package.json` (`2.6.0`) and is injected at build time alongside a unique build id and build date. The changelog lives in `src/version.ts` and lists each release's title, date and highlights. Open **Versions & updates** from the gallery header version badge (`v2.6.0`), **Menu → Versions & updates…** in the studio, or the **Changelog & updates** button in About.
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
    StudioEngine.ts    Canvas 2D engine: illustration + animation workspaces, frame-strip and layer-keyframe timelines, tools, separate document background, wet paint-mixing reservoir, shape colour sources, history, timelapse queue, project I/O, exports
    colorMix.ts        Colour models (regular, OKLab perceptual, subtractive OKLCh pigment), premultiplied wet mixing, mixer settings/lookup curves, reservoir helpers
    brushes.ts         Brush presets (15 incl. 5 paint-mixing presets), stamp rendering, procedural grain, previews (incl. mixing-stroke preview)
    timelapse.ts       Always-on change-driven journal: tokenised captures, undo/redo sync, bounded thinning
    exporters.ts       WebCodecs H.264 + mp4-muxer, MediaRecorder fallback, gifenc GIF
    demo.ts            Procedural Moonlit Lake artwork: 4 animation frames + 21 timelapse stages
    types.ts           Shared types, colour helpers, MixerSettings, project schema
  components/          Gallery, CanvasStage, BottomDock, PaintStudio (+ PaintTopBar, PaintSliders, PaintBottomBar, PaintSheets, PaintBits), TouchSettingsModal, UpdatesModal, modals, overlays; earlier TopBar/ToolRail/ToolPanel/ColorPanel/LayersPanel remain unused by 2.5.0
  gallery.ts           IndexedDB stores: artworks + journals
  galleryService.ts    Autosave, journal persistence, recovery, gallery launch/open helpers
  store.ts             Zustand UI store
  bridge.ts            Engine ↔ store wiring
  engineInstance.ts    Shared engine instance
  pwa.ts               Service-worker registration, update detection/apply, install prompt, PWA state store
  version.ts           App version/build constants + CHANGELOG entries
  App.tsx              Gallery/studio routing, shortcuts, gesture keys, drag/drop, PaintStudio mounting
  styles.css           Base studio layout
  clean-theme.css      Clean light theme for gallery/modals, timeline and PWA UI
  paint-studio.css     Dark canvas-first paint studio chrome, popovers, floating sheets, reference window, bottom sliders/bar, adaptive rail/tablet/phone/landscape rules and dark timeline overrides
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
- **Canvas-first paint studio shell.** `PaintStudio` replaces the three-column desktop chrome with a dark, compact frame around the same `CanvasStage` and `BottomDock`: `PaintTopBar` renders eight circular buttons (Undo/Redo plus six viewport-measured popovers), `PaintSliders` derives two contextual rows from the active tool, and `PaintBottomBar` exposes swap, active tool, size disc, colour square, tool picker, layer count and menu. `PaintSheets` hosts six floating sheets (Tools, Brush, Color, Layer, Export, Menu) inside the stage so the top bar, sliders and bottom bar stay usable; a single `sheet` state in `PaintStudio` switches between them and a transparent backdrop closes on outside tap. The Color sheet draws the hue ring and saturation/brightness diamond on a canvas (the diamond uses the rotated-HSV-square mapping `x=(S+V−1)R, y=(S−V)R`). The Menu switches to Export without losing the session, and keeps every existing modal, PWA update flow, save and export one tap away.
- **Paint-mixing reservoir.** `colorMix.ts` holds the shared colour maths: regular sRGB lerp, OKLab perceptual interpolation with strength blending, and a subtractive pigment model that interpolates lightness/chroma in OKLCh, carries hue along the shorter arc, bends blue→yellow through green, darkens dense mid-mixes and mutes near-complementary pairs. `mixPremultipliedPixel` blends premultiplied pixels with alpha-weighted colour shares and a quantisation-tolerant equality guard so repeated passes on one colour never drift. `StudioEngine` keeps carried paint in the `StrokeGesture.mixer` state: each dab samples the layer under the tip (or the merged composite for Sample merged), blends the picked colour into the reservoir using Mix strength and the selected model, decays carried load with Paint carry, and deposits the reservoir per pixel with wet mixing or plain over. Paint load 0 makes a clean blender; `autoLoad` reloads the brush colour at stroke start; `autoClean` clears the reservoir at stroke end; otherwise paint is remembered across strokes. Mixing strokes reuse the normal stroke gesture lifecycle, so history, timelapse, cancel-with-second-finger, Quick Eyedropper, selections, alpha lock and symmetry work unchanged.
- **Brush presets and previews.** Five paint-mixing presets join the ten originals (`Pigment Mixer`, `Wet Oil Blend`, `Watercolor Blend`, `Clean Blender`, `Perceptual Glaze`). `renderBrushPreview` detects a mixing brush and paints a multi-colour band, then simulates the carried reservoir travelling across it, so preset thumbnails and the Brush hero preview show real colour transitions.
- **Tablet-adaptive rail and live studio layout.** `PaintStudio` computes wide mode from `window.innerWidth/innerHeight` on mount and on resize/orientation/visualViewport events: width ≥960, height ≥560 and aspect ratio ≥1.2 renders `PaintToolRail` beside the centered stage/timeline column. The rail uses a ResizeObserver over `.pst-rail-tools`, measures the first tile height and computed row gap, and sets capacity = floor((height+gap)/(tile+gap)); all tools are shown when they fit, otherwise the last slot becomes a **More** tile that opens the Tools sheet. Portrait tablets keep the sheet workflow with a three-column Tools grid and larger touch targets via `paint-studio.css` media queries, while phone and short-landscape rules preserve compact chrome. The active tool's live mixed colour is read from `store.mixColor` by both `PaintBottomBar` and `PaintToolRail`.
- **Real-time local paint blending.** Inside `mixerDepositAt`, when Bristle blend is above zero the engine builds a coarse cell grid over the dab bounding box, accumulating premultiplied colour and alpha sums, blurs that grid with a 3×3 box kernel and stores blurred premultiplied sums. Each pixel bilinearly samples the field (blended premultiplied sums divided by blended alpha) and mixes it into the carried paint using an amount scaled by diffusion, wetness and deterministic grain before the wet-mix deposit. This gives true two-way local blending across colour boundaries during the drag. The reservoir also emits throttled `onMixColor` updates via the bridge to `store.mixColor`, which drives a pulsing live ring on the bottom colour square and the rail brush-colour dot; the callback emits null when the stroke settles or the mixer/tool is disabled.
- **Shape fill/outline colour sources.** `ShapeSettings` adds `fillSource`, `fillColor`, `strokeSource` and `strokeColor` with sources `primary`, `secondary` and `custom` (defaults: both primary, i.e. the current brush colour). `StudioEngine.resolveShapeColor` resolves those sources against live `primary`/`secondary` values at draw time, so Brush-sourced fill or outline colours update when the user changes colours. Line shapes resolve their stroke source; rectangle/ellipse fill and outline resolve independently; the Shape popover shows only the rows relevant to the chosen kind and paint mode.
- **Document background separate from layers.** `DocInfo.background` / `BackgroundSettings` (`white` | `transparent` | `color`, plus hex colour) lives on the engine and is saved as an optional `background` field in `.f2d` manifests. New projects start with one empty `Layer 1` and set the background separately. `renderFrameTo` paints the document background by default (explicit string overrides or `noBackground: true` for onion ghosts and merge-down). Stage rendering draws the checkerboard first and then the composite (so transparent shows checker and opaque backgrounds cover it). `exportStill` uses the document background for PNG and JPEG (white fallback for transparent JPEG), video/GIF use the background with white fallback, timelapse captures render the composite with background on a white underlay, and gallery/frame thumbnails include the background in their freshness signature. Legacy v2 projects without `background` load as transparent so their existing Paper layer still looks unchanged. Background edits push a `Change background` history entry and timelapse capture.
- **Reference window.** `ReferenceWindow` renders a floating panel inside `.pst-stage`: on import the selected file is read as a data URL, decoded into a hidden-by-CSS canvas capped at 1400 px long edge (with `willReadFrequently`), and displayed contain-fitted in the window body. Header drag and corner resize use Pointer Events with pointer capture; rectangles are clamped to the stage and re-clamped by a ResizeObserver when the stage changes. Picking maps client coordinates into canvas pixels and calls `getImageData` on click when eyedropper mode is on or Alt is held, updates primary/recent colours and shows a short-lived pick marker and toast. The window keeps its own state in `PaintStudio` and is never serialized into the document or project.


## Verification

Automated Playwright/Chromium suites (headless, fresh browser contexts) cover:

- **Suite F — paint studio, floating sheets & paint mixing (162 checks):** colour-math assertions for regular/perceptual/pigment models (blue+yellow→green, red+yellow→orange, blue+red→violet, red+cyan→muted neutral, white+blue→light blue, endpoint identity, premultiplied alpha behaviour, retention/pick-up curves); phone chrome structure (8 top circles, 6 popovers, 2 contextual sliders, exact bottom-bar actions, size disc, layer badge, no horizontal overflow, stage/canvas footprint); brush, undo/redo top buttons; slider ± and range updates; colour swap; Tools sheet (12 tools, no clipped labels, Eraser switch, symmetry toggle, backdrop dismissal); all six top popovers (View zoom/rename, Selection select/deselect, Stabilizer slider & switch, Shape controls, Symmetry switch, Materials & import text modal); Color wheel sheet (ring click, diamond drag to vivid hue and white, recent colour slots, palette swatch, RGB tab, HSB tab, hex field, alpha slider, eyedropper link); Brush sheet (15 presets, 5 Mix presets, search, selection updates engine, mixer mode tabs/sliders/switches, blend sample, Brush lab flow/hardness/blend/pressure, Ink Liner reset); Layer sheet (add, rename, hide/show, opacity, blend, lock, alpha lock, clip, move, duplicate, merge, delete, select, bottom-layer disables); Menu/Export sheets (mode switch, title rename, export items, disabled animation exports, real PNG and `.f2d` downloads, all five dialogs open/close, save, back to gallery); Animate timeline dark surface, add frame, no overflow, illustration switch hides dock, image import adds layer; wet mixing engine on canvas (yellow field + Pigment Mixer stroke becomes green, stroke shifts along its length, history label, undo restores yellow, redo restores exact pixel, Regular vs Pigment differ, Clean Blender leaves yellow intact, Auto clean/load reservoir persistence, cleanMixerReservoir, Mirror X symmetry with mixing stroke, two-finger pan remains functional, zero page errors); forbidden-name scan.
- **Suite G - adaptive tablet UI, shape colours, background, real-time mixing & reference window (93 checks):** landscape 1024×768 rail with all 12 labelled tools, stage offset, touch target sizes, rail interactions (Eraser/Brush/Shape), 3-column Tools sheet; rotation to 768×1024 portrait removes the rail, keeps roomy controls and shows the 12-tool 3-column Tools sheet; rotating back restores the rail; compact 1024×600 shows fewer tools + More opening the full sheet; phone stays compact with 2-column Tools; Shape popover source rows (Brush/second/custom), actual rectangle/line pixels for fill/outline, Brush-linked fill following later brush colour changes, Fill-only/Stroke-only/Line layouts; New Artwork background cards + custom colour, empty Layer 1, composite colours for transparent/white/paper/custom backgrounds, Layer sheet background panel, undo/redo of background edits, hiding a layer and erasing revealing the background, project background serialization/restore and legacy transparent fallback, real PNG export alpha 0 for transparent and custom background colour for opaque; real-time mixing live colour streaming/changes, bottom colour square and rail dot indicators, canvas blending mid-drag, indicators cleared on pointer-up, smooth blue→yellow smear; reference window import, stage clamping, header drag, corner resize with minimum size, eyedropper picking exact blue/green pixels, recent colours and toast, plain click no-op, Alt+click red pick, sheet layering, project exclusion, replace, close and Menu-sheet reopen.
- **Suite H - 2.5.0 Blur tool, lasso selection, symmetry modes & Filter Studio (64 checks):** 12-tool tablet rail and 3-column Tools sheet, Select shape switch, K/L/M shortcuts, Blur sliders/size disc/ring, Mirror Y, 4-way and 8-copy radial symmetry on brush strokes and Shape lines, symmetry card switch; real Blur softening across a paint edge without touching outside pixels, undo/redo exactness, timelapse capture, lasso-clipped blur and Mirror X blur; lasso mask/bounding-box accuracy, masked Copy, Delete, Cut, masked drag-move and undo, clipped painting, paste transparency outside the outline, second-finger cancel restoring the previous lasso; Filter Studio tile list and Blur preview, non-destructive Cancel/X close, Invert preview/apply/undo/redo, Hue & Saturation, Brightness & Contrast, Posterize, Grayscale, Sepia, Sharpen, Reset, lasso-clipped filters, locked-layer disabling, phone 12-tool Tools sheet and 390x844 Filter Studio fit.
- **Suite I - layer folders, drag reorder & expanded shortcuts (69 checks):** Add folder toolbar and folder model, add layer inside selected folder, nested folders, collapse/expand rows, folder visibility and opacity group compositing, undo/redo, folder duplicate/delete with locked-descendant protection, Ctrl+G/Ctrl+Shift+G grouping, project folder serialization/round-trip and legacy flat loading, animation frame folder deep-copy parent remapping, mouse grip drag and touch long-press drag with ghost/drop indicators, inside-folder drop, invalid descendant drop blocking, dragging out of folders, undo/redo of reorders, phone layer-sheet fit, quick-tap selection without drag, and all new layer/folder/view/color/project shortcuts plus the updated shortcut sheet.
- **Suite QA — broad regression QA (53 checks):** brush/undo/redo, E shortcut after slider focus, eraser pixels and background reveal, smudge, bucket fill, gradient, text placement, composite eyedropper, rectangular selection copy/delete/undo/deselect, Mirror X, Hand pan, wheel zoom, fit shortcut; animation add frame, per-frame pixel isolation, play/pause, layer tracks add track, F6 keyframe/undo, switch back to Frames, timelapse capture/undo/redo and filmstrip dialog, JPEG export; gallery save/reload persistence with custom background and separate layer pixels, reopened project serialization; demo artwork load; touchscreen two-finger undo, three-finger redo, two-finger pan, pinch zoom and long-press Quick Eyedropper.
- **PWA suite (34 checks, run against production builds served under a GitHub-Pages-style `/the-free-2d-app/` subpath):** relative manifest/link resolution, theme + mobile/Apple meta tags, manifest fields and all four icons, service-worker scope and activation, versioned precache contents, `version.json`, Chrome CDP manifest parse and zero installability errors, gallery version badge, Versions & updates modal content (installed version/build, 7 changelog releases, current badge, install guidance), Check for updates → up to date, offline reload from cache, offline modal/check, reconnect → up to date, switching the server to a newer build → update available, Update now → reload with only the new cache remaining and the new build reported.
- **Performance harness (local dev benchmark, 1280x800 synthetic strokes):** Blur 120 px radial-12 pointer-move p95 fell from 46.2 ms to 2.1 ms (~20x) and 240 px Blur p95 from 13.9 ms to 0.8 ms; Pigment Mixer 200 px average pointer-move work fell from 13.9 ms to 2.6 ms (~5.4x), radial-6 mixing from 33.9 ms to 3.5 ms average (5.4 ms p95, 48 long frames to 0), and Wet Oil 100 px from 7.0 ms to 1.9 ms. All 12 blur and mixing benchmark scenarios finish with zero frames over 24 ms.
- **Legacy suites A–E (2.2.0):** historical regression notes for engine behaviours unchanged by the 2.3/2.4 UI shells; their old three-column/drawer selectors are superseded by Suites F, G and QA for current checks.
- `tsc --noEmit` and `npm run build` pass; production smoke tests and two-build PWA flow pass; live checks run against the deployed GitHub Pages URL.
- Current 2.6.0 total: **475 automated checks** (Suite F 162 + Suite G 93 + Suite QA 53 + Suite H 64 + Suite I 69 + PWA 34), plus typecheck, build, production smoke and live verification.

## Known limitations

- Local gallery data lives in this browser's IndexedDB; clearing site data removes it. Use **Download .f2d** for backups. There is no cloud sync or account system.
- The studio is adaptive from desktop down to phones: landscape tablets and desktops get a persistent capacity-aware tool rail, portrait tablets get enlarged controls and a 3-column Tools sheet, and phones stay compact. Layouts are covered by automated tests at 360×800, 390×844, 800×360, 768×1024, 1024×600, 1024×768, 1280×800 and 1440×900. Canvas performance on very large artworks still depends on the device's browser and CPU. Touch gestures are implemented with Pointer Events, so they need a modern browser (Chrome/Edge/Firefox/Safari); system-level edge swipes and iOS Safari multitasking gestures are outside the app's control.
- Touch tuning: two-/three-finger taps accept up to 14 px of finger movement within a 520 ms window after the second finger lands; a second finger arriving more than 150 ms into a drawing gesture cancels the stroke without triggering undo. Quick Eyedropper long-press applies to the Brush tool with touch input and can be adjusted from 0.1 s to 2.0 s. Stylus barrel buttons, squeeze gestures and hover previews are not mapped by the app (right-click Quick Eyedropper, pressure and the `Ctrl+Alt` brush-size drag continue to work).
- The Smudge tool carries sampled colour rather than displacing pixels. Paint-mixing brushes use a CPU per-pixel reservoir rather than GPU compute and do not simulate bristle-level 3D relief; Pigment mixing is an OKLCh subtractive approximation rather than a measured pigment database or spectral Kubelka?Munk model.
- Filters are destructive pixel adjustments applied to the active layer after an optional live preview; there are no non-destructive adjustment layers or smart filters. Selection is rectangular or single-outline freehand lasso (no magic wand, polygonal straight-edge lasso or add/subtract mask modes). Symmetry supports Mirror X, Mirror Y, 4-way and radial 2-12 copies; there is no perspective ruler or frame divider. Layer folders are supported in Illustration and frame-strip layer stacks; Layer tracks disables Add folder and flattens folders when converting from a frame strip. Filter Studio and its blur run on the CPU, so very large canvases with high radii can take longer.
- Not included: materials library, audio tracks, vector/3D/adjustment layer types, AI features, or a mobile app.
- GIF export is limited to 256 colours per frame (no dithering). Timelapse capture size is capped at 1280 px on the long edge.
- Recovery restores the newest valid capture as a flattened layer (plus the timelapse history); per-layer structure is retained when the main project data is readable.
- Layer tracks limits: 600 frame columns, 64 layer rows and 1000 keyframes per row. Layer settings (visibility, opacity, blend, clipping, lock, alpha lock) are shared by the whole row, while each keyframe's drawing is independent. Frame strip → layer tracks conversion matches layers across frames by name and uses the first-seen settings for each row; missing layers become blank keyframes. Drawing on a held cell edits the keyframe that owns it — press F6 or double-click first to give that frame its own drawing. Layer-track documents saved by this version store their animation only in `layerTimeline`, so an older build that does not know that field cannot open the animation part.
- PWA notes: the service worker and install/update flow only activate in production builds (the dev server never registers a worker). The **Install app** button appears only when the browser fires `beforeinstallprompt` (Chrome/Edge); otherwise use the browser menu's **Add to Home screen** / **Install app**, or Safari's Share → Add to Home Screen on iOS. Offline support caches static app files — artworks, journals and settings live in this browser's IndexedDB and are not uploaded. A service worker needs HTTPS (GitHub Pages provides it) or `localhost`; browser private/incognito windows may not keep installed apps or caches. Completely clearing site data removes local artworks, so keep `.f2d` backups.

## Credits

Built with React, Vite, TypeScript, Zustand, gifenc, mp4-muxer, Lucide, and the variable Manrope and Space Grotesk typefaces via Fontsource.

Contributor architecture notes live in [docs/architecture.md](docs/architecture.md); they are not part of the app's UI or About screen.
