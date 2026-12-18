import {
  Brush,
  ChevronDown,
  ChevronLeft,
  Clapperboard,
  Download,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Info,
  Keyboard,
  Menu,
  Play,
  Redo2,
  RefreshCw,
  Save,
  Smartphone,
  Undo2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { engine } from '../bridge';
import { saveCurrentToGallery } from '../galleryService';
import { usePopover } from '../hooks';
import { usePwa } from '../pwa';
import { useStudio } from '../store';
import { APP_VERSION } from '../version';
import { IconButton, Kbd } from './ui';

export function TopBar({ onBack, onImportImage }: { onBack: () => void; onImportImage: () => void }) {
  const doc = useStudio((s) => s.doc);
  const mode = useStudio((s) => s.mode);
  const setMode = useStudio((s) => s.setMode);
  const openModal = useStudio((s) => s.openModal);
  const updateReady = usePwa((s) => s.updateReady);

  const exportPop = usePopover<HTMLDivElement>();
  const menuPop = usePopover<HTMLDivElement>();
  const [title, setTitle] = useState(doc?.name ?? 'Untitled');
  const [editingTitle, setEditingTitle] = useState(false);

  useEffect(() => {
    if (!editingTitle) setTitle(doc?.name ?? 'Untitled');
  }, [doc?.name, editingTitle]);

  const commitTitle = () => {
    setEditingTitle(false);
    const next = title.trim() || 'Untitled';
    if (next !== doc?.name) engine.setTitle(next);
    else setTitle(doc?.name ?? 'Untitled');
  };

  const frameCount = doc?.frames.length ?? 1;
  const animationReady = !!doc?.animationInitialized;

  const exportItems = [
    {
      icon: <ImageIcon size={16} />,
      label: 'Export PNG image',
      hint: 'Current frame · transparent background',
      run: () => void engine.exportStill('png'),
      disabled: false,
    },
    {
      icon: <ImageIcon size={16} />,
      label: 'Export JPEG image',
      hint: 'Current frame · white background',
      run: () => void engine.exportStill('jpeg'),
      disabled: false,
    },
    {
      icon: <Film size={16} />,
      label: 'Export animation video',
      hint: animationReady && frameCount > 1 ? 'MP4 (H.264) or browser fallback' : 'Add frames in Animate mode first',
      run: () => void engine.exportAnimationVideo(),
      disabled: !animationReady || frameCount < 2,
    },
    {
      icon: <Clapperboard size={16} />,
      label: 'Export animation GIF',
      hint: animationReady && frameCount > 1 ? 'Looping · up to 720p' : 'Add frames in Animate mode first',
      run: () => void engine.exportAnimationGif(),
      disabled: !animationReady || frameCount < 2,
    },
    {
      icon: <Play size={16} />,
      label: 'Timelapse video / GIF…',
      hint: 'Preview and export the speedpaint',
      run: () => openModal({ type: 'timelapse' }),
      disabled: false,
    },
    {
      icon: <Save size={16} />,
      label: 'Save to My Gallery',
      hint: 'Stored locally on this device · Ctrl+S',
      run: () => void saveCurrentToGallery(),
      disabled: false,
    },
    {
      icon: <Download size={16} />,
      label: 'Download project (.f2d)',
      hint: 'Portable file with layers, frames & timelapse',
      run: () => void engine.saveProjectAndDownload(),
      disabled: false,
    },
  ];

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="back-gallery-btn" onClick={onBack} title="Back to My Gallery">
          <ChevronLeft size={18} />
          <span>Gallery</span>
        </button>
        <div className="topbar-divider" />
        <div className="doc-title-wrap">
          <div className="doc-title-line">
            {editingTitle ? (
              <input
                className="doc-title-input"
                value={title}
                autoFocus
                maxLength={64}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') {
                    setTitle(doc?.name ?? 'Untitled');
                    setEditingTitle(false);
                  }
                }}
              />
            ) : (
              <button type="button" className="doc-title" onClick={() => setEditingTitle(true)} title="Rename artwork">
                {doc?.name ?? 'Loading…'}
              </button>
            )}
            <span className="doc-dims">{doc ? `${doc.width} × ${doc.height}` : '—'}</span>
          </div>
        </div>
      </div>

      <div className="topbar-center">
        <div className="mode-switch" role="tablist" aria-label="Studio mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'illustrate'}
            className={`mode-tab ${mode === 'illustrate' ? 'is-active' : ''}`}
            onClick={() => setMode('illustrate')}
            title="Illustration layers"
            aria-label="Illustrate"
          >
            <Brush size={15} />
            <span className="mode-tab-label">Illustrate</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'animate'}
            className={`mode-tab ${mode === 'animate' ? 'is-active' : ''}`}
            onClick={() => setMode('animate')}
            title="Animation timeline with its own layers per frame"
            aria-label="Animate"
          >
            <Clapperboard size={15} />
            <span className="mode-tab-label">Animate</span>
            {animationReady && <span className="mode-count">{frameCount}</span>}
          </button>
        </div>
      </div>

      <div className="topbar-right">
        <div className="history-group">
          <IconButton
            tip={doc?.canUndo ? `Undo ${doc.undoLabel} (Ctrl+Z)` : 'Nothing to undo'}
            tipPos="bottom"
            disabled={!doc?.canUndo}
            onClick={() => engine.undo()}
          >
            <Undo2 size={17} />
          </IconButton>
          <IconButton
            tip={doc?.canRedo ? `Redo ${doc.redoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo'}
            tipPos="bottom"
            disabled={!doc?.canRedo}
            onClick={() => engine.redo()}
          >
            <Redo2 size={17} />
          </IconButton>
        </div>

        <div className="pop-wrap" ref={exportPop.ref}>
          <button
            type="button"
            className="btn btn-primary export-btn"
            onClick={exportPop.toggle}
            disabled={!doc}
            aria-expanded={exportPop.open}
          >
            <Download size={16} />
            <span className="export-label">Export</span>
            <ChevronDown size={14} className={`export-caret ${exportPop.open ? 'rotate-180' : ''}`} />
          </button>
          {exportPop.open && (
            <div className="popover export-menu" role="menu">
              <div className="popover-title">Export</div>
              {exportItems.slice(0, 4).map((it) => (
                <button
                  key={it.label}
                  type="button"
                  className={`menu-item ${it.disabled ? 'is-disabled' : ''}`}
                  disabled={it.disabled}
                  onClick={() => {
                    exportPop.close();
                    it.run();
                  }}
                >
                  <span className="menu-icon">{it.icon}</span>
                  <span className="menu-text">
                    <strong>{it.label}</strong>
                    <small>{it.hint}</small>
                  </span>
                </button>
              ))}
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  exportPop.close();
                  openModal({ type: 'timelapse' });
                }}
              >
                <span className="menu-icon">
                  <Play size={16} />
                </span>
                <span className="menu-text">
                  <strong>Timelapse video / GIF…</strong>
                  <small>Always recorded — preview and export at the end</small>
                </span>
              </button>
              <div className="menu-sep" />
              {exportItems.slice(5).map((it) => (
                <button
                  key={it.label}
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    exportPop.close();
                    it.run();
                  }}
                >
                  <span className="menu-icon">{it.icon}</span>
                  <span className="menu-text">
                    <strong>{it.label}</strong>
                    <small>{it.hint}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pop-wrap" ref={menuPop.ref}>
          <IconButton tip="Menu" tipPos="bottom" active={menuPop.open} onClick={menuPop.toggle} className="menu-trigger">
            <Menu size={18} />
          </IconButton>
          {menuPop.open && (
            <div className="popover file-menu" role="menu">
              <div className="popover-title">Artwork</div>
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  menuPop.close();
                  onImportImage();
                }}
              >
                <span className="menu-icon">
                  <ImagePlus size={16} />
                </span>
                <span className="menu-text">
                  <strong>Import image as layer…</strong>
                  <small>PNG, JPEG, WebP, GIF</small>
                </span>
              </button>
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  menuPop.close();
                  void saveCurrentToGallery();
                }}
              >
                <span className="menu-icon">
                  <Save size={16} />
                </span>
                <span className="menu-text">
                  <strong>Save to My Gallery</strong>
                  <small>Stored locally on this device</small>
                </span>
              </button>
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  menuPop.close();
                  openModal({ type: 'touch' });
                }}
              >
                <span className="menu-icon">
                  <Smartphone size={16} />
                </span>
                <span className="menu-text">
                  <strong>Gestures &amp; touch…</strong>
                  <small>Two-finger undo, rotation, Quick Eyedropper, palm rejection</small>
                </span>
              </button>
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  menuPop.close();
                  openModal({ type: 'updates' });
                }}
              >
                <span className="menu-icon">
                  <RefreshCw size={16} />
                </span>
                <span className="menu-text">
                  <strong>
                    Versions &amp; updates…
                    {updateReady && <span className="update-dot" aria-label="Update available" />}
                  </strong>
                  <small>v{APP_VERSION} · changelog{updateReady ? ' · update available' : ' & check for updates'}</small>
                </span>
              </button>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  menuPop.close();
                  openModal({ type: 'shortcuts' });
                }}
              >
                <span className="menu-icon">
                  <Keyboard size={16} />
                </span>
                <span className="menu-text">
                  <strong>Keyboard shortcuts</strong>
                  <small>Gestures &amp; shortcut list · Shift + /</small>
                </span>
              </button>
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  menuPop.close();
                  openModal({ type: 'about' });
                }}
              >
                <span className="menu-icon">
                  <Info size={16} />
                </span>
                <span className="menu-text">
                  <strong>About The Free 2D App</strong>
                  <small>Privacy, storage &amp; credits</small>
                </span>
              </button>
              <div className="menu-foot">
                <Kbd>Ctrl</Kbd>+<Kbd>S</Kbd> save · <Kbd>Shift</Kbd>+<Kbd>/</Kbd> shortcuts
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
