import { engine } from './engineInstance';
import { useStudio } from './store';
import { onEngineDocChanged, onEngineTimelapseChanged } from './galleryService';

export { engine };

engine.callbacks = {
  onDoc: (doc) => {
    useStudio.setState({ doc, ready: true });
    onEngineDocChanged();
  },
  onView: (view) => useStudio.setState({ view }),
  onTimelapse: (tl) => {
    useStudio.setState({ tl });
    onEngineTimelapseChanged();
  },
  onPlayback: (playback) => useStudio.setState({ playback }),
  onPickedColor: (color) => useStudio.getState().setPrimary(color, true),
  onMixColor: (color) => useStudio.setState({ mixColor: color }),
  onHoldPick: (holdPick) => useStudio.setState({ holdPick }),
  onRequestText: (pos) => useStudio.setState({ modal: { type: 'text', x: pos.x, y: pos.y } }),
  onEditText: (layerId) => useStudio.setState({ modal: { type: 'text', x: 0, y: 0, editLayerId: layerId } }),
  onToolChange: (tool) => useStudio.getState().setActiveTool(tool),
  onToast: (message, tone) => useStudio.getState().pushToast(message, tone),
  onBusy: (busy) => useStudio.setState({ busy }),
  onResizeBrush: (size, tool) => {
    const st = useStudio.getState();
    if (tool === 'brush') st.setBrush({ size });
    else if (tool === 'eraser') st.setEraser({ size });
    else if (tool === 'blur') st.setBlur({ size });
    else st.setSmudge({ size });
  },
};

// Dev-only handle for debugging and automated checks. Stripped from production builds.
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__studio = { engine, store: useStudio };
}
