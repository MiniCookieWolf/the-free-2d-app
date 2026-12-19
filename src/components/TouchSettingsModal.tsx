import { Hand, Move, Pipette, RotateCw, ShieldCheck, Smartphone, ZoomIn } from 'lucide-react';
import { useStudio } from '../store';
import { Modal, Slider, Toggle } from './ui';

const BUILT_IN_GESTURES = [
  { icon: Move, title: 'Two fingers · drag', text: 'Move the canvas freely' },
  { icon: ZoomIn, title: 'Two fingers · pinch', text: 'Zoom in and out around your fingers' },
  { icon: RotateCw, title: 'Two fingers · circle', text: 'Rotate the canvas view' },
  { icon: Hand, title: 'Second finger while drawing', text: 'Cancel the current stroke without undoing it' },
];

export function TouchSettingsModal() {
  const modal = useStudio((s) => s.modal);
  const closeModal = useStudio((s) => s.closeModal);
  const settings = useStudio((s) => s.touchSettings);
  const setTouchSettings = useStudio((s) => s.setTouchSettings);
  const resetTouchSettings = useStudio((s) => s.resetTouchSettings);
  if (modal?.type !== 'touch') return null;

  return (
    <Modal
      title="Gestures & touch"
      eyebrow="Touchscreen shortcuts"
      subtitle="Navigate the canvas and trigger shortcuts with your fingers. Stylus, mouse and keyboard shortcuts keep working too."
      onClose={closeModal}
      size="lg"
      bodyClass="touch-settings-modal"
      footer={
        <>
          <div className="foot-hint touch-foot-hint">
            <Smartphone size={14} />
            <span>Saved on this device · applies to every artwork</span>
          </div>
          <div className="foot-actions">
            <button type="button" className="btn btn-soft" onClick={resetTouchSettings}>
              Reset to defaults
            </button>
            <button type="button" className="btn btn-primary" onClick={closeModal}>
              Done
            </button>
          </div>
        </>
      }
    >
      <div className="touch-layout">
        <div className="touch-col">
          <section className="touch-card">
            <div className="touch-card-head">
              <h4>Always-on touch navigation</h4>
              <span>Works with every tool</span>
            </div>
            <ul className="touch-guide-list">
              {BUILT_IN_GESTURES.map((g) => {
                const Icon = g.icon;
                return (
                  <li key={g.title} className="touch-guide-item">
                    <span className="touch-guide-icon">
                      <Icon size={16} />
                    </span>
                    <span className="touch-guide-text">
                      <strong>{g.title}</strong>
                      <small>{g.text}</small>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="touch-note">Pan, pinch and rotate use two fingers. Rotating can be turned off below; pan and zoom always stay available.</p>
          </section>

          <section className="touch-card">
            <div className="touch-card-head">
              <h4>Stylus</h4>
              <span>Pen & palm</span>
            </div>
            <div className="touch-toggle-stack">
              <Toggle
                checked={settings.palmRejection}
                onChange={(v) => setTouchSettings({ palmRejection: v })}
                label="Palm rejection"
                hint="Ignore finger touches while a stylus pen is drawing. A pen touching the canvas always takes over from fingers."
              />
            </div>
            <div className="touch-tip-line">
              <ShieldCheck size={15} />
              <span>Stylus pressure, pen buttons mapped by your device, right-click Quick Eyedropper and press-and-hold color picking keep working alongside touch.</span>
            </div>
          </section>
        </div>

        <div className="touch-col">
          <section className="touch-card">
            <div className="touch-card-head">
              <h4>Touch shortcuts</h4>
              <span>Tap & long-press</span>
            </div>
            <div className="touch-toggle-stack">
              <Toggle
                checked={settings.twoFingerUndo}
                onChange={(v) => setTouchSettings({ twoFingerUndo: v })}
                label="Undo by two-finger tap"
                hint="Tap the canvas with two fingers to undo the last action."
              />
              <Toggle
                checked={settings.threeFingerRedo}
                onChange={(v) => setTouchSettings({ threeFingerRedo: v })}
                label="Redo by three-finger tap"
                hint="Tap the canvas with three fingers to redo the last undone action."
              />
              <Toggle
                checked={settings.twoFingerRotate}
                onChange={(v) => setTouchSettings({ twoFingerRotate: v })}
                label="View rotation"
                hint="Rotate the canvas by dragging two fingers in a circle. Two-finger pan and pinch zoom stay enabled."
              />
            </div>
          </section>

          <section className="touch-card">
            <div className="touch-card-head">
              <h4>Quick Eyedropper</h4>
              <span>Hold to pick</span>
            </div>
            <div className="touch-toggle-stack">
              <Toggle
                checked={settings.quickEyedropper}
                onChange={(v) => setTouchSettings({ quickEyedropper: v })}
                label="Quick Eyedropper by long press"
                hint="Hold still on the canvas with a painting tool (touch, pen or mouse) to pick up a color without switching tools. The picked indicator appears once the hold time is reached."
              />
            </div>
            <div className={`touch-delay-row ${settings.quickEyedropper ? '' : 'is-disabled'}`}>
              <Slider
                label="Activation time"
                value={Math.round(settings.quickEyedropperDelay * 100)}
                min={10}
                max={200}
                step={5}
                disabled={!settings.quickEyedropper}
                onChange={(v) => setTouchSettings({ quickEyedropperDelay: v / 100 })}
                format={(v) => `${(v / 100).toFixed(2)} s`}
              />
            </div>
            <div className="touch-tip-line">
              <Pipette size={15} />
              <span>Hold still for the activation time (default 0.60 s). Nothing pops up before then; when the hold time is reached a Picked swatch flashes on the cursor. Moving cancels the hold, and with touch a second finger cancels it. The temporary paint mark is discarded.</span>
            </div>
          </section>
        </div>
      </div>
    </Modal>
  );
}
