import { create } from 'zustand';
import { APP_BUILD, APP_BUILD_DATE, APP_VERSION } from './version';

export type UpdateStatus = 'idle' | 'checking' | 'up-to-date' | 'available' | 'offline' | 'error';

export interface PwaState {
  status: UpdateStatus;
  message: string;
  currentVersion: string;
  currentBuild: string;
  builtAt: string;
  latestVersion: string | null;
  latestBuild: string | null;
  latestReleasedAt: string | null;
  canInstall: boolean;
  installed: boolean;
  standalone: boolean;
  offline: boolean;
  applying: boolean;
  updateReady: boolean;
  lastCheckedAt: number | null;
}

interface RemoteVersion {
  name?: string;
  version?: string;
  build?: string;
  releasedAt?: string;
  builtAt?: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

const startOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

export const usePwa = create<PwaState>(() => ({
  status: 'idle',
  message: 'Check for a newer build published on GitHub Pages. Your artworks stay on this device.',
  currentVersion: APP_VERSION,
  currentBuild: APP_BUILD,
  builtAt: APP_BUILD_DATE,
  latestVersion: null,
  latestBuild: null,
  latestReleasedAt: null,
  canInstall: false,
  installed: false,
  standalone: false,
  offline: !startOnline,
  applying: false,
  updateReady: false,
  lastCheckedAt: null,
}));

let initialized = false;
let registration: ServiceWorkerRegistration | null = null;
let waitingWorker: ServiceWorker | null = null;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let reloading = false;
const trackedWorkers = new WeakSet<ServiceWorker>();

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function markWaiting(worker: ServiceWorker) {
  waitingWorker = worker;
  const s = usePwa.getState();
  const hasDetails = s.status === 'available' && !!s.latestVersion;
  usePwa.setState({
    updateReady: true,
    status: s.status === 'checking' ? 'checking' : 'available',
    message: hasDetails ? s.message : 'A new version is ready to install.',
  });
}

function trackInstalling(worker: ServiceWorker | null) {
  if (!worker || trackedWorkers.has(worker)) return;
  trackedWorkers.add(worker);
  const inspect = () => {
    if (worker.state === 'installed') {
      // Only an update (not the very first install) has an existing controller.
      if (navigator.serviceWorker.controller) markWaiting(worker);
    } else if (worker.state === 'redundant' && waitingWorker === worker) {
      waitingWorker = null;
      if (!registration?.waiting) {
        usePwa.setState((s) => (s.applying ? {} : { updateReady: false }));
      }
    }
  };
  worker.addEventListener('statechange', inspect);
  inspect();
}

async function registerServiceWorker() {
  try {
    const swUrl = new URL('sw.js', document.baseURI);
    const scope = new URL('./', document.baseURI).href;
    const reg = await navigator.serviceWorker.register(swUrl, { scope });
    registration = reg;
    trackInstalling(reg.installing);
    if (reg.waiting) markWaiting(reg.waiting);
    reg.addEventListener('updatefound', () => trackInstalling(reg.installing));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!reloading) return;
      reloading = false;
      window.location.reload();
    });
  } catch (err) {
    console.warn('[pwa] service worker registration failed', err);
  }
}

/** Wire install prompt, online/offline listeners and service-worker update detection. Call once at startup. */
export function initPwa(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  const mql = window.matchMedia ? window.matchMedia('(display-mode: standalone)') : null;
  const isStandalone = () => !!mql?.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const standalone = isStandalone();
  usePwa.setState({
    standalone,
    installed: standalone,
    offline: !navigator.onLine,
    currentVersion: APP_VERSION,
    currentBuild: APP_BUILD,
    builtAt: APP_BUILD_DATE,
  });

  window.addEventListener('online', () => usePwa.setState({ offline: false }));
  window.addEventListener('offline', () => usePwa.setState({ offline: true }));
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    usePwa.setState({ canInstall: true });
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    usePwa.setState({ canInstall: false, installed: true });
  });

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    void registerServiceWorker();
  }
}

async function waitForWaitingWorker(reg: ServiceWorkerRegistration, timeoutMs: number): Promise<ServiceWorker | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (reg.waiting) return reg.waiting;
    if (waitingWorker) return waitingWorker;
    if (!reg.installing && Date.now() - start > 700) return null;
    await sleep(120);
  }
  return reg.waiting ?? waitingWorker ?? null;
}

/**
 * Ask GitHub Pages for the newest version.json, trigger a service-worker update
 * check and report whether a newer build is available.
 */
export async function checkForUpdates(): Promise<void> {
  const before = usePwa.getState();
  if (before.applying) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (waitingWorker || registration?.waiting) {
      usePwa.setState({ status: 'available', updateReady: true, message: 'A new version is ready to install. Reconnect and tap Update now.' });
    } else {
      usePwa.setState({
        status: 'offline',
        offline: true,
        lastCheckedAt: Date.now(),
        message: "You're offline. Connect to the internet and check again.",
      });
    }
    return;
  }

  usePwa.setState({ status: 'checking', offline: false, message: 'Checking GitHub Pages for a newer build…' });

  let remote: RemoteVersion | null = null;
  try {
    const res = await fetch(`${new URL('version.json', document.baseURI).href}?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (res.ok) {
      const data = (await res.json()) as RemoteVersion;
      if (data && typeof data.version === 'string' && typeof data.build === 'string') remote = data;
    }
  } catch {
    /* handled below */
  }

  if (registration) {
    try {
      await registration.update();
      trackInstalling(registration.installing);
    } catch {
      /* offline or server error — the version.json result below still tells the story */
    }
  }

  const cur = usePwa.getState();
  const remoteDiffers = !!remote && (remote.build !== cur.currentBuild || remote.version !== cur.currentVersion);
  if (remoteDiffers && registration) {
    // registration.update() resolves once the check completes; give the new SW a
    // moment to finish installing so "Update now" can activate it immediately.
    const worker = await waitForWaitingWorker(registration, 4500).catch(() => null);
    if (worker) waitingWorker = worker;
  }

  const latestVersion = remote?.version ?? cur.latestVersion ?? null;
  const latestBuild = remote?.build ?? cur.latestBuild ?? null;
  const latestReleasedAt = remote?.releasedAt ?? cur.latestReleasedAt ?? null;

  if (waitingWorker || registration?.waiting || remoteDiffers) {
    const sameVersion = !!remote && remote.version === cur.currentVersion;
    usePwa.setState({
      status: 'available',
      updateReady: true,
      latestVersion,
      latestBuild,
      latestReleasedAt,
      lastCheckedAt: Date.now(),
      message: remoteDiffers
        ? sameVersion
          ? `A newer build of version ${cur.currentVersion} is available — you're on build ${cur.currentBuild}.`
          : `Version ${remote?.version ?? ''} is available — you're on ${cur.currentVersion}.`
        : 'A newer build is ready to install.',
    });
    return;
  }

  if (remote) {
    usePwa.setState({
      status: 'up-to-date',
      updateReady: false,
      latestVersion: remote.version ?? cur.currentVersion,
      latestBuild: remote.build ?? cur.currentBuild,
      latestReleasedAt: remote.releasedAt ?? cur.latestReleasedAt,
      lastCheckedAt: Date.now(),
      message: `You're up to date on version ${cur.currentVersion}.`,
    });
    return;
  }

  if (!navigator.onLine) {
    usePwa.setState({
      status: 'offline',
      offline: true,
      lastCheckedAt: Date.now(),
      message: "You're offline. Connect to the internet and check again.",
    });
    return;
  }

  usePwa.setState({
    status: 'error',
    lastCheckedAt: Date.now(),
    message: "Couldn't reach the update server. Check your connection and try again.",
  });
}

/**
 * Apply an available update: activate the waiting service worker (which takes
 * control and reloads the page) or, if the worker is not waiting yet, reload
 * through the network-first navigation handler.
 */
export async function applyUpdate(): Promise<void> {
  if (usePwa.getState().applying) return;
  usePwa.setState({ applying: true, status: 'available', message: 'Installing the update and reloading…' });
  let worker = waitingWorker ?? registration?.waiting ?? null;
  if (!worker && registration?.installing) {
    worker = await waitForWaitingWorker(registration, 6000);
  }
  reloading = true;
  if (worker) {
    try {
      worker.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      /* ignore postMessage failure — fallback reload below */
    }
    window.setTimeout(() => {
      if (reloading) {
        reloading = false;
        window.location.reload();
      }
    }, 3500);
    return;
  }
  window.setTimeout(() => window.location.reload(), 350);
}

/** Show the browser's install prompt when available (Chrome/Edge on Android & desktop). */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const prompt = deferredPrompt;
  if (!prompt) return 'unavailable';
  deferredPrompt = null;
  usePwa.setState({ canInstall: false });
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice?.outcome === 'accepted') {
      usePwa.setState({ installed: true });
      return 'accepted';
    }
    return 'dismissed';
  } catch {
    return 'dismissed';
  }
}

/** Ask the browser whether the app is currently installable (for tests/diagnostics). */
export function isPwaInitialized(): boolean {
  return initialized;
}
