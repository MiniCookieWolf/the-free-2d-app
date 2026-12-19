/**
 * App version + changelog.
 *
 * The version shown in the UI comes from package.json (injected at build time
 * as __APP_VERSION__). Keep the first CHANGELOG entry in sync with it so the
 * "Current" badge and the changelog always match the installed build.
 */
export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  changes: string[];
}

export const APP_NAME = 'The Free 2D App';
export const APP_VERSION = __APP_VERSION__;
export const APP_BUILD = __APP_BUILD__;
export const APP_BUILD_DATE = __APP_BUILD_DATE__;

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '2.6.0',
    date: '2026-12-19',
    title: 'Silky real-time Blur & mixing, layer folders, drag reorder & full shortcuts',
    changes: [
      'Blur tool rewritten for smooth real-time strokes: each stroke pre-blurs the active layer once using native Canvas 2D Gaussian filtering with replicated edges, and every dab simply composites a feathered crop of that pre-blurred source. Empty regions are skipped through a tiny alpha proxy, and nothing is read back per dab. In the benchmark, 120 px radial-12 Blur dropped from 46 ms p95 per pointer move to 2.1 ms p95 (about 20x faster), 240 px Blur from 13.9 ms to 0.8 ms p95, and long frames went from 33 to 0.',
      'Mixing brushes are dramatically faster: CPU-backed working canvases, coarse colour pick-up sampling for large brushes, a radial falloff LUT, a sparse local paint-field grid evaluated per cell, a per-dab direct-mapped colour cache for opaque pigment/perceptual mixing, fast paths for regular, transparent and opaque pixels, typed OKLab/OKLCh colour caches, LUT-based sRGB output and adaptive dab spacing on 4-way/radial strokes. Pigment Mixer at 200 px fell from 13.9 ms to 2.6 ms average per pointer move; radial-6 mixing fell from 33.9 ms to 3.5 ms average (5.4 ms p95) with zero long frames while keeping the same visual mixing behaviour.',
      'Layer folders like a full painting app: the Layer sheet adds a folder button and supports nested folders, expand/collapse chevrons, indentation, folder preview glyph, and folder-level visibility, opacity, blend mode and clipping-mask compositing of all children. New layers are created inside the selected folder (or above the active layer in its parent), folders can be grouped with Ctrl+G and ungrouped with Ctrl+Shift+G, duplicated with their full subtree, deleted safely (locked descendants block deletion), and undo/redo/timelapse capture every folder operation.',
      'Folder-aware rendering and persistence: a recursive group compositor renders folders in isolation with their own opacity and blend mode and keeps the existing flat fast path when no folders exist. `.f2d` projects store optional folder metadata (id, kind, parent id, collapsed state) while legacy flat projects and older files load unchanged; animation frame copies remap folder parent ids; Layer tracks remains flat and disables Add folder.',
      'Drag-to-reorder layers just like a touch painting app: press and hold any layer row on touch (380 ms hold; 280 ms mouse) or drag the grip handle to pick a layer or folder up with a floating ghost card. Drop indicators appear above/below rows, and hovering the middle of a folder row highlights it to drop inside; folders cannot be dropped into their own descendants, the list auto-scrolls near its edges, the release commits one undoable/timelapse-aware Reorder layer step, and touch scrolling is preserved until the hold activates. Layer track rows support the same drag reorder.',
      'Expanded shortcut coverage with an updated Gestures & keyboard shortcuts sheet: Ctrl+Shift+N new layer, Ctrl+J duplicate, Ctrl+E merge down, Ctrl+G / Ctrl+Shift+G group and ungroup folders, Ctrl+] / Ctrl+[ move layer up/down, Ctrl+Shift+] / Ctrl+Shift+[ bring to front/send to back, Alt+] / Alt+[ and PageUp/PageDown select layers, + / - zoom, Ctrl+0 / Ctrl+1 fit/100%, Ctrl+Shift+S download project, Ctrl+N new artwork, D reset colors, plus Esc now closes open dialogs and floating sheets before other shortcuts act.',
      'QA adds Suite I (69 checks) covering folder creation/nesting/collapse/visibility/opacity/duplicate/delete/lock protection, folder project round-trips and animation frame copies, mouse grip and touch long-press drag reorder with drop zones and invalid-target blocking, undo/redo, and every new shortcut; all earlier suites continue to pass. Benchmarks run in the local test harness with zero long frames across all blur and mixing scenarios.',
    ],
  },
  {
    version: '2.5.0',
    date: '2026-12-19',
    title: 'Blur brush, freehand lasso, full symmetry modes & live Filter Studio',
    changes: [
      'New Blur tool in the drawing group (K): a feathered local blur brush with Thickness and Strength sliders, on-canvas size ring and Ctrl+Alt drag resizing. Each dab softens colours with a real box-blur crop under the footprint instead of smearing paint, respects rectangular and freehand selections, alpha lock and every symmetry mode, and records one undoable, timelapse-aware Blur stroke.',
      'Freehand lasso selection: switch Select between Rectangle and Lasso from the Selection popover, the Tools sheet or the L shortcut (M returns to rectangle). The marching-ants outline follows your drawn shape; brush, eraser, smudge, blur, shapes, gradients, bucket fill and filters are clipped to the actual outline, including bbox-only pixels. Copy, cut, clear and drag-move operate on precise masked pixels, pasting keeps transparency outside the outline, and a second finger cancels a new lasso drag and restores the previous selection.',
      'Full symmetry modes: the Ruler & symmetry popover now offers Off, Mirror X, Mirror Y, 4-way mirror and Radial symmetry with 2 to 12 copies. Dashed mirror lines or radial spokes are drawn inside the canvas, and stamps, wet-mixing brushes, smudge, blur, eraser and Shape strokes all follow the active mode. Existing on/off symmetry controls stay compatible and turn Mirror X on when enabling.',
      'Live Filter Studio: open it with the new FX button in the Layer sheet to preview eight adjustments on the active layer - Blur radius, Sharpen, Brightness & Contrast, Hue/Saturation/Lightness, Posterize levels, Invert, Grayscale and Sepia. The canvas updates live without touching pixels, Cancel or closing discards the preview, and Apply commits one undoable, timelapse-aware Filter history step. Filters respect lasso and rectangular selections and alpha lock, and locked layers show a clear lock note with Apply disabled.',
      'Layout polish: the tablet/desktop tool rail now fits all 12 labelled tools at 1024x768 with compact 41 px tiles and still collapses extras behind More on shorter screens; the Tools sheet shows 12 tools in its 3-column tablet grid and 2-column phone grid, and the shortcuts sheet documents K, M and L.',
      'QA coverage adds Suite H (64 checks) for the Blur brush, lasso selection masks and clipboard paths, Mirror Y/4-way/radial symmetry on brushes and shapes, and all Filter Studio preview/cancel/apply/undo flows, alongside updated regression counts.',
    ],
  },
  {
    version: '2.4.0',
    date: '2026-12-19',
    title: 'Tablet tool rail, true real-time blending, shape colors, canvas background & reference window',
    changes: [
      'Adaptive tablet layout: landscape tablets and desktop windows (width 960 px+, height 560 px+, aspect ratio 1.2+) now show a persistent labelled tool rail with a brush-settings button, active-tool highlight and live brush-color dot. The rail automatically shows as many tools as the available height allows and moves extra tools behind a More button that opens the full Tools sheet.',
      'Tablet optimisations: larger 42 px top controls, 40–46 px bottom-bar controls and a 58 px bottom bar; wider sheets; a three-column Tools sheet on tablets (including portrait) so more tools are visible without scrolling. Phones keep the compact sheet-based layout, and short landscape screens still use compressed chrome.',
      'Real-time paint mixing: wet and blender brushes now blend a softly blurred local paint field across the brush footprint while dragging, so adjacent colors melt together in real time; the live carried color is streamed to the bottom color square (pulsing live ring) and the rail brush button while a mixing stroke is active.',
      'Shape fill and outline colors: both can follow the current brush color, the secondary color, or a custom color picked in the Shape popover. Line shapes get their own Line color selector, Fill-only and Stroke-only modes show only the relevant color, and Brush-sourced colors update immediately when the brush color changes.',
      'Canvas background is now a document setting behind every layer, not a filled Paper layer: choose White, Transparent, Warm paper or any custom color from New Artwork or the Layer sheet. Erasing, hiding or deleting layers never removes the background; background changes are undoable and timelapse-aware, exported correctly in PNG (transparent mode keeps alpha, opaque modes include the background), video and GIF, saved in .f2d projects, and legacy projects open unchanged with a transparent background behind their existing Paper layers.',
      'New floating reference window: import any image from Materials & import or Menu, drag it by its header, resize it from the corner handle, replace or close it, and pick colors from its pixels with the reference eyedropper or Alt+click. It stays above the canvas, sits beneath sheets, is clamped inside the stage, and is never embedded in exported artwork or project files.',
      'QA coverage extends to adaptive tablet/portrait/compact layouts, shape color sources, separated backgrounds with undo/redo, project round-trips and real PNG alpha/color checks, real-time mixing feedback, and reference window import/drag/resize/color-pick flows.',
    ],
  },
  {
    version: '2.3.0',
    date: '2026-12-19',
    title: 'Canvas-first studio UI & wet paint-mixing brushes',
    changes: [
      'New canvas-first paint studio: a full-bleed stage between dark circular top controls (Undo, Redo plus View, Selection, Stabilizer, Shape, Ruler and symmetry, and Materials and import popovers), two contextual bottom sliders and a compact bottom tool bar (swap colours, active tool, size disc, colour square, tool picker, layers count and menu).',
      'Floating dark sheets for Tools, Brush, Color, Layer, Export and the app menu replace fixed side panels on phones, tablets and desktop while keeping the canvas, sliders and top bar visible. Phone fit-view brings the artwork closer to the stage edges.',
      'New Color sheet: an interactive hue ring with an inner saturation and brightness diamond, recent and palette swatches, RGB and HSB tabs, a hex field and an alpha slider.',
      'New Brush sheet: 15 presets with group tabs, search, live stroke previews, paint-mixing controls and a collapsible Brush lab for flow, hardness, spacing, texture, jitter, stabilizer, pressure and blend mode.',
      'Wet paint-mixing brush engine: a paint reservoir picks up canvas colour, blends it in Regular, Perceptual (OKLab) or Pigment (subtractive OKLCh) mode and deposits the mixture with wet or plain over blending. Controls include Wetness, Paint load, Mix strength, Paint carry, Bristle blend, Hue vividness, Auto load, Auto clean, Sample merged and Mix with canvas, plus a live blue-yellow pigment blend sample.',
      'Five new paint-mixing presets: Pigment Mixer, Wet Oil Blend, Watercolor Blend, Clean Blender and Perceptual Glaze. Mixing strokes are undoable, redoable, timelapse-aware, respect symmetry and selections, and can be cancelled by a second finger or Quick Eyedropper just like ordinary strokes.',
      'New Layer sheet with active-layer preview, light layer cards, blend mode and opacity footer, rename, reorder, duplicate, merge, delete, visibility, lock, alpha lock and clipping actions. View popover adds zoom controls, workspace switching and title rename; Menu and Export sheets keep gallery, timelapse, touch settings, shortcuts, updates, about and every export reachable.',
      'Animate mode gets a dark timeline dock with wrapped phone controls and compact chrome for short landscape screens; automated coverage adds a dedicated paint-studio and colour-mixing suite (162 checks).',
    ],
  },
  {
    version: '2.2.0',
    date: '2026-12-18',
    title: 'Mobile layout & touchscreen gestures',
    changes: [
      'Responsive studio for phones and tablets: side panels become overlay drawers with labelled Tools and Color & Layers buttons, the top bar compacts on small screens, the canvas fills the available space, and the timeline becomes a compact, horizontally scrollable dock with a minimise/expand button (auto-minimised on landscape phones).',
      'New Gestures & touch dialog (Studio menu, or Touch settings in the shortcuts sheet) with saved toggles for Undo by two-finger tap, Redo by three-finger tap, View rotation, Quick Eyedropper by long press and Palm rejection, plus an Activation time slider from 0.1 to 2.0 seconds.',
      'Touchscreen canvas navigation: drag two fingers to move the canvas, pinch to zoom in and out, and drag in a circle to rotate the view (rotation can be turned off). Touching the canvas with a second finger while drawing cancels the current stroke without adding history.',
      'Long-press Quick Eyedropper with the Brush tool picks the colour under your finger, discards the temporary brush mark, confirms the sampled colour and can be cancelled with a second finger.',
      'Stylus support: a pen always takes over from fingers, and palm rejection ignores finger touches while the pen is drawing.',
      'Mobile gallery & dialog polish: two-column phone artwork grid, viewport-centred artwork options menu, version/updates badge in the compact header, fitted New Artwork and settings dialogs, and a one-column Gestures & touch layout on phones.',
      'Shortcuts sheet and About document the touch gestures; automated coverage now includes a dedicated touch-gesture and responsive-layout suite across 360×800, 800×360, 768×1024 and 1280×800 screens.',
    ],
  },
  {
    version: '2.1.0',
    date: '2026-12-18',
    title: 'Layer tracks timeline, installable app & updates',
    changes: [
      'New Layer tracks animation timeline: separated layer rows with held frames and independent keyframes, each keyframe owning its own illustration drawing.',
      'Switch any animation between Frame strip and Layer tracks inside Animate mode — conversions are undoable and keep every frame composite.',
      'Installable web app (PWA) with offline support: install The Free 2D App from Chrome or Edge on an Android tablet, phone or desktop and launch it full-screen.',
      'Published on GitHub Pages with a version badge, version history and changelog, a Check for updates button and one-tap updates when a new build is available.',
      'Install button appears when the browser offers installation, with manual Add to Home screen guidance for Android.',
      'Fixed the transparency checkerboard to stay light while erasing; docs and screenshots updated for both timeline styles.',
    ],
  },
  {
    version: '2.0.0',
    date: '2026-12-18',
    title: 'Gallery-first light studio',
    changes: [
      'My Gallery opens first, with local IndexedDB storage, autosave, demo artwork, rename, delete, .f2d download and open-file support.',
      'Clean, flat light theme with simplified tool, colour and layer panels plus a concise gesture and shortcut sheet.',
      'Always-on, change-driven timelapse that follows undo and redo, exports MP4/GIF at the end and doubles as an independent recovery journal for damaged artwork.',
      'Separate Illustration and Animation workspaces with their own layers and undo histories.',
      'Ten brushes plus eraser, smudge, bucket fill, gradients, shapes, text, eyedropper, rectangular selection, onion skins, rotation gestures, right-click Quick Eyedropper and Ctrl+Alt brush resize.',
      'Portable .f2d v2 project files with an optional layer-timeline block, plus PNG, JPEG, MP4/WebM and GIF exports.',
    ],
  },
];
