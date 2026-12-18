import {
  Download,
  Ellipsis,
  Film,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteGalleryArtwork,
  downloadGalleryRecord,
  exportGalleryTimelapse,
  launchDemo,
  openArtworkFromGallery,
  openProjectFileFromGallery,
  refreshGalleryList,
  renameGalleryArtwork,
} from '../galleryService';
import { getArtwork, type GalleryArtworkMeta } from '../gallery';
import { usePopover } from '../hooks';
import { usePwa } from '../pwa';
import { useStudio } from '../store';
import { APP_VERSION } from '../version';
import { BrandMark } from './Logo';
import { Modal } from './ui';

function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function ArtworkCard({
  art,
  onOpen,
  onTimelapse,
  onDownload,
  onRename,
  onDelete,
  busy,
}: {
  art: GalleryArtworkMeta;
  onOpen: () => void;
  onTimelapse: () => void;
  onDownload: () => void;
  onRename: () => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const menu = usePopover<HTMLDivElement>();
  const isAnimation = art.animationInitialized;
  const meta = isAnimation
    ? `${art.width} × ${art.height} · ${art.frameCount} frame${art.frameCount === 1 ? '' : 's'}`
    : `${art.width} × ${art.height} · ${art.layerCount} layer${art.layerCount === 1 ? '' : 's'}`;
  return (
    <article className={`art-card ${busy ? 'is-busy' : ''}`}>
      <button type="button" className="art-thumb" onClick={onOpen} title={`Open ${art.title}`} disabled={busy}>
        {art.thumbnail ? <img src={art.thumbnail} alt="" draggable={false} /> : <ImageIcon size={28} />}
        {isAnimation && (
          <span className="art-badge">
            <Film size={11} />
            Animation
          </span>
        )}
        {busy && <span className="art-opening">Opening…</span>}
      </button>

      <div className="art-info">
        <div className="art-title-row">
          <button type="button" className="art-title" onClick={onOpen} title={art.title} disabled={busy}>
            {art.title}
          </button>
          <div className="pop-wrap" ref={menu.ref}>
            <button
              type="button"
              className="art-menu-btn"
              onClick={menu.toggle}
              aria-label={`Options for ${art.title}`}
              title="Artwork options"
            >
              <Ellipsis size={17} />
            </button>
            {menu.open && (
              <div className="popover art-menu">
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    menu.close();
                    onOpen();
                  }}
                >
                  <span className="menu-icon">
                    <Play size={15} />
                  </span>
                  <span className="menu-text">
                    <strong>Open</strong>
                  </span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    menu.close();
                    onTimelapse();
                  }}
                >
                  <span className="menu-icon">
                    <Film size={15} />
                  </span>
                  <span className="menu-text">
                    <strong>Timelapse…</strong>
                    <small>Preview & export the speedpaint</small>
                  </span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    menu.close();
                    onDownload();
                  }}
                >
                  <span className="menu-icon">
                    <Download size={15} />
                  </span>
                  <span className="menu-text">
                    <strong>Download .f2d</strong>
                    <small>Save a project file to this device</small>
                  </span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    menu.close();
                    onRename();
                  }}
                >
                  <span className="menu-icon">
                    <Pencil size={15} />
                  </span>
                  <span className="menu-text">
                    <strong>Rename</strong>
                  </span>
                </button>
                <div className="menu-sep" />
                <button
                  type="button"
                  className="menu-item art-menu-danger"
                  onClick={() => {
                    menu.close();
                    onDelete();
                  }}
                >
                  <span className="menu-icon">
                    <Trash2 size={15} />
                  </span>
                  <span className="menu-text">
                    <strong>Delete</strong>
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="art-meta">{meta}</div>
        <div className="art-date">Edited {timeAgo(art.updatedAt)}</div>
      </div>
    </article>
  );
}

export function Gallery() {
  const [artworks, setArtworks] = useState<GalleryArtworkMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<GalleryArtworkMeta | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<GalleryArtworkMeta | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const openModal = useStudio((s) => s.openModal);
  const updateReady = usePwa((s) => s.updateReady);

  const reload = useCallback(async () => {
    const list = await refreshGalleryList();
    setArtworks(list);
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const openArtwork = async (id: string, timelapse = false) => {
    if (openingId) return;
    setOpeningId(id);
    try {
      await openArtworkFromGallery(id, timelapse);
    } finally {
      // If navigation happened the gallery unmounts; this only matters on error.
      setOpeningId((cur) => (cur === id ? null : cur));
    }
  };

  const handleOpenFile = async (file: File | undefined) => {
    if (!file) return;
    await openProjectFileFromGallery(file);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    await deleteGalleryArtwork(id);
    await reload();
  };

  const confirmRename = async () => {
    if (!renameTarget) return;
    const id = renameTarget.id;
    const name = renameValue;
    setRenameTarget(null);
    await renameGalleryArtwork(id, name);
    await reload();
  };

  return (
    <div className="gallery-shell">
      <header className="gallery-header">
        <BrandMark />
        <div className="gallery-header-actions">
          <button
            type="button"
            className="btn btn-soft gallery-updates-btn"
            onClick={() => openModal({ type: 'updates' })}
            title="Versions, changelog & app updates"
          >
            <RefreshCw size={15} />
            <span className="btn-label btn-label-version">v{APP_VERSION}</span>
            {updateReady && <span className="update-dot" aria-label="Update available" title="Update available" />}
          </button>
          <button type="button" className="btn btn-soft" onClick={() => fileRef.current?.click()}>
            <FolderOpen size={16} />
            <span className="btn-label btn-label-open">Open File</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={() => openModal({ type: 'new' })}>
            <Plus size={17} />
            <span className="btn-label btn-label-new">New Artwork</span>
          </button>
        </div>
      </header>

      <main className={`gallery-main ${artworks.length === 0 && !loading ? 'is-empty' : ''}`}>
        {loading ? (
          <div className="gallery-loading">
            <span className="boot-spinner" />
            <span>Loading your gallery…</span>
          </div>
        ) : artworks.length === 0 ? (
          <section className="gallery-empty">
            <div className="gallery-empty-art" aria-hidden="true">
              <span className="empty-card empty-card-back" />
              <span className="empty-card empty-card-mid" />
              <span className="empty-card empty-card-front">
                <ImageIcon size={34} />
              </span>
            </div>
            <h1>Your gallery is empty</h1>
            <p>
              Create a new artwork or open a <strong>.f2d</strong> project saved on this device. Everything you make is stored locally in
              this browser.
            </p>
            <div className="gallery-empty-actions">
              <button type="button" className="btn btn-primary btn-large" onClick={() => openModal({ type: 'new' })}>
                <Plus size={18} />
                <span>New Artwork</span>
              </button>
              <button type="button" className="btn btn-soft btn-large" onClick={() => fileRef.current?.click()}>
                <FolderOpen size={17} />
                <span>Open File</span>
              </button>
            </div>
            <button type="button" className="gallery-demo-link" onClick={launchDemo}>
              <Sparkles size={14} />
              Or open the demo artwork
            </button>
          </section>
        ) : (
          <>
            <div className="gallery-title-row">
              <div>
                <h1>My Gallery</h1>
                <p>
                  {artworks.length} artwork{artworks.length === 1 ? '' : 's'} · saved locally on this device
                </p>
              </div>
              <button type="button" className="gallery-demo-chip" onClick={launchDemo} title="Open a ready-made animation and illustration demo">
                <Sparkles size={14} />
                Demo artwork
              </button>
            </div>
            <div className="art-grid">
              {artworks.map((art) => (
                <ArtworkCard
                  key={art.id}
                  art={art}
                  busy={openingId === art.id}
                  onOpen={() => void openArtwork(art.id)}
                  onTimelapse={() => void openArtwork(art.id, true)}
                  onDownload={() => void (async () => {
                    const rec = await getArtwork(art.id);
                    if (rec) await downloadGalleryRecord(rec);
                  })()}
                  onRename={() => {
                    setRenameValue(art.title);
                    setRenameTarget(art);
                  }}
                  onDelete={() => setDeleteTarget(art)}
                />
              ))}
              <button type="button" className="art-add-card" onClick={() => openModal({ type: 'new' })}>
                <span className="art-add-icon">
                  <Plus size={22} />
                </span>
                <span>New Artwork</span>
              </button>
            </div>
          </>
        )}
      </main>

      <footer className="gallery-footer">
        <span className="gallery-footer-item">
          <HardDrive size={13} />
          Stored locally in this browser
        </span>
        <span className="gallery-footer-item gallery-footer-dim">
          <FolderOpen size={13} />
          Open .f2d files from this device
        </span>
      </footer>

      <input
        ref={fileRef}
        type="file"
        accept=".f2d,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          void handleOpenFile(f);
        }}
      />

      {renameTarget && (
        <Modal
          title="Rename artwork"
          eyebrow="My Gallery"
          onClose={() => setRenameTarget(null)}
          size="sm"
          footer={
            <>
              <div className="foot-hint" />
              <div className="foot-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setRenameTarget(null)}>
                  Cancel
                </button>
                <button type="button" className="btn btn-primary" onClick={() => void confirmRename()}>
                  Rename
                </button>
              </div>
            </>
          }
        >
          <label className="form-block">
            <span className="field-label">Artwork name</span>
            <input
              className="text-input"
              autoFocus
              maxLength={64}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void confirmRename();
              }}
            />
          </label>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          title="Delete artwork?"
          eyebrow="My Gallery"
          onClose={() => setDeleteTarget(null)}
          size="sm"
          footer={
            <>
              <div className="foot-hint" />
              <div className="foot-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setDeleteTarget(null)}>
                  Cancel
                </button>
                <button type="button" className="btn btn-danger" onClick={() => void confirmDelete()}>
                  <Trash2 size={15} />
                  Delete
                </button>
              </div>
            </>
          }
        >
          <p className="confirm-text">
            <strong>{deleteTarget.title}</strong> and its timelapse journal will be removed from this device. This cannot be undone.
          </p>
        </Modal>
      )}
    </div>
  );
}
