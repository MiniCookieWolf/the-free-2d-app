import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { engine } from '../bridge';
import { useStudio } from '../store';
import { APP_VERSION } from '../version';
import { Logo } from './Logo';
import { Kbd, Modal } from './ui';

interface ShortcutRow {
  keys: string;
  label: string;
}

const CANVAS_KEYS: ShortcutRow[] = [
  { keys: 'Two Fingers', label: 'Move canvas (touch drag)' },
  { keys: 'Two Fingers', label: 'Zoom canvas (touch pinch or mouse wheel)' },
  { keys: 'Two Fingers', label: 'Rotate canvas (touch circle)' },
  { keys: 'Two Fingers', label: 'Undo (touch tap)' },
  { keys: 'Three Fingers', label: 'Redo (touch tap)' },
  { keys: 'Long Press', label: 'Quick Eyedropper (default 0.6 s): hold still; the Picked swatch appears once the time is reached' },
  { keys: 'Second Finger', label: 'Cancel the current drawing or lasso (touch)' },
  { keys: 'Space + Drag', label: 'Move canvas' },
  { keys: 'Alt + Space + Drag  or  Z + Drag', label: 'Zoom canvas (mouse: wheel)' },
  { keys: 'Shift + Space + Drag  or  R + Drag', label: 'Rotate canvas (mouse: Shift + wheel)' },
  { keys: 'Ctrl + Alt + Drag', label: 'Change brush, eraser, smudge or blur size' },
  { keys: 'Right Click', label: 'Quick Eyedropper while drawing' },
  { keys: '[  /  ]', label: 'Shrink / enlarge brush' },
  { keys: '+  /  -', label: 'Zoom in / zoom out' },
  { keys: 'Ctrl + 0  /  Ctrl + 1', label: 'Fit canvas / 100% zoom' },
  { keys: '0  /  1', label: 'Fit canvas / reset zoom to 100%' },
];

const TOOL_KEYS: ShortcutRow[] = [
  { keys: 'B', label: 'Brush (press again to swap Brush / Eraser)' },
  { keys: 'W', label: 'Liquify' },
  { keys: 'E', label: 'Eraser' },
  { keys: 'S', label: 'Smudge' },
  { keys: 'K', label: 'Blur' },
  { keys: 'G', label: 'Bucket fill' },
  { keys: 'F', label: 'Gradient' },
  { keys: 'U', label: 'Shapes' },
  { keys: 'T', label: 'Text / vector text pieces (drag handles, double-click to edit)' },
  { keys: 'I', label: 'Eyedropper' },
  { keys: 'M', label: 'Rectangular select' },
  { keys: 'L', label: 'Freehand lasso select' },
  { keys: 'H', label: 'Pan' },
  { keys: 'X', label: 'Swap primary & secondary color' },
  { keys: 'D', label: 'Reset to black primary / white secondary' },
];

const EDIT_KEYS: ShortcutRow[] = [
  { keys: 'Ctrl + C', label: 'Copy' },
  { keys: 'Ctrl + X', label: 'Cut' },
  { keys: 'Ctrl + V', label: 'Paste' },
  { keys: 'Ctrl + Z', label: 'Undo (also reverts its timelapse capture)' },
  { keys: 'Ctrl + Shift + Z  or  Ctrl + Y', label: 'Redo' },
  { keys: 'Ctrl + A', label: 'Select all' },
  { keys: 'Ctrl + D', label: 'Deselect' },
  { keys: 'Ctrl + I', label: 'Invert selection' },
  { keys: 'Ctrl + T', label: 'Transform selection (move / scale / rotate / perspective)' },
  { keys: 'Enter', label: 'Transform selection / Done transforming' },
  { keys: 'Delete / BackSpace', label: 'Clear selected pixels' },
  { keys: 'Esc', label: 'Cancel transform first, then deselect / close' },
  { keys: 'Ctrl + S', label: 'Save to My Gallery (on this device)' },
  { keys: 'Ctrl + Shift + S', label: 'Download a .f2d project file' },
  { keys: 'Ctrl + N', label: 'New artwork dialog' },
];

const LAYER_KEYS: ShortcutRow[] = [
  { keys: 'Ctrl + Shift + N', label: 'New layer (inside selected folder or above active layer)' },
  { keys: 'Ctrl + J', label: 'Duplicate active layer or folder' },
  { keys: 'Ctrl + E', label: 'Merge active layer down' },
  { keys: 'Ctrl + G', label: 'Group active layer or folder in a new folder' },
  { keys: 'Ctrl + Shift + G', label: 'Ungroup active folder' },
  { keys: 'Ctrl + ]  /  Ctrl + [', label: 'Move layer or folder up / down' },
  { keys: 'Ctrl + Shift + ]  /  Ctrl + Shift + [', label: 'Bring to front / send to back' },
  { keys: 'Alt + ]  /  Alt + [', label: 'Select layer above / below (also PageUp / PageDown)' },
  { keys: 'Long Press + Drag', label: 'Reorder layers by touch and hold (or drag the grip)' },
];

const STUDIO_KEYS: ShortcutRow[] = [
  { keys: 'Shift + /', label: 'Show this shortcut list' },
  { keys: 'P', label: 'Play / pause animation' },
  { keys: 'O', label: 'Toggle onion skin (Animate)' },
  { keys: '←  /  →', label: 'Previous / next animation frame' },
  { keys: 'Tab  /  Shift + Tab', label: 'Move focus between controls' },
  { keys: 'Enter', label: 'Confirm dialog / action / Done transform' },
  { keys: 'Esc', label: 'Close dialog / cancel transform / deselect' },
];

const LAYER_TIMELINE_KEYS: ShortcutRow[] = [
  { keys: 'F6', label: 'Insert keyframe (copies the visible drawing)' },
  { keys: 'F7', label: 'Insert blank keyframe' },
  { keys: 'Shift + F6', label: 'Clear keyframe (cell holds the previous drawing)' },
  { keys: 'F5', label: 'Insert frame column after the playhead' },
  { keys: 'Double Click', label: 'Held or empty cell - insert a keyframe there' },
];

function Keys({ keys }: { keys: string }) {
  const tokens = keys.split(' ');
  return (
    <span className="shortcut-keys">
      {tokens.map((k, i) =>
        k === '/' || k === '+' || k === 'or' || k === 'Click' || k === 'Drag' || k === 'wheel' || k === 'mouse:' ? (
          <span key={i} className="key-sep">
            {k}
          </span>
        ) : (
          <Kbd key={i}>{k}</Kbd>
        ),
      )}
    </span>
  );
}

function ShortcutList({ title, rows }: { title: string; rows: ShortcutRow[] }) {
  return (
    <div className="shortcut-card">
      <h4>{title}</h4>
      {rows.map((r) => (
        <div key={r.label} className="shortcut-row">
          <span>{r.label}</span>
          <Keys keys={r.keys} />
        </div>
      ))}
    </div>
  );
}

export function ShortcutsModal() {
  const modal = useStudio((s) => s.modal);
  const closeModal = useStudio((s) => s.closeModal);
  const openModal = useStudio((s) => s.openModal);
  if (modal?.type !== 'shortcuts') return null;
  return (
    <Modal
      title="Gestures & keyboard shortcuts"
      eyebrow="Work at the speed of thought"
      subtitle="Canvas gestures work while any tool is selected. Shortcuts are ignored while typing in a field."
      onClose={closeModal}
      size="xl"
      footer={
        <>
          <div className="foot-hint">
            <span>Tip: open this list any time with Shift + /.</span>
          </div>
          <div className="foot-actions">
            <button type="button" className="btn btn-soft" onClick={() => openModal({ type: 'touch' })}>
              Touch settings
            </button>
            <button type="button" className="btn btn-primary" onClick={closeModal}>
              Got it
            </button>
          </div>
        </>
      }
    >
      <div className="shortcuts-grid shortcuts-grid-two">
        <div className="shortcut-col">
          <ShortcutList title="Canvas gestures & view" rows={CANVAS_KEYS} />
          <ShortcutList title="Edit & selection" rows={EDIT_KEYS} />
          <ShortcutList title="Layers & folders" rows={LAYER_KEYS} />
          <ShortcutList title="Layer timeline (Animate > Layers)" rows={LAYER_TIMELINE_KEYS} />
        </div>
        <div className="shortcut-col">
          <ShortcutList title="Tools & colors" rows={TOOL_KEYS} />
          <ShortcutList title="Studio & animation" rows={STUDIO_KEYS} />
        </div>
      </div>
    </Modal>
  );
}

export function AboutModal() {
  const modal = useStudio((s) => s.modal);
  const closeModal = useStudio((s) => s.closeModal);
  const openModal = useStudio((s) => s.openModal);
  if (modal?.type !== 'about') return null;
  return (
    <Modal
      title="The Free 2D App"
      eyebrow="About this studio"
      subtitle="Draw. Animate. Replay."
      onClose={closeModal}
      size="md"
      footer={
        <>
          <div className="foot-hint">Version {APP_VERSION} · runs entirely in your browser</div>
          <div className="foot-actions">
            <button type="button" className="btn btn-soft" onClick={() => openModal({ type: 'updates' })}>
              Changelog &amp; updates
            </button>
            <button type="button" className="btn btn-primary" onClick={closeModal}>
              Back to drawing
            </button>
          </div>
        </>
      }
    >
      <div className="about">
        <div className="about-hero">
          <Logo size={54} />
          <div>
            <strong>The Free 2D App</strong>
            <span>Illustration · Frame animation · Timelapse</span>
          </div>
        </div>
        <p>
          A complete, local-first 2D studio: pressure-aware raster brushes, blend modes, clipping and alpha lock, selections with a
          quick shortcut bar and transform sessions, fills, gradients with direction guides, shapes and editable vector text that stays
          sharp until rasterized; two animation timelines — a frame strip where every frame has its own layers, and a separated
          layer-track timeline where each keyframe owns its own drawing; and a background timelapse journal you can replay, export or
          use to recover your artwork.
        </p>
        <div className="about-columns">
          <div>
            <h4>Stored on your device</h4>
            <p>
              My Gallery, autosave, timelapse journals and recovery data live in this browser’s local storage. Nothing is uploaded, and
              there are no accounts or tracking. You can also open and download portable <strong>.f2d</strong> project files, or install
              the app to your home screen for full-screen, offline use. On a touchscreen, use two fingers to pan, pinch, rotate or tap
              to undo, three fingers to tap redo, long-press with the Brush for Quick Eyedropper, and adjust these under Gestures &amp;
              touch.
            </p>
          </div>
          <div>
            <h4>How it is built</h4>
            <p>
              An original React + TypeScript interface on top of a custom Canvas 2D engine with copy-on-write layer history, WebCodecs
              H.264 video export, pure-JavaScript GIF encoding and IndexedDB persistence.
            </p>
          </div>
        </div>
        <div className="about-note">
          <strong>Timelapse & recovery</strong>
          <p>
            Timelapse recording is always on and driven by changes: nothing is captured while idle, and undo/redo keep the journal in
            sync with history. A separate journal store is written alongside each project so an artwork can be recovered even if its main
            project data is damaged.
          </p>
        </div>
        <div className="about-libs">
          <span>React</span>
          <span>TypeScript</span>
          <span>Vite</span>
          <span>Zustand</span>
          <span>Canvas 2D</span>
          <span>WebCodecs</span>
          <span>IndexedDB</span>
          <span>gifenc</span>
          <span>mp4-muxer</span>
          <span>Lucide</span>
        </div>
      </div>
    </Modal>
  );
}

export function BusyOverlay() {
  const busy = useStudio((s) => s.busy);
  if (!busy) return null;
  const cancellable = /encod|gif|preparing animation|preparing timelapse|recording/i.test(busy.label);
  const pct = Math.round(busy.progress * 100);
  return createPortal(
    <div className="busy-backdrop" role="alertdialog" aria-busy="true" aria-live="polite">
      <div className="busy-card">
        <div className="busy-spinner">
          <Loader2 size={26} />
        </div>
        <div className="busy-text">
          <strong>{busy.label || 'Working…'}</strong>
          <span>{pct > 0 ? `${pct}% complete` : 'This will only take a moment'}</span>
        </div>
        <div className="busy-bar">
          <span style={{ width: `${Math.max(4, pct)}%` }} />
        </div>
        {cancellable && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => engine.cancelBusy()}>
            Cancel export
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function Toasts() {
  const toasts = useStudio((s) => s.toasts);
  const dismiss = useStudio((s) => s.dismissToast);
  if (!toasts.length) return null;
  return createPortal(
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          <span className="toast-icon">
            {t.tone === 'success' ? <CheckCircle2 size={17} /> : t.tone === 'error' ? <AlertTriangle size={17} /> : <Info size={17} />}
          </span>
          <span className="toast-msg">{t.message}</span>
          <button type="button" className="toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
