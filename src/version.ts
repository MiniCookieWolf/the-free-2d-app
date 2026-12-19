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
