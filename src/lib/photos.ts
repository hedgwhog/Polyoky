/**
 * Group photos are saved in this browser (IndexedDB) until you delete them.
 * They never leave the computer, except when you download them.
 */
import { zipSync } from 'fflate';

export interface Photo {
  id: string;
  /** JPEG data URL. */
  url: string;
  takenAt: number;
}

const DB_NAME = 'polyoky';
const STORE = 'photos';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = action(db.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadPhotos(): Promise<Photo[]> {
  try {
    const photos = await run<Photo[]>('readonly', (store) => store.getAll());
    return photos.sort((a, b) => a.takenAt - b.takenAt);
  } catch {
    return [];
  }
}

export async function savePhoto(photo: Photo): Promise<void> {
  await run('readwrite', (store) => store.put(photo)).catch(() => undefined);
}

export async function deletePhoto(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id)).catch(() => undefined);
}

export async function deleteAllPhotos(): Promise<void> {
  await run('readwrite', (store) => store.clear()).catch(() => undefined);
}

/* ---------- Downloads ---------- */

function stamp(time: number): string {
  const d = new Date(time);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

export function photoFileName(photo: Photo): string {
  return `polyoky_${stamp(photo.takenAt)}.jpg`;
}

function dataUrlBytes(url: string): Uint8Array {
  const binary = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function saveFile(href: string, name: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function downloadPhoto(photo: Photo): void {
  saveFile(photo.url, photoFileName(photo));
}

/** All photos in one zip file. */
export function downloadZip(photos: Photo[]): void {
  if (!photos.length) return;
  const files: Record<string, Uint8Array> = {};
  photos.forEach((photo, i) => {
    const name = photoFileName(photo);
    files[files[name] ? name.replace('.jpg', `_${i + 1}.jpg`) : name] = dataUrlBytes(photo.url);
  });
  // JPEGs are already compressed: store them as they are.
  const zip = zipSync(files, { level: 0 });
  const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: 'application/zip' }));
  saveFile(url, `polyoky_photos_${stamp(Date.now()).slice(0, 10)}.zip`);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
