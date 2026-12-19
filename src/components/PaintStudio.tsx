import { Brush, Plus } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { colorToCss } from '../engine/types';
import { useStudio } from '../store';
import { BottomDock } from './BottomDock';
import { CanvasStage } from './CanvasStage';
import { TOOL_SHORT_LABELS } from './PaintBits';
import { PaintBottomBar } from './PaintBottomBar';
import { PaintSheetHost, type SheetId } from './PaintSheets';
import { PaintSliders } from './PaintSliders';
import { PaintTopBar } from './PaintTopBar';
import { ReferenceWindow } from './ReferenceWindow';
import { TOOLS } from './ToolRail';

/** Landscape tablets and desktop windows get the persistent labelled tool rail. */
function isWideLayout(width: number, height: number): boolean {
  return width >= 960 && height >= 560 && width / height >= 1.2;
}

/**
 * Persistent left tool rail shown when screen ratio and space allow. The
 * number of visible tools adapts to the available rail height; anything that
 * does not fit moves into the "More" button which opens the Tools sheet.
 */
function PaintToolRail({
  sheet,
  onOpenSheet,
  onCloseSheet,
}: {
  sheet: SheetId;
  onOpenSheet: (id: Exclude<SheetId, null>) => void;
  onCloseSheet: () => void;
}) {
  const activeTool = useStudio((s) => s.activeTool);
  const setActiveTool = useStudio((s) => s.setActiveTool);
  const brush = useStudio((s) => s.brush);
  const primary = useStudio((s) => s.primary);
  const mixColor = useStudio((s) => s.mixColor);
  const liveMix = activeTool === 'brush' && brush.mixer?.enabled ? mixColor : null;
  const toolsRef = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(TOOLS.length);

  useLayoutEffect(() => {
    const el = toolsRef.current;
    if (!el) return;
    const measure = () => {
      const first = el.querySelector<HTMLElement>('.pst-rail-tool');
      const tileH = first ? first.offsetHeight : 45;
      const gap = parseFloat(getComputedStyle(el).rowGap) || 2;
      const cap = Math.max(2, Math.floor((el.clientHeight + gap) / (tileH + gap)));
      setCapacity((cur) => (cur === cap ? cur : cap));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, []);

  const showAll = capacity >= TOOLS.length;
  const visibleTools = showAll ? TOOLS : TOOLS.slice(0, Math.max(1, capacity - 1));

  return (
    <aside className="pst-rail" aria-label="Tools rail">
      <button
        type="button"
        className={`pst-rail-brush ${sheet === 'brush' ? 'is-active' : ''}`}
        onClick={() => {
          setActiveTool('brush');
          if (sheet === 'brush') onCloseSheet();
          else onOpenSheet('brush');
        }}
        title="Brush settings"
        aria-label="Brush settings"
      >
        <Brush size={21} strokeWidth={1.9} />
        <span
          className={`pst-rail-brush-dot ${liveMix ? 'is-live' : ''}`}
          style={{ background: colorToCss(liveMix ?? primary, liveMix ? 1 : primary.a) }}
          aria-hidden="true"
        />
      </button>
      <div className="pst-rail-tools" ref={toolsRef}>
        {visibleTools.map((t) => {
          const Icon = t.icon;
          const active = activeTool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className={`pst-rail-tool ${active ? 'is-active' : ''}`}
              onClick={() => {
                setActiveTool(t.id);
                onCloseSheet();
              }}
              title={t.key && t.key !== '?"' ? `${t.label} (${t.key})` : t.label}
              aria-label={t.label}
              aria-pressed={active}
            >
              <span className="pst-rail-tool-icon">
                <Icon size={21} strokeWidth={1.85} />
              </span>
              <span className="pst-rail-tool-label">{TOOL_SHORT_LABELS[t.id] ?? t.label}</span>
            </button>
          );
        })}
        {!showAll && (
          <button
            type="button"
            className="pst-rail-tool pst-rail-more"
            onClick={() => (sheet === 'tools' ? onCloseSheet() : onOpenSheet('tools'))}
            title="More tools"
            aria-label="More tools"
          >
            <span className="pst-rail-tool-icon">
              <Plus size={21} strokeWidth={2} />
            </span>
            <span className="pst-rail-tool-label">More</span>
          </button>
        )}
      </div>
    </aside>
  );
}

/**
 * Compact paint studio shell: a full-bleed stage between dark top controls,
 * contextual bottom sliders and a bottom tool bar, with floating sheets for
 * tools, brushes, color, layers, export and the app menu. Landscape tablets
 * and desktops additionally get a persistent labelled tool rail.
 */
export function PaintStudio({ onBack, onImportImage }: { onBack: () => void; onImportImage: () => void }) {
  const [sheet, setSheet] = useState<SheetId>(null);
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && isWideLayout(window.innerWidth, window.innerHeight));
  const [reference, setReference] = useState<{ id: number; url: string; name: string } | null>(null);
  const refInputRef = useRef<HTMLInputElement>(null);
  const closeSheet = useCallback(() => setSheet(null), []);
  const toggleSheet = useCallback((id: Exclude<SheetId, null>) => setSheet((prev) => (prev === id ? null : id)), []);
  const switchSheet = useCallback((id: Exclude<SheetId, null>) => setSheet(id), []);
  const openNewArtwork = useCallback(() => useStudio.getState().openModal({ type: 'new' }), []);
  const openReferencePicker = useCallback(() => refInputRef.current?.click(), []);
  const handleReferenceFile = useCallback((file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      useStudio.getState().pushToast('Choose an image file for the reference window.', 'info');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReference({ id: Date.now(), url: reader.result, name: file.name.replace(/\.[^.]+$/, '') || 'Reference' });
      }
    };
    reader.onerror = () => useStudio.getState().pushToast('Could not read that reference image.', 'error');
    reader.readAsDataURL(file);
  }, []);

  useEffect(() => {
    const update = () => setWide(isWideLayout(window.innerWidth, window.innerHeight));
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  // Esc closes an open floating sheet before global shortcuts (for example a
  // selection deselect) see the key. Capture + stopPropagation keeps one press
  // dedicated to dismissing the sheet.
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setSheet(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [sheet]);

  return (
    <div className={`pst-ui ${wide ? 'is-wide' : ''}`}>
      <PaintTopBar onImportImage={onImportImage} onOpenNew={openNewArtwork} onOpenReference={openReferencePicker} />
      <div className="pst-workspace">
        {wide && <PaintToolRail sheet={sheet} onOpenSheet={switchSheet} onCloseSheet={closeSheet} />}
        <div className="pst-center">
          <div className="pst-stage">
            <CanvasStage />
            {reference && (
              <ReferenceWindow
                key={reference.id}
                imageUrl={reference.url}
                imageName={reference.name}
                onReplace={openReferencePicker}
                onClose={() => setReference(null)}
              />
            )}
            <PaintSheetHost sheet={sheet} onClose={closeSheet} onOpen={switchSheet} onBack={onBack} onOpenReference={openReferencePicker} />
          </div>
          <BottomDock />
        </div>
      </div>
      <PaintSliders />
      <PaintBottomBar onOpenSheet={toggleSheet} />
      <input
        ref={refInputRef}
        type="file"
        accept="image/*"
        hidden
        aria-label="Reference image file"
        data-purpose="reference"
        onChange={(e) => {
          handleReferenceFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}
