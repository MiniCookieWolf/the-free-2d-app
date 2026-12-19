import { useCallback, useState } from 'react';
import { useStudio } from '../store';
import { BottomDock } from './BottomDock';
import { CanvasStage } from './CanvasStage';
import { PaintBottomBar } from './PaintBottomBar';
import { PaintSheetHost, type SheetId } from './PaintSheets';
import { PaintSliders } from './PaintSliders';
import { PaintTopBar } from './PaintTopBar';

/**
 * Compact paint studio shell: a full-bleed stage between dark top controls,
 * contextual bottom sliders and a bottom tool bar, with floating sheets for
 * tools, brushes, color, layers, export and the app menu.
 */
export function PaintStudio({ onBack, onImportImage }: { onBack: () => void; onImportImage: () => void }) {
  const [sheet, setSheet] = useState<SheetId>(null);
  const closeSheet = useCallback(() => setSheet(null), []);
  const toggleSheet = useCallback((id: Exclude<SheetId, null>) => setSheet((prev) => (prev === id ? null : id)), []);
  const switchSheet = useCallback((id: Exclude<SheetId, null>) => setSheet(id), []);
  const openNewArtwork = useCallback(() => useStudio.getState().openModal({ type: 'new' }), []);

  return (
    <div className="pst-ui">
      <PaintTopBar onImportImage={onImportImage} onOpenNew={openNewArtwork} />
      <div className="pst-workspace">
        <div className="pst-stage">
          <CanvasStage />
          <PaintSheetHost sheet={sheet} onClose={closeSheet} onOpen={switchSheet} onBack={onBack} />
        </div>
        <BottomDock />
      </div>
      <PaintSliders />
      <PaintBottomBar onOpenSheet={toggleSheet} />
    </div>
  );
}
