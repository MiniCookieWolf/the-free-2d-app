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
