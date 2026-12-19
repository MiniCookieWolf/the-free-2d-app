import {
  Check,
  Contrast,
  Copy,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Move,
  RotateCcw,
  RotateCw,
  Scaling,
  Scissors,
  Square,
  SquareDashed,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { engine } from '../bridge';
import { useStudio } from '../store';

/**
 * Floating bottom-right selection shortcut strip (shown whenever a selection
 * is active). While a transform session is open it switches to the transform
 * bar with handle modes, quick transforms, Cancel and Done.
 */
export function SelectionBar() {
  const doc = useStudio((s) => s.doc);
  const playback = useStudio((s) => s.playback.playing);
  const transformMode = useStudio((s) => s.transformMode);
  const setTransformMode = useStudio((s) => s.setTransformMode);
  const pushToast = useStudio((s) => s.pushToast);

  if (!doc?.selectionActive || playback) return null;

  if (doc.transformActive) {
    return (
      <div
        className="pst-select-bar pst-transform-bar"
        data-selection-bar="transform"
        role="toolbar"
        aria-label="Transform shortcuts"
      >
        <div className="pst-select-bar-group" role="group" aria-label="Transform handle mode">
          <button
            type="button"
            className={transformMode === 'free' ? 'is-active' : ''}
            aria-pressed={transformMode === 'free'}
            aria-label="Free transform handles"
            title="Free Transform: drag inside to move, corners/edges to scale, top handle to rotate (Shift snaps)"
            onClick={() => setTransformMode('free')}
          >
            <Move size={16} />
          </button>
          <button
            type="button"
            className={transformMode === 'perspective' ? 'is-active' : ''}
            aria-pressed={transformMode === 'perspective'}
            aria-label="Perspective transform handles"
            title="Perspective: drag each corner independently"
            onClick={() => setTransformMode('perspective')}
          >
            <Scaling size={16} />
          </button>
        </div>
        <span className="pst-select-bar-sep" aria-hidden="true" />
        <button
          type="button"
          aria-label="Rotate selection 15 degrees counter-clockwise"
          title="Rotate -15°"
          onClick={() => engine.rotateSelection(-15)}
        >
          <RotateCcw size={16} />
        </button>
        <button
          type="button"
          aria-label="Rotate selection 15 degrees clockwise"
          title="Rotate +15°"
          onClick={() => engine.rotateSelection(15)}
        >
          <RotateCw size={16} />
        </button>
        <button
          type="button"
          aria-label="Scale selection to 90 percent"
          title="Scale 90%"
          onClick={() => engine.scaleSelection(0.9)}
        >
          <ZoomOut size={16} />
        </button>
        <button
          type="button"
          aria-label="Scale selection to 110 percent"
          title="Scale 110%"
          onClick={() => engine.scaleSelection(1.1)}
        >
          <ZoomIn size={16} />
        </button>
        <button
          type="button"
          aria-label="Flip selection horizontally"
          title="Flip horizontal"
          onClick={() => engine.flipSelection('horizontal')}
        >
          <FlipHorizontal2 size={16} />
        </button>
        <button
          type="button"
          aria-label="Flip selection vertically"
          title="Flip vertical"
          onClick={() => engine.flipSelection('vertical')}
        >
          <FlipVertical2 size={16} />
        </button>
        <span className="pst-select-bar-sep" aria-hidden="true" />
        <button
          type="button"
          className="pst-transform-cancel"
          aria-label="Cancel transform"
          title="Cancel transform and restore pixels (Esc)"
          onClick={() => engine.cancelTransformSession()}
        >
          <X size={16} />
        </button>
        <button
          type="button"
          className="pst-transform-done"
          aria-label="Done transforming"
          title="Done - apply transform (Enter)"
          onClick={() => engine.finishTransformSession(true)}
        >
          <Check size={17} />
        </button>
      </div>
    );
  }

  return (
    <div
      className="pst-select-bar pst-select-quickbar"
      data-selection-bar="select"
      role="toolbar"
      aria-label="Selection shortcuts"
    >
      <div className="pst-select-bar-group" role="group" aria-label="Selection edit shortcuts">
        <button
          type="button"
          aria-label="Fill selection"
          title="Fill selection with the current color"
          onClick={() => engine.fillSelection()}
        >
          <Square size={15} fill="currentColor" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          aria-label="Clear selected pixels"
          title="Clear selected pixels"
          onClick={() => engine.clearSelectionPixels('Clear selection')}
        >
          <Eraser size={16} />
        </button>
        <button
          type="button"
          aria-label="Copy selection"
          title="Copy selection (Ctrl+C)"
          onClick={() => {
            if (engine.copySelection()) pushToast('Selection copied. Paste with Ctrl+V.', 'success');
          }}
        >
          <Copy size={16} />
        </button>
      </div>
      <span className="pst-select-bar-sep" aria-hidden="true" />
      <button
        type="button"
        aria-label="Cut selection"
        title="Cut selection (Ctrl+X)"
        onClick={() => engine.cutSelection()}
      >
        <Scissors size={16} />
      </button>
      <button
        type="button"
        aria-label="Transform selection"
        title="Transform selection - move, scale, rotate or perspective (Enter)"
        onClick={() => engine.beginTransformSession()}
      >
        <Move size={16} />
      </button>
      <button
        type="button"
        aria-label="Invert selection"
        title="Invert selection (Ctrl+I)"
        onClick={() => engine.invertSelection()}
      >
        <Contrast size={16} />
      </button>
      <button
        type="button"
        className="pst-select-deselect"
        aria-label="Deselect"
        title="Deselect / Clear selection (Esc / Ctrl+D)"
        onClick={() => engine.deselect()}
      >
        <span className="pst-select-deselect-glyph" aria-hidden="true">
          <SquareDashed size={18} />
          <X size={9} strokeWidth={2.6} className="pst-select-deselect-x" />
        </span>
      </button>
    </div>
  );
}
