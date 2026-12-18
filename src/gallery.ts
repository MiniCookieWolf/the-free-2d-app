import type { ProjectFileData, WorkspaceMode } from './engine/types';

const DB_NAME = 'free2d-gallery';
const DB_VERSION = 1;
const ARTWORKS = 'artworks';
const JOURNALS = 'journals';

export interface GalleryArtworkMeta {
  id: string;
  title: string;
  width: number;
  height: number;
  frameCount: number;
  layerCount: number;
  mode: WorkspaceMode;
  animationInitialized: boolean;
  createdAt: number;
  updatedAt: number;
  thumbnail: string;
}

export interface GalleryArtworkRecord extends GalleryArtworkMeta {
  project: ProjectFileData;
}

export interface JournalFrame {
  blob: Blob;
  label?: string;
  workspace?: string;
  seq: number;
  ts: number;
}

export interface GalleryJournal {
  artworkId: string;
  title: string;
  width: number;
  height: number;
  updatedAt: number;
  frames: JournalFrame[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Local storage is unavailable in this browser'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ARTWORKS)) {
        db.createObjectStore(ARTWORKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(JOURNALS)) {
        db.createObjectStore(JOURNALS, { keyPath: 'artworkId' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not open the local gallery database'));
    req.onblocked = () => reject(new Error('The local gallery database is blocked by another tab'));
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Local storage transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Local storage transaction was aborted'));
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Local storage request failed'));
  });
}

export async function listArtworkMeta(): Promise<GalleryArtworkMeta[]> {
  const db = await openDb();
  const tx = db.transaction(ARTWORKS, 'readonly');
  const store = tx.objectStore(ARTWORKS);
  const all = (await reqResult(store.getAll())) as GalleryArtworkRecord[];
  await done(tx);
  return all
    .map((r) => ({
      id: r.id,
      title: r.title,
      width: r.width,
      height: r.height,
      frameCount: r.frameCount,
      layerCount: r.layerCount,
      mode: r.mode,
      animationInitialized: r.animationInitialized,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      thumbnail: r.thumbnail,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getArtwork(id: string): Promise<GalleryArtworkRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction(ARTWORKS, 'readonly');
  const rec = (await reqResult(tx.objectStore(ARTWORKS).get(id))) as GalleryArtworkRecord | undefined;
  await done(tx);
  return rec;
}

export async function putArtwork(record: GalleryArtworkRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(ARTWORKS, 'readwrite');
  tx.objectStore(ARTWORKS).put(record);
  await done(tx);
}

export async function deleteArtwork(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([ARTWORKS, JOURNALS], 'readwrite');
  tx.objectStore(ARTWORKS).delete(id);
  tx.objectStore(JOURNALS).delete(id);
  await done(tx);
}

export async function putJournal(journal: GalleryJournal): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(JOURNALS, 'readwrite');
  tx.objectStore(JOURNALS).put(journal);
  await done(tx);
}

export async function getJournal(artworkId: string): Promise<GalleryJournal | undefined> {
  const db = await openDb();
  const tx = db.transaction(JOURNALS, 'readonly');
  const rec = (await reqResult(tx.objectStore(JOURNALS).get(artworkId))) as GalleryJournal | undefined;
  await done(tx);
  return rec;
}

/** Rough usage estimate for the gallery footer. */
export async function estimateStorage(): Promise<{ usage: number; quota: number } | null> {
  try {
    if (navigator.storage?.estimate) {
      const e = await navigator.storage.estimate();
      return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
    }
  } catch {
    /* ignore */
  }
  return null;
}
