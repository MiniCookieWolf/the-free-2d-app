import { ArrowLeftRight, ChevronDown, ChevronLeft, Layers } from 'lucide-react';
import { colorToCss } from '../engine/types';
import { useStudio } from '../store';
import type { SheetId } from './PaintSheets';
import { TOOLS } from './ToolRail';

function activeSize(state: ReturnType<typeof useStudio.getState>): number {
  const tool = state.activeTool;
  if (tool === 'eraser') return Math.round(state.eraser.size);
  if (tool === 'smudge') return Math.round(state.smudge.size);
  if (tool === 'blur') return Math.round(state.blur.size);
  if (tool === 'liquify') return Math.round(state.liquify.size);
  if (tool === 'shape') return Math.round(state.shape.strokeWidth);
  if (tool === 'brush') return Math.round(state.brush.size);
  return 0;
}

export function PaintBottomBar({
  onOpenSheet,
}: {
  onOpenSheet: (id: Exclude<SheetId, null>) => void;
}) {
  const state = useStudio();
  const { activeTool, primary, secondary, swapColors, doc, mixColor, brush } = state;
  const liveMix = activeTool === 'brush' && brush.mixer?.enabled ? mixColor : null;
  const def = TOOLS.find((t) => t.id === activeTool) ?? TOOLS[0];
  const Icon = def.icon;
  const size = activeSize(state);
  const layerCount = doc?.layers.length ?? 0;
  const openTool = () => onOpenSheet(activeTool === 'brush' ? 'brush' : 'tools');
  const toolTitle = activeTool === 'brush' ? `${def.label} settings` : `${def.label} settings and tools`;

  return (
    <footer className="pst-bottombar" role="toolbar" aria-label="Tools and layers">
      <div className="pst-bottom-left">
        <button type="button" className="pst-bottom-btn pst-swap-btn" onClick={swapColors} title="Swap colors (X)" aria-label="Swap colors">
          <ArrowLeftRight size={19} />
        </button>
        <button type="button" className="pst-bottom-btn pst-current-tool" onClick={openTool} title={`${def.label} (${def.key}) - open ${def.label.toLowerCase()} settings`} aria-label={`${def.label} - open settings`}>
          <Icon size={21} strokeWidth={1.9} />
        </button>
        <button type="button" className="pst-size-disc" onClick={openTool} title={`${toolTitle}: ${size} px`} aria-label={`${def.label} size ${size} pixels - open settings`}>
          <span>{size > 0 ? size : '--'}</span>
        </button>
        <button
          type="button"
          className={`pst-color-square ${liveMix ? 'is-live' : ''}`}
          onClick={() => onOpenSheet('color')}
          title={liveMix ? 'Live mixed brush colour - open color wheel' : 'Color wheel'}
          aria-label={liveMix ? 'Open color wheel (live mixed brush colour)' : 'Open color wheel'}
        >
          <span className="pst-color-square-inner" style={{ background: colorToCss(liveMix ?? primary, liveMix ? 1 : primary.a) }} />
          <i style={{ background: colorToCss(secondary, 1) }} />
        </button>
        <button type="button" className="pst-bottom-btn pst-tools-chevron" onClick={() => onOpenSheet('tools')} title="Choose a tool" aria-label="Choose a tool">
          <ChevronDown size={19} />
        </button>
      </div>
      <div className="pst-bottom-right">
        <button type="button" className="pst-bottom-btn pst-layers-btn" onClick={() => onOpenSheet('layers')} title="Layers" aria-label={`Open layers (${layerCount})`}>
          <Layers size={22} strokeWidth={1.8} />
          <span className="pst-layer-count" aria-hidden="true">
            {layerCount}
          </span>
        </button>
        <button type="button" className="pst-bottom-btn pst-menu-btn" onClick={() => onOpenSheet('menu')} title="Menu" aria-label="Open menu">
          <ChevronLeft size={23} strokeWidth={2.1} />
        </button>
      </div>
    </footer>
  );
}
