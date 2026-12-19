import {
  Blend,
  Brush,
  Droplets,
  Eraser,
  Fingerprint,
  Hand,
  PaintBucket,
  Pipette,
  Shapes,
  SquareDashed,
  Type,
  Waves,
  ZoomIn,
  ArrowLeftRight,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { colorToCss } from '../engine/types';
import type { ToolId } from '../engine/StudioEngine';
import { useStudio } from '../store';
import { IconButton } from './ui';

interface ToolDef {
  id: ToolId;
  label: string;
  key: string;
  icon: LucideIcon;
  group: number;
}

export const TOOLS: ToolDef[] = [
  { id: 'brush', label: 'Brush', key: 'B', icon: Brush, group: 0 },
  { id: 'eraser', label: 'Eraser', key: 'E', icon: Eraser, group: 0 },
  { id: 'smudge', label: 'Smudge', key: 'S', icon: Fingerprint, group: 0 },
  { id: 'blur', label: 'Blur', key: 'K', icon: Droplets, group: 0 },
  { id: 'liquify', label: 'Liquify', key: 'W', icon: Waves, group: 0 },
  { id: 'bucket', label: 'Bucket Fill', key: 'G', icon: PaintBucket, group: 1 },
  { id: 'gradient', label: 'Gradient', key: 'F', icon: Blend, group: 1 },
  { id: 'shape', label: 'Shapes', key: 'U', icon: Shapes, group: 1 },
  { id: 'text', label: 'Text', key: 'T', icon: Type, group: 1 },
  { id: 'eyedropper', label: 'Eyedropper', key: 'I', icon: Pipette, group: 2 },
  { id: 'select', label: 'Select (rectangle or lasso)', key: 'M', icon: SquareDashed, group: 2 },
  { id: 'hand', label: 'Pan', key: 'H', icon: Hand, group: 2 },
  { id: 'zoom', label: 'Zoom (hold Z + drag)', key: '—', icon: ZoomIn, group: 2 },
];

export function ToolRail() {
  const activeTool = useStudio((s) => s.activeTool);
  const setActiveTool = useStudio((s) => s.setActiveTool);
  const primary = useStudio((s) => s.primary);
  const secondary = useStudio((s) => s.secondary);
  const swapColors = useStudio((s) => s.swapColors);

  let lastGroup = 0;
  return (
    <nav className="toolrail" aria-label="Tools">
      <div className="toolrail-tools">
        {TOOLS.map((t) => {
          const sep = t.group !== lastGroup;
          lastGroup = t.group;
          const Icon = t.icon;
          return (
            <div key={t.id} className="toolrail-slot">
              {sep && <div className="toolrail-sep" />}
              <IconButton
                tip={t.key && t.key !== '—' ? `${t.label} (${t.key})` : t.label}
                tipPos="right"
                active={activeTool === t.id}
                onClick={() => setActiveTool(t.id)}
                className="tool-btn"
              >
                <Icon size={19} strokeWidth={1.8} />
              </IconButton>
            </div>
          );
        })}
      </div>
      <div className="toolrail-bottom">
        <div className="mini-colors" title="Primary / secondary color — click swap (X)">
          <span className="mini-color secondary" style={{ background: colorToCss(secondary, 1) }} />
          <span className="mini-color primary" style={{ background: colorToCss(primary, 1) }} />
          <button type="button" className="mini-swap" onClick={swapColors} aria-label="Swap colors (X)" data-tip="Swap colors (X)" data-tip-pos="right">
            <ArrowLeftRight size={12} />
          </button>
        </div>
      </div>
    </nav>
  );
}
