import { useCallback, useEffect, useRef, useState } from 'react';
import { engine } from './bridge';
import { Gallery } from './components/Gallery';
import { NewArtworkModal } from './components/NewArtworkModal';
import { AboutModal, BusyOverlay, ShortcutsModal, Toasts } from './components/Overlays';
import { PaintStudio } from './components/PaintStudio';
import { TextModal } from './components/TextModal';
import { TimelapseModal } from './components/TimelapseModal';
import { TOOLS } from './components/ToolRail';
import { TouchSettingsModal } from './components/TouchSettingsModal';
import { UpdatesModal } from './components/UpdatesModal';
import type { ToolId } from './engine/StudioEngine';
import { leaveStudioToGallery, saveCurrentToGallery } from './galleryService';
import { useStudio } from './store';

const TOOL_BY_KEY: Record<string, ToolId> = TOOLS.reduce(
  (acc, t) => {
    if (t.key && t.key !== '—') acc[t.key.toLowerCase()] = t.id;
    return acc;
  },
  {} as Record<string, ToolId>,
);

/** Only real text-entry fields should swallow shortcuts; sliders/checkboxes must not. */
function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  const tag = t.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return true;
  if (tag === 'INPUT') {
    const type = ((t as HTMLInputElement).type || 'text').toLowerCase();
    return !['range', 'color', 'checkbox', 'radio', 'button', 'submit', 'file'].includes(type);
  }
  return false;
}

function adjustBrushSize(dir: 1 | -1) {
  const st = useStudio.getState();
  if (st.activeTool === 'eraser') {
    st.setEraser({ size: Math.min(300, Math.max(1, st.eraser.size + dir * Math.max(1, Math.round(st.eraser.size * 0.15)))) });
  } else if (st.activeTool === 'smudge') {
    st.setSmudge({ size: Math.min(240, Math.max(4, st.smudge.size + dir * Math.max(1, Math.round(st.smudge.size * 0.15)))) });
  } else if (st.activeTool === 'blur') {
    st.setBlur({ size: Math.min(240, Math.max(4, st.blur.size + dir * Math.max(1, Math.round(st.blur.size * 0.15)))) });
  } else if (st.activeTool === 'liquify') {
    st.setLiquify({ size: Math.min(240, Math.max(8, st.liquify.size + dir * Math.max(1, Math.round(st.liquify.size * 0.15)))) });
  } else {
    st.setBrush({ size: Math.min(320, Math.max(1, st.brush.size + dir * Math.max(1, Math.round(st.brush.size * 0.15)))) });
  }
}

export default function App() {
  const doc = useStudio((s) => s.doc);
  const ready = useStudio((s) => s.ready);
  const screen = useStudio((s) => s.screen);
  const mode = useStudio((s) => s.mode);
  const activeTool = useStudio((s) => s.activeTool);
  const brush = useStudio((s) => s.brush);
  const eraser = useStudio((s) => s.eraser);
  const smudge = useStudio((s) => s.smudge);
  const blur = useStudio((s) => s.blur);
  const liquify = useStudio((s) => s.liquify);
  const selectMode = useStudio((s) => s.selectMode);
  const transformMode = useStudio((s) => s.transformMode);
  const touchSettings = useStudio((s) => s.touchSettings);
  const bucket = useStudio((s) => s.bucket);
  const gradient = useStudio((s) => s.gradient);
  const shape = useStudio((s) => s.shape);
  const eyedropper = useStudio((s) => s.eyedropper);
  const primary = useStudio((s) => s.primary);
  const secondary = useStudio((s) => s.secondary);
  const symmetryMode = useStudio((s) => s.symmetryMode);
  const symmetryCount = useStudio((s) => s.symmetryCount);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);

  /* Push UI settings into the engine */
  useEffect(() => engine.setActiveTool(activeTool), [activeTool]);
  useEffect(() => engine.setBrush(brush), [brush]);
  useEffect(() => engine.setEraser(eraser), [eraser]);
  useEffect(() => engine.setSmudge(smudge), [smudge]);
  useEffect(() => engine.setBlur(blur), [blur]);
  useEffect(() => engine.setLiquify(liquify), [liquify]);
  useEffect(() => engine.setSelectMode(selectMode), [selectMode]);
  useEffect(() => engine.setTransformMode(transformMode), [transformMode]);
  useEffect(() => engine.setTouchSettings(touchSettings), [touchSettings]);
  useEffect(() => engine.setBucket(bucket), [bucket]);
  useEffect(() => engine.setGradient(gradient), [gradient]);
  useEffect(() => engine.setShape(shape), [shape]);
  useEffect(() => engine.setEyedropper(eyedropper), [eyedropper]);
  useEffect(() => engine.setColors(primary, secondary), [primary, secondary]);
  useEffect(() => {
    engine.setSymmetryMode(symmetryMode);
    engine.setSymmetryCount(symmetryCount);
  }, [symmetryMode, symmetryCount]);

  /* Mode switches change the stage height; refit once layout has settled */
  useEffect(() => {
    engine.setMode(mode);
    const t = window.setTimeout(() => {
      if (useStudio.getState().ready && useStudio.getState().screen === 'studio') engine.fitView();
    }, 90);
    return () => window.clearTimeout(t);
  }, [mode]);

  /* Landscape phones / very short viewports start with the timeline minimised. */
  useEffect(() => {
    if (window.matchMedia('(max-height: 520px) and (max-width: 1100px)').matches) {
      useStudio.setState({ timelineCollapsed: true });
    }
  }, []);

  /* Canvas gestures and shortcuts */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const typing = isTypingTarget(e.target);
      const state = useStudio.getState();
      // Esc closes any open dialog first, even while a field inside it has focus.
      if (e.key === 'Escape' && state.modal) {
        e.preventDefault();
        state.closeModal();
        return;
      }
      const inStudio = state.screen === 'studio' && !state.modal;

      if (e.code === 'Space' && !typing && inStudio) {
        e.preventDefault();
        engine.setSpaceDown(true);
        return;
      }
      if (typing || !inStudio) return;

      const mod = e.ctrlKey || e.metaKey;
      const lower = e.key.toLowerCase();

      if (mod) {
        if (e.altKey) return; // Ctrl+Alt+drag resizes the brush
        switch (lower) {
          case 'z':
            e.preventDefault();
            if (e.shiftKey) engine.redo();
            else engine.undo();
            return;
          case 'y':
            e.preventDefault();
            engine.redo();
            return;
          case 's':
            e.preventDefault();
            if (e.shiftKey) void engine.saveProjectAndDownload();
            else void saveCurrentToGallery();
            return;
          case 'c':
            e.preventDefault();
            engine.copySelection();
            return;
          case 't':
            e.preventDefault();
            if (state.doc?.selectionActive) engine.beginTransformSession();
            return;
          case 'i':
            e.preventDefault();
            if (state.doc?.selectionActive) engine.invertSelection();
            return;
          case 'x':
            e.preventDefault();
            engine.cutSelection();
            return;
          case 'v':
            if (engine.hasClipboard()) {
              e.preventDefault();
              engine.pasteClipboard();
            }
            return;
          case 'a':
            e.preventDefault();
            engine.selectAll();
            return;
          case 'd':
            e.preventDefault();
            engine.deselect();
            return;
          case 'n':
            e.preventDefault();
            if (e.shiftKey) engine.addLayer();
            else useStudio.setState({ modal: { type: 'new' } });
            return;
          case 'j':
            e.preventDefault();
            engine.duplicateLayer();
            return;
          case 'e':
            e.preventDefault();
            engine.mergeDown();
            return;
          case 'g':
            e.preventDefault();
            if (e.shiftKey) engine.ungroupFolder();
            else engine.groupActiveInFolder();
            return;
          case ']':
          case '[': {
            e.preventDefault();
            const activeId = state.doc?.activeLayerId;
            if (!activeId) return;
            const dir: 1 | -1 = lower === ']' ? 1 : -1;
            if (e.shiftKey) engine.moveLayerRelative(activeId, null, dir > 0 ? 'top' : 'bottom');
            else engine.moveLayer(activeId, dir);
            return;
          }
          case '0':
            e.preventDefault();
            engine.fitView();
            return;
          case '1':
            e.preventDefault();
            engine.resetZoom();
            return;
          case '=':
          case '+':
            e.preventDefault();
            engine.zoomBy(1.25);
            return;
          case '-':
            e.preventDefault();
            engine.zoomBy(0.8);
            return;
          default:
            return;
        }
      }
      // Alt+] / Alt+[ (or PageUp / PageDown) select the layer above / below.
      if (e.altKey) {
        if (lower === ']' || e.key === 'PageUp') {
          e.preventDefault();
          engine.selectAdjacentLayer(-1);
        } else if (lower === '[' || e.key === 'PageDown') {
          e.preventDefault();
          engine.selectAdjacentLayer(1);
        }
        return;
      }

      // Layer-track timeline keys (Animate mode with the separated layer timeline)
      if (state.mode === 'animate' && state.doc?.timelineStyle === 'layers') {
        if (lower === 'f5') {
          e.preventDefault();
          engine.insertFrameColumn();
          return;
        }
        if (lower === 'f6') {
          e.preventDefault();
          if (e.shiftKey) engine.clearKeyframe();
          else engine.insertKeyframe(false);
          return;
        }
        if (lower === 'f7') {
          e.preventDefault();
          engine.insertKeyframe(true);
          return;
        }
      }

      // Hold-to-act canvas gestures
      if (lower === 'z') {
        e.preventDefault();
        engine.setHeldKey('zoom', true);
        return;
      }
      if (lower === 'r') {
        e.preventDefault();
        engine.setHeldKey('rotate', true);
        return;
      }

      // L switches the Select tool to freehand lasso; M always returns to rectangle.
      if (lower === 'l') {
        e.preventDefault();
        state.setSelectMode('lasso');
        state.setActiveTool('select');
        return;
      }

      const tool = TOOL_BY_KEY[lower];
      if (tool) {
        e.preventDefault();
        if (lower === 'b') {
          // One-key Brush button: selects Brush from any other tool, then
          // pressing the same key again swaps Brush <-> Eraser.
          if (state.activeTool === 'brush') state.setActiveTool('eraser');
          else state.setActiveTool('brush');
        } else {
          if (tool === 'select') state.setSelectMode('rect');
          state.setActiveTool(tool);
        }
        return;
      }

      switch (lower) {
        case 'x':
          e.preventDefault();
          state.swapColors();
          break;
        case 'd':
          e.preventDefault();
          // Reset to a clean black primary / white secondary pair (D).
          state.setPrimary({ r: 20, g: 24, b: 38, a: 1 });
          state.setSecondary({ r: 255, g: 255, b: 255, a: 1 });
          break;
        case '[':
        case ']':
          adjustBrushSize(lower === ']' ? 1 : -1);
          break;
        case '=':
        case '+':
          e.preventDefault();
          engine.zoomBy(1.25);
          break;
        case '-':
          e.preventDefault();
          engine.zoomBy(0.8);
          break;
        case '0':
          e.preventDefault();
          engine.fitView();
          break;
        case '1':
          e.preventDefault();
          engine.resetZoom();
          break;
        case 'pageup':
          e.preventDefault();
          engine.selectAdjacentLayer(-1);
          break;
        case 'pagedown':
          e.preventDefault();
          engine.selectAdjacentLayer(1);
          break;
        case 'o':
          if (state.mode === 'animate' && state.doc) {
            e.preventDefault();
            engine.setOnion({ enabled: !state.doc.onion.enabled });
          }
          break;
        case 'p':
          if (state.mode === 'animate' && state.doc?.animationInitialized) {
            e.preventDefault();
            engine.togglePlay();
          }
          break;
        case '?':
          e.preventDefault();
          useStudio.setState({ modal: { type: 'shortcuts' } });
          break;
        case 'enter':
          if (state.doc?.transformActive) {
            e.preventDefault();
            engine.finishTransformSession(true);
          } else if (state.doc?.selectionActive) {
            e.preventDefault();
            engine.beginTransformSession();
          }
          break;
        case 'delete':
        case 'backspace':
          if (state.doc?.selectionActive && !state.doc.transformActive) {
            e.preventDefault();
            engine.clearSelectionPixels('Clear selection');
          }
          break;
        case 'escape':
          if (state.playback.playing) engine.pausePlayback();
          else if (state.doc?.transformActive) engine.cancelTransformSession();
          else if (state.doc?.selectionActive) engine.deselect();
          break;
        case 'arrowleft':
          if (state.mode === 'animate') {
            e.preventDefault();
            engine.stepFrame(-1);
          }
          break;
        case 'arrowright':
          if (state.mode === 'animate') {
            e.preventDefault();
            engine.stepFrame(1);
          }
          break;
        default:
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') engine.setSpaceDown(false);
      const lower = e.key.toLowerCase();
      if (lower === 'z') engine.setHeldKey('zoom', false);
      if (lower === 'r') engine.setHeldKey('rotate', false);
    };
    const onBlur = () => {
      engine.setSpaceDown(false);
      engine.setHeldKey('zoom', false);
      engine.setHeldKey('rotate', false);
    };
    const onPaste = (e: ClipboardEvent) => {
      const st = useStudio.getState();
      if (st.screen !== 'studio' || st.modal || isTypingTarget(e.target)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void engine.importImage(file, 'Pasted image');
            return;
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('paste', onPaste);
    };
  }, []);

  const openImagePicker = useCallback(() => imageInputRef.current?.click(), []);

  const handleBack = useCallback(() => {
    engine.stopPlayback();
    void leaveStudioToGallery();
  }, []);

  /* ------------------------------------------------------------------ */
  /*  My Gallery (initial screen)                                       */
  /* ------------------------------------------------------------------ */
  if (screen === 'gallery') {
    return (
      <div className="app-shell gallery-app">
        <Gallery />
        <NewArtworkModal />
        <UpdatesModal />
        <BusyOverlay />
        <Toasts />
      </div>
    );
  }

  /* ------------------------------------------------------------------ */
  /*  Studio                                                            */
  /* ------------------------------------------------------------------ */
  return (
    <div
      className={`app-shell studio-shell pst-studio ${dragging ? 'is-dragging-file' : ''}`}
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        dragDepth.current++;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files?.length) return;
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        const files = Array.from(e.dataTransfer.files);
        const image = files.find((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name));
        if (image) void engine.importImage(image, image.name.replace(/\.[^.]+$/, ''));
        else useStudio.getState().pushToast('Drop an image file (PNG, JPEG, WebP or GIF) to add it as a new layer.', 'info');
      }}
    >
      <PaintStudio onBack={handleBack} onImportImage={openImagePicker} />

      {(!doc || !ready) && (
        <div className="boot-overlay">
          <div className="boot-card">
            <span className="boot-spinner" />
            <strong>Preparing your studio…</strong>
          </div>
        </div>
      )}

      {dragging && (
        <div className="drop-overlay">
          <div className="drop-card">
            <strong>Drop to add it as a new layer</strong>
            <span>PNG, JPEG, WebP and GIF images are supported</span>
          </div>
        </div>
      )}

      <NewArtworkModal />
      <TextModal />
      <TimelapseModal />
      <ShortcutsModal />
      <AboutModal />
      <UpdatesModal />
      <TouchSettingsModal />
      <BusyOverlay />
      <Toasts />

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void engine.importImage(f, f.name.replace(/\.[^.]+$/, ''));
          e.target.value = '';
        }}
      />
    </div>
  );
}
