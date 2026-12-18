import { engine } from './engineInstance';
import { useStudio, type LaunchAction } from './store';
import {
  deleteArtwork,
  getArtwork,
  getJournal,
  listArtworkMeta,
  putArtwork,
  putJournal,
  type GalleryArtworkMeta,
  type GalleryArtworkRecord,
  type GalleryJournal,
  type JournalFrame,
} from './gallery';
import { blobToDataUrl, decodeBlob, downloadBlob, safeFilename } from './engine/exporters';
import {
  clamp,
  makeCanvas,
  uid,
  type NewProjectOptions,
  type ProjectFileData,
  type ProjectTimelapseFrame,
  type WorkspaceMode,
} from './engine/types';

const AUTOSAVE_DELAY = 1600;
const JOURNAL_DELAY = 450;

let activeId: string | null = null;
let activeCreatedAt = 0;
let docDirty = false;
let tlDirty = false;
let autosaveTimer: number | null = null;
let journalTimer: number | null = null;
let savingProject: Promise<void> | null = null;
let savingJournal: Promise<void> | null = null;
let saveErrorShown = false;

/* ------------------------------------------------------------------ */
/*  Active artwork identity                                            */
/* ------------------------------------------------------------------ */

export function beginNewArtworkIdentity() {
  clearTimers();
  activeId = uid('art');
  activeCreatedAt = Date.now();
  docDirty = false;
  tlDirty = false;
  saveErrorShown = false;
}

export function adoptArtworkIdentity(id: string, createdAt: number) {
  clearTimers();
  activeId = id;
  activeCreatedAt = createdAt || Date.now();
  docDirty = false;
  tlDirty = false;
  saveErrorShown = false;
}

export function clearActiveArtworkIdentity() {
  clearTimers();
  activeId = null;
  activeCreatedAt = 0;
  docDirty = false;
  tlDirty = false;
}

function clearTimers() {
  if (autosaveTimer != null) {
    window.clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  if (journalTimer != null) {
    window.clearTimeout(journalTimer);
    journalTimer = null;
  }
}

export function getActiveArtworkId(): string | null {
  return activeId;
}

/* ------------------------------------------------------------------ */
/*  Engine change hooks (called from bridge callbacks)                 */
/* ------------------------------------------------------------------ */

export function onEngineDocChanged() {
  if (!activeId) return;
  docDirty = true;
  if (autosaveTimer != null) window.clearTimeout(autosaveTimer);
  autosaveTimer = window.setTimeout(() => {
    autosaveTimer = null;
    void flushAutosave();
  }, AUTOSAVE_DELAY);
}

export function onEngineTimelapseChanged() {
  if (!activeId) return;
  tlDirty = true;
  scheduleJournalSave(JOURNAL_DELAY);
}

function scheduleJournalSave(delay: number) {
  if (journalTimer != null) window.clearTimeout(journalTimer);
  journalTimer = window.setTimeout(() => {
    journalTimer = null;
    void flushJournal();
  }, delay);
}

/* ------------------------------------------------------------------ */
/*  Autosave: project + independent recovery journal                   */
/* ------------------------------------------------------------------ */

function buildJournal(id: string): GalleryJournal {
  const frames: JournalFrame[] = engine.getTimelapseFrames().map((f) => ({
    blob: f.blob,
    label: f.label,
    workspace: f.workspace,
    seq: f.seq,
    ts: f.ts,
  }));
  return {
    artworkId: id,
    title: engine.title,
    width: engine.width,
    height: engine.height,
    updatedAt: Date.now(),
    frames,
  };
}

async function flushJournal(): Promise<void> {
  if (journalTimer != null) {
    window.clearTimeout(journalTimer);
    journalTimer = null;
  }
  if (savingJournal) await savingJournal.catch(() => {});
  if (!activeId || !tlDirty) return;
  if (useStudio.getState().busy) {
    scheduleJournalSave(JOURNAL_DELAY);
    return;
  }
  const id = activeId;
  tlDirty = false;
  const p = (async () => {
    await putJournal(buildJournal(id));
  })();
  savingJournal = p;
  try {
    await p;
  } catch (err) {
    console.error('[gallery] journal save failed', err);
    tlDirty = true;
    noteSaveError();
  } finally {
    if (savingJournal === p) savingJournal = null;
  }
}

async function flushAutosave(force = false): Promise<void> {
  if (autosaveTimer != null) {
    window.clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  if (savingProject) await savingProject.catch(() => {});
  if (!activeId) return;
  if (!docDirty && !force) return;
  const state = useStudio.getState();
  if (state.busy) {
    // Do not compete with an export/import that is already rendering the engine.
    if (!force) {
      autosaveTimer = window.setTimeout(() => {
        autosaveTimer = null;
        void flushAutosave();
      }, AUTOSAVE_DELAY);
    }
    return;
  }
  if (force) docDirty = true;
  docDirty = false;
  const id = activeId;
  const created = activeCreatedAt;
  const p = (async () => {
    const project = await engine.serializeProject();
    const thumbnail = engine.getGalleryThumbnail();
    const frameCount = project.animationInitialized
      ? project.layerTimeline
        ? project.layerTimeline.frameCount
        : project.frames.length
      : 0;
    const record: GalleryArtworkRecord = {
      id,
      title: project.title,
      width: project.width,
      height: project.height,
      frameCount,
      layerCount: project.illustration.layers.length,
      mode: project.mode,
      animationInitialized: project.animationInitialized,
      createdAt: created,
      updatedAt: Date.now(),
      thumbnail,
      project,
    };
    await putArtwork(record);
    // The fresh project already embeds the current timelapse; refresh the
    // independent recovery journal as well.
    tlDirty = true;
    scheduleJournalSave(120);
  })();
  savingProject = p;
  try {
    await p;
  } catch (err) {
    console.error('[gallery] autosave failed', err);
    docDirty = true;
    noteSaveError();
  } finally {
    if (savingProject === p) savingProject = null;
    if (docDirty && activeId && !useStudio.getState().busy) {
      autosaveTimer = window.setTimeout(() => {
        autosaveTimer = null;
        void flushAutosave();
      }, AUTOSAVE_DELAY * 2);
    }
  }
}

function noteSaveError() {
  if (saveErrorShown) return;
  saveErrorShown = true;
  useStudio.getState().pushToast('Local storage could not be updated. Download a .f2d backup from Export to protect your work.', 'error');
}

/** Wait for all pending saves so leaving the studio never loses work. */
export async function flushWorkspacePersistence(force = false): Promise<void> {
  clearTimers();
  if (savingProject) await savingProject.catch(() => {});
  if (savingJournal) await savingJournal.catch(() => {});
  if (docDirty || force) await flushAutosave(force);
  if (savingProject) await savingProject.catch(() => {});
  if (savingJournal) await savingJournal.catch(() => {});
  if (tlDirty) await flushJournal();
  if (savingJournal) await savingJournal.catch(() => {});
}

/** Ctrl+S: save the current artwork into My Gallery immediately. */
export async function saveCurrentToGallery() {
  if (!activeId) return;
  await flushWorkspacePersistence(true);
  if (useStudio.getState().toasts.every((t) => !/could not/i.test(t.message))) {
    useStudio.getState().pushToast('Saved to My Gallery.', 'success');
  }
}

/** Flush everything and return to the gallery screen. */
export async function leaveStudioToGallery() {
  if (activeId) {
    try {
      await flushWorkspacePersistence(false);
    } catch (err) {
      console.error('[gallery] flush before leaving failed', err);
    }
  }
  clearActiveArtworkIdentity();
  useStudio.setState({
    screen: 'gallery',
    launch: null,
    modal: null,
    ready: false,
    playback: { playing: false, frameIndex: null },
    busy: null,
  });
}

/* ------------------------------------------------------------------ */
/*  Recovery from the timelapse journal                                */
/* ------------------------------------------------------------------ */

const RECOVERY_ONION = {
  enabled: true,
  count: 1,
  opacity: 0.35,
  showPast: true,
  showFuture: true,
  pastColor: '#ff5d7a',
  futureColor: '#39dcc8',
};

/**
 * Rebuild a usable artwork from the independent timelapse journal when the
 * main project record cannot be decoded. Uses the newest decodable capture as
 * the visible layer and keeps every valid journal frame as timelapse history.
 */
export async function recoverArtworkFromJournal(record: GalleryArtworkRecord): Promise<ProjectFileData | null> {
  let journal: GalleryJournal | undefined;
  try {
    journal = await getJournal(record.id);
  } catch (err) {
    console.warn('[recovery] journal unavailable', err);
  }
  const rawFrames = journal && Array.isArray(journal.frames) ? journal.frames.slice() : [];
  if (!rawFrames.length) return null;

  const valid: { blob: Blob; label?: string; workspace?: string; seq: number }[] = [];
  for (let i = 0; i < rawFrames.length; i++) {
    const f = rawFrames[i];
    if (!f || !(f.blob instanceof Blob) || f.blob.size === 0) continue;
    try {
      const img = await decodeBlob(f.blob);
      const w = 'width' in img ? img.width : 0;
      const h = 'height' in img ? img.height : 0;
      if ('close' in img && typeof (img as ImageBitmap).close === 'function') (img as ImageBitmap).close();
      if (!w || !h) continue;
      valid.push({
        blob: f.blob,
        label: f.label,
        workspace: f.workspace,
        seq: typeof f.seq === 'number' ? f.seq : i + 1,
      });
    } catch {
      /* skip corrupt journal frame; older captures may still be intact */
    }
  }
  if (!valid.length) return null;
  valid.sort((a, b) => a.seq - b.seq);

  // Newest valid capture supplies the recovered canvas.
  let baseImg: ImageBitmap | HTMLImageElement | null = null;
  for (let i = valid.length - 1; i >= 0; i--) {
    try {
      baseImg = await decodeBlob(valid[i].blob);
      break;
    } catch {
      /* try an older capture */
    }
  }
  if (!baseImg) return null;
  const w = clamp(('width' in baseImg ? baseImg.width : 1280) || 1280, 16, 4096);
  const h = clamp(('height' in baseImg ? baseImg.height : 800) || 800, 16, 4096);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(baseImg, 0, 0, w, h);
  if ('close' in baseImg && typeof (baseImg as ImageBitmap).close === 'function') {
    try {
      (baseImg as ImageBitmap).close();
    } catch {
      /* ignore */
    }
  }
  const png = canvas.toDataURL('image/png');

  const tlFrames: ProjectTimelapseFrame[] = [];
  for (const f of valid.slice(-360)) {
    try {
      tlFrames.push({
        webp: await blobToDataUrl(f.blob),
        label: f.label,
        workspace: f.workspace,
        seq: f.seq,
      });
    } catch {
      /* skip unreadable frame */
    }
  }

  const title = `${(record.title || journal?.title || 'Untitled').slice(0, 70)} (Recovered)`;
  return {
    format: 'the-free-2d-app',
    version: 2,
    title,
    width: w,
    height: h,
    fps: 12,
    playMode: 'loop',
    onion: { ...RECOVERY_ONION },
    mode: 'illustrate',
    animationInitialized: false,
    activeFrameIndex: 0,
    illustration: {
      layers: [
        {
          name: 'Recovered capture',
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          locked: false,
          alphaLock: false,
          clipping: false,
          png,
        },
      ],
      activeLayerIndex: 0,
    },
    frames: [],
    timelapse: { fps: 10, frames: tlFrames },
  };
}

/** Load a gallery record; if its project payload is corrupt, fall back to the journal. */
export async function loadGalleryRecordWithRecovery(record: GalleryArtworkRecord): Promise<'ok' | 'recovered' | 'failed'> {
  try {
    await engine.loadProjectData(record.project);
    return 'ok';
  } catch (err) {
    console.warn('[gallery] project data damaged, attempting timelapse recovery', err);
  }
  try {
    const recovered = await recoverArtworkFromJournal(record);
    if (!recovered) return 'failed';
    await engine.loadProjectData(recovered);
    useStudio.getState().pushToast('Project data was damaged — recovered from the timelapse journal.', 'success');
    return 'recovered';
  } catch (err) {
    console.error('[gallery] recovery failed', err);
    return 'failed';
  }
}

/* ------------------------------------------------------------------ */
/*  Gallery launch helpers                                             */
/* ------------------------------------------------------------------ */

export function launchNewArtwork(options: NewProjectOptions) {
  const mode: WorkspaceMode = options.mode === 'animate' ? 'animate' : 'illustrate';
  useStudio.setState({
    screen: 'studio',
    mode,
    activeTool: 'brush',
    launch: { kind: 'new', options },
    modal: null,
    ready: false,
    playback: { playing: false, frameIndex: null },
  });
}

export function launchDemo() {
  useStudio.setState({
    screen: 'studio',
    mode: 'animate',
    activeTool: 'brush',
    launch: { kind: 'demo' },
    modal: null,
    ready: false,
    playback: { playing: false, frameIndex: null },
  });
}

export async function openArtworkFromGallery(id: string, openTimelapse = false) {
  try {
    const record = await getArtwork(id);
    if (!record) {
      useStudio.getState().pushToast('That artwork could not be found in local storage.', 'error');
      return;
    }
    const launch: LaunchAction = { kind: 'open', record, openTimelapse };
    useStudio.setState({
      screen: 'studio',
      mode: record.mode === 'animate' && record.animationInitialized ? 'animate' : 'illustrate',
      activeTool: 'brush',
      launch,
      modal: null,
      ready: false,
      playback: { playing: false, frameIndex: null },
    });
  } catch (err) {
    console.error(err);
    useStudio.getState().pushToast('Could not open that artwork from local storage.', 'error');
  }
}

export async function openProjectFileFromGallery(file: File) {
  try {
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      throw new Error('Not a valid project file');
    }
    const d = data as { format?: string; version?: number; mode?: string; frames?: unknown[] };
    if (!d || d.format !== 'the-free-2d-app' || (d.version !== 1 && d.version !== 2)) {
      throw new Error('Not a The Free 2D App project');
    }
    const animate = d.mode === 'animate' || (d.version === 1 && Array.isArray(d.frames) && d.frames.length > 1);
    useStudio.setState({
      screen: 'studio',
      mode: animate ? 'animate' : 'illustrate',
      activeTool: 'brush',
      launch: { kind: 'fileData', project: data, name: file.name },
      modal: null,
      ready: false,
      playback: { playing: false, frameIndex: null },
    });
  } catch (err) {
    useStudio.getState().pushToast(
      `Could not open that file: ${err instanceof Error ? err.message : 'invalid project'}`,
      'error',
    );
  }
}

export async function refreshGalleryList(): Promise<GalleryArtworkMeta[]> {
  try {
    return await listArtworkMeta();
  } catch (err) {
    console.error(err);
    useStudio.getState().pushToast('Local gallery storage is unavailable in this browser.', 'error');
    return [];
  }
}

export async function deleteGalleryArtwork(id: string) {
  try {
    await deleteArtwork(id);
  } catch (err) {
    console.error(err);
    useStudio.getState().pushToast('Could not delete that artwork.', 'error');
  }
}

export async function renameGalleryArtwork(id: string, newTitle: string) {
  const title = newTitle.trim().slice(0, 64) || 'Untitled';
  try {
    const rec = await getArtwork(id);
    if (!rec) return;
    rec.title = title;
    rec.project.title = title;
    rec.updatedAt = Date.now();
    await putArtwork(rec);
  } catch (err) {
    console.error(err);
    useStudio.getState().pushToast('Could not rename that artwork.', 'error');
  }
}

export async function downloadGalleryRecord(record: GalleryArtworkRecord) {
  try {
    const blob = new Blob([JSON.stringify(record.project)], { type: 'application/json' });
    downloadBlob(blob, `${safeFilename(record.title)}.f2d`);
    useStudio.getState().pushToast(`Downloaded ${safeFilename(record.title)}.f2d`, 'success');
  } catch (err) {
    console.error(err);
    useStudio.getState().pushToast('Could not download that project.', 'error');
  }
}

export async function exportGalleryTimelapse(id: string) {
  // Opens the artwork and brings up Timelapse Studio, where video/GIF export lives.
  await openArtworkFromGallery(id, true);
}
