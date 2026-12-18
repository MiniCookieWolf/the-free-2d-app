import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { engine } from './bridge';
import { BottomDock } from './components/BottomDock';
import { CanvasStage } from './components/CanvasStage';
import { ColorPanel } from './components/ColorPanel';
import { Gallery } from './components/Gallery';
import { LayersPanel } from './components/LayersPanel';
import { NewArtworkModal } from './components/NewArtworkModal';
import { AboutModal, BusyOverlay, ShortcutsModal, Toasts } from './components/Overlays';
import { TextModal } from './components/TextModal';
import { TimelapseModal } from './components/TimelapseModal';
import { ToolPanel } from './components/ToolPanel';
import { ToolRail, TOOLS } from './components/ToolRail';
import { TopBar } from './components/TopBar';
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
  } else {
    st.setBrush({ size: Math.min(320, Math.max(1, st.brush.size + dir * Math.max(1, Math.round(st.brush.size * 0.15)))) });
  }
}

export default function App() {
  const doc = useStudio((s) => s.doc);
  const ready = useStudio((s) => s.ready);
  const screen = useStudio((s) => s.screen);
  const mode = useStudio((s) => s.mode);
  const panels = useStudio((s) => s.panels);
  const activeTool = useStudio((s) => s.activeTool);
  const brush = useStudio((s) => s.brush);
  const eraser = useStudio((s) => s.eraser);
  const smudge = useStudio((s) => s.smudge);
  const touchSettings = useStudio((s) => s.touchSettings);
  const togglePanel = useStudio((s) => s.togglePanel);
  const bucket = useStudio((s) => s.bucket);
  const gradient = useStudio((s) => s.gradient);
  const shape = useStudio((s) => s.shape);
  const eyedropper = useStudio((s) => s.eyedropper);
  const primary = useStudio((s) => s.primary);
  const secondary = useStudio((s) => s.secondary);
  const symmetry = useStudio((s) => s.symmetry);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);

  /* Push UI settings into the engine */
  useEffect(() => engine.setActiveTool(activeTool), [activeTool]);
  useEffect(() => engine.setBrush(brush), [brush]);
  useEffect(() => engine.setEraser(eraser), [eraser]);
  useEffect(() => engine.setSmudge(smudge), [smudge]);
  useEffect(() => engine.setTouchSettings(touchSettings), [touchSettings]);
  useEffect(() => engine.setBucket(bucket), [bucket]);
  useEffect(() => engine.setGradient(gradient), [gradient]);
  useEffect(() => engine.setShape(shape), [shape]);
  useEffect(() => engine.setEyedropper(eyedropper), [eyedropper]);
  useEffect(() => engine.setColors(primary, secondary), [primary, secondary]);
  useEffect(() => engine.setSymmetry(symmetry), [symmetry]);

  /* Mode switches change the stage height; refit once layout has settled */
  useEffect(() => {
    engine.setMode(mode);
    const t = window.setTimeout(() => {
      if (useStudio.getState().ready && useStudio.getState().screen === 'studio') engine.fitView();
    }, 90);
    return () => window.clearTimeout(t);
  }, [mode]);

  /* Compact screens: side panels become overlay drawers and start closed. */
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1100px)');
    if (mq.matches) useStudio.setState({ panels: { left: false, right: false } });
    const onChange = (ev: MediaQueryListEvent) => {
      useStudio.setState({ panels: ev.matches ? { left: false, right: false } : { left: true, right: true } });
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  /* Landscape phones / very short viewports start with the timeline minimised. */
  useEffect(() => {
    if (window.matchMedia('(max-height: 520px) and (max-width: 1100px)').matches) {
      useStudio.setState({ timelineCollapsed: true });
    }
  }, []);

  const closeMobileDrawers = useCallback(() => {
    const st = useStudio.getState();
    if (st.panels.left) st.togglePanel('left');
    if (st.panels.right) st.togglePanel('right');
  }, []);

  /* Canvas gestures and shortcuts */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const typing = isTypingTarget(e.target);
      const state = useStudio.getState();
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
            void saveCurrentToGallery();
            return;
          case 'c':
            e.preventDefault();
            engine.copySelection();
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
          default:
            return;
        }
      }
      if (e.altKey) return;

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

      const tool = TOOL_BY_KEY[lower];
      if (tool) {
        e.preventDefault();
        state.setActiveTool(tool);
        return;
      }

      switch (lower) {
        case 'x':
          e.preventDefault();
          state.swapColors();
          break;
        case '[':
        case ']':
          adjustBrushSize(lower === ']' ? 1 : -1);
          break;
        case '0':
          e.preventDefault();
          engine.fitView();
          break;
        case '1':
          e.preventDefault();
          engine.resetZoom();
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
        case 'delete':
        case 'backspace':
          if (state.doc?.selectionActive) {
            e.preventDefault();
            engine.clearSelectionPixels('Clear selection');
          }
          break;
        case 'escape':
          if (state.playback.playing) engine.pausePlayback();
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
      className={`app-shell studio-shell ${dragging ? 'is-dragging-file' : ''}`}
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
      <TopBar onBack={handleBack} onImportImage={openImagePicker} />

      <div className={`workspace ${panels.left ? '' : 'no-left'} ${panels.right ? '' : 'no-right'}`}>
        {panels.left || panels.right ? (
          <button type="button" className="panel-backdrop" aria-label="Close panels" tabIndex={-1} onClick={closeMobileDrawers} />
        ) : null}
        {panels.left && (
          <>
            <ToolRail />
            <ToolPanel />
          </>
        )}
        <main className="center-col">
          <CanvasStage />
          <BottomDock />
        </main>
        {panels.right && (
          <aside className="right-panel">
            <ColorPanel />
            <LayersPanel />
          </aside>
        )}
        {panels.left && (
          <button
            type="button"
            className="drawer-close drawer-close-left"
            aria-label="Close tools panel"
            title="Close tools panel"
            onClick={() => togglePanel('left')}
          >
            <X size={18} />
          </button>
        )}
        {panels.right && (
          <button
            type="button"
            className="drawer-close drawer-close-right"
            aria-label="Close color and layers panel"
            title="Close color and layers panel"
            onClick={() => togglePanel('right')}
          >
            <X size={18} />
          </button>
        )}
      </div>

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
