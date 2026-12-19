import { Brush, Check, Clapperboard, Film, Layers, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { clamp, type TimelineStyle } from '../engine/types';
import { launchNewArtwork } from '../galleryService';
import { useStudio } from '../store';
import { Modal } from './ui';

interface SizePreset {
  id: string;
  name: string;
  w: number;
  h: number;
  note: string;
  group: string;
}

const SIZES: SizePreset[] = [
  { id: 'square', name: 'Square', w: 1280, h: 1280, note: '1:1 · social & icons', group: 'Illustration' },
  { id: 'wide', name: 'Widescreen', w: 1280, h: 800, note: '16:10 · speedpaint default', group: 'Illustration' },
  { id: 'hd', name: 'Full HD', w: 1920, h: 1080, note: '16:9 · landscape', group: 'Illustration' },
  { id: 'portrait', name: 'Portrait', w: 1080, h: 1350, note: '4:5 · social post', group: 'Illustration' },
  { id: 'story', name: 'Story', w: 1080, h: 1920, note: '9:16 · reels & shorts', group: 'Animation' },
  { id: 'a4', name: 'A4 Print', w: 2480, h: 3508, note: '300 dpi · heavy', group: 'Print' },
  { id: 'custom', name: 'Custom', w: 1600, h: 900, note: 'Any size up to 4096 px', group: 'Custom' },
];

const BACKGROUNDS: { id: 'white' | 'paper' | 'transparent'; label: string; css: string; note: string }[] = [
  { id: 'white', label: 'White', css: '#ffffff', note: 'Classic paper' },
  { id: 'paper', label: 'Warm paper', css: '#f7f3ea', note: 'Soft cream' },
  { id: 'transparent', label: 'Transparent', css: 'transparent', note: 'For overlays & sprites' },
];

export function NewArtworkModal() {
  const closeModal = useStudio((s) => s.closeModal);
  const [workMode, setWorkMode] = useState<'illustrate' | 'animate'>('illustrate');
  const [name, setName] = useState('Untitled artwork');
  const [presetId, setPresetId] = useState('wide');
  const [customW, setCustomW] = useState(1600);
  const [customH, setCustomH] = useState(900);
  const [background, setBackground] = useState<'white' | 'paper' | 'transparent' | 'color'>('white');
  const [customBackground, setCustomBackground] = useState('#d9ecff');
  const [timelineStyle, setTimelineStyle] = useState<TimelineStyle>('frames');
  const isOpen = useStudio((s) => s.modal?.type === 'new');

  const preset = SIZES.find((s) => s.id === presetId) ?? SIZES[1];
  const width = clamp(Math.round(presetId === 'custom' ? customW : preset.w), 16, 4096);
  const height = clamp(Math.round(presetId === 'custom' ? customH : preset.h), 16, 4096);
  const megapixels = (width * height) / 1_000_000;
  const weight = megapixels > 6 ? 'large' : megapixels > 2.5 ? 'medium' : 'light';

  if (!isOpen) return null;

  const create = () => {
    launchNewArtwork({
      name: name.trim() || 'Untitled artwork',
      width,
      height,
      background,
      backgroundColor: background === 'color' ? customBackground : undefined,
      mode: workMode,
      timelineStyle: workMode === 'animate' ? timelineStyle : undefined,
    });
  };

  return (
    <Modal
      title="Create a new artwork"
      eyebrow="New canvas"
      subtitle="Choose illustration or animation, pick a size, and start drawing."
      onClose={closeModal}
      size="lg"
      footer={
        <>
          <div className="foot-hint">
            <Sparkles size={14} />
            <span>
              {width} × {height} px · {megapixels.toFixed(1)} MP · <span className={`weight-${weight}`}>{weight} canvas</span>
            </span>
          </div>
          <div className="foot-actions">
            <button type="button" className="btn btn-ghost" onClick={closeModal}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={create}>
              Create artwork
            </button>
          </div>
        </>
      }
    >
      <div className="new-art-grid">
        <div className="form-block">
          <label className="field-label" htmlFor="art-name">
            Artwork name
          </label>
          <input
            id="art-name"
            className="text-input"
            value={name}
            maxLength={64}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') create();
            }}
            placeholder="Untitled artwork"
          />
        </div>

        <div className="form-block">
          <span className="field-label">Artwork type</span>
          <div className="workmode-grid">
            <button
              type="button"
              className={`workmode-card ${workMode === 'illustrate' ? 'is-active' : ''}`}
              onClick={() => setWorkMode('illustrate')}
            >
              <span className="workmode-icon">
                <Brush size={18} />
              </span>
              <span className="workmode-text">
                <strong>Illustration</strong>
                <small>A single canvas with its own layers, for drawing and painting.</small>
              </span>
              {workMode === 'illustrate' && (
                <span className="size-check">
                  <Check size={12} strokeWidth={3} />
                </span>
              )}
            </button>
            <button
              type="button"
              className={`workmode-card ${workMode === 'animate' ? 'is-active' : ''}`}
              onClick={() => setWorkMode('animate')}
            >
              <span className="workmode-icon">
                <Clapperboard size={18} />
              </span>
              <span className="workmode-text">
                <strong>Animation</strong>
                <small>A timeline with its own separate animation layers.</small>
              </span>
              {workMode === 'animate' && (
                <span className="size-check">
                  <Check size={12} strokeWidth={3} />
                </span>
              )}
            </button>
          </div>
          {workMode === 'animate' && (
            <div className="anim-style-block">
              <span className="field-sub anim-style-label">Timeline style</span>
              <div className="anim-style-grid" role="group" aria-label="Animation timeline style">
                <button
                  type="button"
                  className={`anim-style-btn ${timelineStyle === 'frames' ? 'is-active' : ''}`}
                  aria-pressed={timelineStyle === 'frames'}
                  onClick={() => setTimelineStyle('frames')}
                  title="Frame strip — each frame owns its own complete layer stack (Frame N Layers)"
                >
                  <span className="anim-style-icon">
                    <Film size={15} />
                  </span>
                  <span className="anim-style-text">
                    <strong>Frame strip</strong>
                    <small>Each frame owns its own layer stack</small>
                  </span>
                  {timelineStyle === 'frames' && (
                    <span className="size-check">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  className={`anim-style-btn ${timelineStyle === 'layers' ? 'is-active' : ''}`}
                  aria-pressed={timelineStyle === 'layers'}
                  onClick={() => setTimelineStyle('layers')}
                  title="Layer tracks — classic Flash/Animate-style timeline: layers are separate rows with independent keyframes across frames"
                >
                  <span className="anim-style-icon">
                    <Layers size={15} />
                  </span>
                  <span className="anim-style-text">
                    <strong>Layer tracks</strong>
                    <small>Separate layers as rows, keyframes across frames</small>
                  </span>
                  {timelineStyle === 'layers' && (
                    <span className="size-check">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="form-block">
          <div className="field-label-row">
            <span className="field-label">Canvas size</span>
            <span className="field-sub">Pixel dimensions · 16–4096 px</span>
          </div>
          <div className="size-grid">
            {SIZES.map((s) => {
              const active = s.id === presetId;
              const ratio = s.w / s.h;
              const boxW = ratio >= 1 ? 46 : 46 * ratio;
              const boxH = ratio >= 1 ? 46 / ratio : 46;
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`size-card ${active ? 'is-active' : ''}`}
                  onClick={() => setPresetId(s.id)}
                >
                  <div className="size-visual">
                    <span style={{ width: boxW, height: boxH }} className="size-box" />
                  </div>
                  <div className="size-meta">
                    <strong>{s.name}</strong>
                    <small>{s.id === 'custom' ? `${customW} × ${customH}` : `${s.w} × ${s.h}`}</small>
                    <span>{s.note}</span>
                  </div>
                  {active && (
                    <span className="size-check">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {presetId === 'custom' && (
            <div className="custom-size-row">
              <label>
                <span>Width</span>
                <input
                  type="number"
                  className="text-input"
                  min={16}
                  max={4096}
                  value={customW}
                  onChange={(e) => setCustomW(clamp(Number(e.target.value) || 16, 16, 4096))}
                />
              </label>
              <span className="dim-x">×</span>
              <label>
                <span>Height</span>
                <input
                  type="number"
                  className="text-input"
                  min={16}
                  max={4096}
                  value={customH}
                  onChange={(e) => setCustomH(clamp(Number(e.target.value) || 16, 16, 4096))}
                />
              </label>
              <div className="aspect-presets">
                {[
                  ['1:1', 1280, 1280],
                  ['16:9', 1920, 1080],
                  ['9:16', 1080, 1920],
                  ['4:5', 1080, 1350],
                ].map(([label, w, h]) => (
                  <button
                    key={label as string}
                    type="button"
                    className="chip"
                    onClick={() => {
                      setCustomW(w as number);
                      setCustomH(h as number);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="form-block">
          <span className="field-label">Starting background</span>
          <div className="bg-grid">
            {BACKGROUNDS.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`bg-card ${background === b.id ? 'is-active' : ''}`}
                onClick={() => setBackground(b.id)}
              >
                <span className={`bg-swatch checker-bg`}>
                  {b.id === 'transparent' ? null : <span style={{ background: b.css }} />}
                </span>
                <span className="bg-meta">
                  <strong>{b.label}</strong>
                  <small>{b.note}</small>
                </span>
                {background === b.id && (
                  <span className="size-check">
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
              </button>
            ))}
            <button
              type="button"
              className={`bg-card ${background === 'color' ? 'is-active' : ''}`}
              onClick={() => setBackground('color')}
              title="Pick any canvas background color"
            >
              <span className="bg-swatch checker-bg">
                <span style={{ background: customBackground }} />
              </span>
              <span className="bg-meta">
                <strong>Custom color</strong>
                <small>Any backdrop color</small>
              </span>
              {background === 'color' && (
                <span className="size-check">
                  <Check size={12} strokeWidth={3} />
                </span>
              )}
            </button>
          </div>
          {background === 'color' && (
            <label className="custom-bg-row">
              <span>Canvas background color</span>
              <input type="color" aria-label="Canvas background color" value={customBackground} onChange={(e) => setCustomBackground(e.target.value)} />
            </label>
          )}
          <p className="bg-note">Background is a document setting behind every layer - not a paint layer. You can change it any time from the Layer sheet.</p>
          {megapixels > 6 && (
            <p className="warn-line">
              Large canvas: brushes, onion skins and history snapshots use much more memory. A canvas under 2000 px keeps everything buttery smooth.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
