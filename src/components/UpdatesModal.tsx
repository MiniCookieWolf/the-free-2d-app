import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Info,
  Loader2,
  RefreshCw,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import { applyUpdate, checkForUpdates, promptInstall, usePwa } from '../pwa';
import { useStudio } from '../store';
import { APP_NAME, APP_VERSION, CHANGELOG } from '../version';
import { Modal } from './ui';

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function statusTitle(status: string, updateReady: boolean, applying: boolean): string {
  if (applying) return 'Installing update';
  switch (status) {
    case 'checking':
      return 'Checking for updates';
    case 'up-to-date':
      return "You're up to date";
    case 'available':
      return updateReady ? 'Update available' : 'Update';
    case 'offline':
      return "You're offline";
    case 'error':
      return "Couldn't check for updates";
    default:
      return 'Stay up to date';
  }
}

export function UpdatesModal() {
  const modal = useStudio((s) => s.modal);
  const closeModal = useStudio((s) => s.closeModal);
  const pwa = usePwa();
  if (modal?.type !== 'updates') return null;

  const { status, message, currentVersion, currentBuild, builtAt, latestVersion, latestBuild, latestReleasedAt, canInstall, installed, standalone, offline, applying, updateReady } = pwa;
  const checking = status === 'checking';
  const hasUpdate = updateReady || status === 'available';
  const latestLabel = latestVersion && latestVersion !== currentVersion ? `v${latestVersion}` : 'latest build';
  const latestLine = latestVersion
    ? `Latest on GitHub Pages: v${latestVersion}${latestReleasedAt ? ` · released ${formatDate(latestReleasedAt)}` : ''}${latestBuild ? ` · build ${latestBuild}` : ''}`
    : null;

  const statusIcon = applying ? (
    <Loader2 size={17} className="spin" />
  ) : status === 'checking' ? (
    <Loader2 size={17} className="spin" />
  ) : status === 'up-to-date' ? (
    <CheckCircle2 size={17} />
  ) : status === 'offline' ? (
    <WifiOff size={17} />
  ) : status === 'error' ? (
    <AlertTriangle size={17} />
  ) : status === 'available' ? (
    <Download size={17} />
  ) : (
    <Info size={17} />
  );

  return (
    <Modal
      title="Versions & updates"
      eyebrow="App version & changelog"
      subtitle="Install The Free 2D App, check GitHub Pages for a newer build, and browse what changed."
      onClose={closeModal}
      size="lg"
      bodyClass="updates-modal-body"
      footer={
        <>
          <div className="foot-hint updates-foot-hint">
            <span className="update-chip">{APP_NAME} v{APP_VERSION}</span>
            <span>Hosted on GitHub Pages · artworks stay local on this device</span>
          </div>
          <div className="foot-actions">
            <button type="button" className="btn btn-primary" onClick={closeModal}>
              Done
            </button>
          </div>
        </>
      }
    >
      <div className="updates-panel">
        <section className="update-current-card" aria-label="Installed version and update actions">
          <div className="update-current-main">
            <span className="update-eyebrow">Installed version</span>
            <div className="update-version-line">
              <strong>v{currentVersion}</strong>
              <span className="update-build">build {currentBuild}</span>
              {standalone || installed ? (
                <span className="update-pill update-pill-ok">
                  <CheckCircle2 size={11} /> Installed app
                </span>
              ) : (
                <span className="update-pill">Browser</span>
              )}
              {offline && (
                <span className="update-pill update-pill-warn">
                  <WifiOff size={11} /> Offline
                </span>
              )}
            </div>
            <p className="update-sub">
              Built {formatDate(builtAt)} · {standalone || installed ? 'running full-screen as an installed app' : 'running in this browser tab'}
            </p>
          </div>

          <div className="update-actions">
            <button
              type="button"
              className="btn btn-primary update-check-btn"
              onClick={() => void checkForUpdates()}
              disabled={checking || applying}
            >
              {checking ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
              {checking ? 'Checking…' : 'Check for updates'}
            </button>
            {hasUpdate && (
              <button
                type="button"
                className="btn btn-soft update-apply-btn"
                onClick={() => void applyUpdate()}
                disabled={applying}
              >
                {applying ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
                {applying ? 'Updating…' : `Update to ${latestLabel}`}
              </button>
            )}
            {canInstall && !installed && !standalone && (
              <button type="button" className="btn btn-soft update-install-btn" onClick={() => void promptInstall()}>
                <Download size={15} />
                Install app
              </button>
            )}
          </div>
        </section>

        <div className={`update-status update-status-${status} ${hasUpdate ? 'is-available' : ''}`} role="status" aria-live="polite">
          <span className="update-status-icon">{statusIcon}</span>
          <div className="update-status-text">
            <strong>{statusTitle(status, updateReady, applying)}</strong>
            <span>{message}</span>
            {hasUpdate && latestLine && !applying && <small>{latestLine}</small>}
          </div>
        </div>

        {!standalone && !installed && (
          <div className="update-install-hint">
            <Smartphone size={16} />
            <span>
              <strong>Use it on your Android tablet:</strong> open the app in Chrome, tap the menu (⋮) and choose <b>Add to Home screen</b> / <b>Install app</b>. It opens
              full-screen like a native app and works offline after the first load.
            </span>
          </div>
        )}

        <section className="update-changelog" aria-label="Version history and changelog">
          <div className="update-section-head">
            <h4>Version history & changelog</h4>
            <span>{CHANGELOG.length} releases</span>
          </div>
          {CHANGELOG.map((entry) => {
            const isCurrent = entry.version === currentVersion;
            const isLatest = !isCurrent && latestVersion === entry.version;
            return (
              <article key={entry.version} className={`changelog-entry ${isCurrent ? 'is-current' : ''}`}>
                <div className="changelog-head">
                  <div className="changelog-title-line">
                    <strong>v{entry.version}</strong>
                    <span className="changelog-title">{entry.title}</span>
                  </div>
                  <div className="changelog-meta">
                    <span>{formatDate(entry.date)}</span>
                    {isCurrent && <span className="changelog-badge is-current">Installed</span>}
                    {isLatest && <span className="changelog-badge is-latest">Available</span>}
                  </div>
                </div>
                <ul>
                  {entry.changes.map((change, i) => (
                    <li key={i}>{change}</li>
                  ))}
                </ul>
              </article>
            );
          })}
        </section>
      </div>
    </Modal>
  );
}
