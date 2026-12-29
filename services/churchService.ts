import {demoActive,localUpload} from './demo.ts';
import {mapDriveFiles, readDriveFiles} from './fileList.ts';
import type {DriveFile} from './fileList.ts';
import {uploadResumable, UploadSessionExpired} from './resumableUpload.ts';
import {appApi} from './appApi.ts';
import type {MediaItem} from '../types.ts';

// Only memory: borrowed devices must not retain the library after logout/reload.
let snapshot: DriveFile[] = [];
export interface PendingUpload {id: string; name: string; complete: boolean;}
let pendingSnapshot: PendingUpload[] = [];
let uploads = new WeakMap<File, {sessionUrl: string; id?: string}>();
interface LibraryPage {
  version?: string;
  files: DriveFile[];
  pending: PendingUpload[];
}

interface PageResponse {
  files?: unknown;
  pendingUploads?: unknown;
  nextPageToken?: unknown;
  version?: unknown;
  unchanged?: unknown;
}

// Per-tab metadata only. Commit complete reads atomically and discard on logout.
let pages: LibraryPage[] = [];
let mapped: MediaItem[] | undefined;
function invalidatePages() { pages = []; mapped = undefined; }
export function clearLibraryCache() { snapshot = []; pendingSnapshot = []; invalidatePages(); }
export function getPendingUploads(): PendingUpload[] {return pendingSnapshot.map(file => ({...file}));}
/** Recovery after reload uses only server metadata, never a persisted upload capability or owner token. */
export async function publishPendingUpload(id: string, signal?: AbortSignal): Promise<void> {
  if (!pendingSnapshot.some(file => file.id === id && file.complete)) throw new Error('Atualize a biblioteca para verificar este envio.');
  const result = await appApi<{file: DriveFile}>('/api/media', {action: 'publishUpload', id, confirmShare: true}, {signal});
  if (!readDriveFiles([result.file]) || result.file.id !== id) throw new Error('Não foi possível confirmar a publicação. Atualize a biblioteca.');
  invalidatePages();
  snapshot = [...snapshot.filter(file => file.id !== id), result.file];
  pendingSnapshot = pendingSnapshot.filter(file => file.id !== id);
}
export function clearOperatorData() {
  clearLibraryCache(); uploads = new WeakMap();
  try { localStorage.removeItem('churchdrop_files_cache'); } catch { /* Storage may be unavailable. */ }
}
export const getServiceName = (date = new Date()): string => {
  const names = ['Encontro com Deus', 'Prosperidade com Deus', 'Corrente dos 70', 'Escola da Fé Inteligente',
    'Terapia do Amor', 'Sessão do Descarrego', 'Jejum das Causas Impossíveis'];
  return `${names[date.getDay()]} - ${date.toLocaleDateString('pt-BR', {day: '2-digit', month: '2-digit'})}`;
};
export const getAlternativeNames = (date: Date): string[] => date.getDay() === 6 ? ['Encontro Jovem do Sábado'] : date.getDay() === 0 ? ['Encontro Jovem do Domingo'] : [];
export function groupItemsByEvent(items: MediaItem[]) {
  return items.reduce((groups, item) => {
    (groups[item.eventName || 'Geral'] ||= []).push(item); return groups;
  }, Object.create(null) as Record<string, MediaItem[]>);
}
export async function renameFileInScript(id: string, name: string) {
  const result = await appApi('/api/media', {action: 'rename', id, name});
  invalidatePages();
  snapshot = snapshot.map(file => file.id === id ? {...file, name} : file);
  return result;
}
export async function setFilePreservation(id: string, preserved: boolean, signal?: AbortSignal): Promise<void> {
  if (typeof preserved !== 'boolean') throw new Error('Opção de preservação inválida.');
  const result = await appApi<{id: string; preserved: boolean}>('/api/media', {action: 'preserve', id, preserve: preserved}, {signal});
  if (result.id !== id || result.preserved !== preserved) throw new Error('Não foi possível confirmar a preservação. Atualize a biblioteca.');
  invalidatePages();
  snapshot = snapshot.map(file => file.id === id ? {...file, preserved} : file);
}
export async function deleteFileFromScript(id: string) {
  const result = await appApi<{id: string; trashed: boolean}>('/api/media', {action: 'trash', id});
  if (result.id !== id || result.trashed !== true) throw new Error('Exclusão não confirmada.');
  invalidatePages();
  snapshot = snapshot.filter(file => file.id !== id);
  return result;
}
export async function fetchTextContent(id: string, signal?: AbortSignal): Promise<string> {
  const data = await appApi<{content: string}>('/api/media', {action: 'getText', id}, {signal});
  if (typeof data.content !== 'string') throw new Error('O texto não está disponível.');
  return data.content;
}
/** Retains the same session across manual retries, including publication-only retries. */
export interface UploadStatus {
  phase: 'opening' | 'transferring' | 'publishing' | 'complete';
  confirmedBytes: number;
  totalBytes: number;
}
export async function uploadFileToScript(file: File, eventName = getServiceName(), onProgress?: (percent: number) => void,
  options: {signal?: AbortSignal; shareByLink: boolean; onStatus?: (status: UploadStatus) => void} = {shareByLink: false}) {
  if (!options.shareByLink) throw new Error('Confirme que o material pode ser compartilhado por link.');
  options.signal?.throwIfAborted();
  if(demoActive){
    const entry=await localUpload(file,eventName,options.signal,n=>{
      onProgress?.(n);
      options.onStatus?.({phase:'transferring',confirmedBytes:Math.floor(file.size*n/100),totalBytes:file.size});
    });
    options.onStatus?.({phase:'complete',confirmedBytes:file.size,totalBytes:file.size});
    invalidatePages();snapshot=[entry,...snapshot];
    return {status:'success',file:entry};
  }
  let current = uploads.get(file);
  const resume = Boolean(current);
  const status = (phase: UploadStatus['phase'], confirmedBytes = 0) => options.onStatus?.({phase, confirmedBytes, totalBytes: file.size});
  status('opening');
  if (!current) {
    const created = await appApi<{sessionUrl: string}>('/api/media', {action: 'beginUpload', name: file.name,
      mimeType: file.type || 'application/octet-stream', size: file.size, eventName, shareByLink: true}, options);
    current = {sessionUrl: created.sessionUrl}; uploads.set(file, current);
  }
  if (!current.id) {
    try {
      const result = await uploadResumable(current.sessionUrl, file, {signal: options.signal, resume,
        onProgress: (received, total) => {
          status('transferring', received);
          onProgress?.(Math.min(99, Math.floor(received / total * 100)));
        }});
      current.id = result.id;
    } catch (error) {
      // Only an explicit restart may open a fresh session. Preserve partial
      // transfers on network errors and publication-only retries.
      if (error instanceof UploadSessionExpired && uploads.get(file) === current) uploads.delete(file);
      throw error;
    }
  }
  status('publishing', file.size);
  const published = await appApi<{file: DriveFile}>('/api/media', {action: 'publishUpload', id: current.id, confirmShare: true}, options);
  if (!readDriveFiles([published.file])) throw new Error('Não foi possível confirmar a publicação. Tente novamente.');
  uploads.delete(file); onProgress?.(100);
  status('complete', file.size);
  return {status: 'success', file: published.file};
}
function readPage(result: PageResponse, previous?: LibraryPage): LibraryPage {
  if (result.unchanged === true) {
    if (!previous?.version || result.version !== previous.version) {
      throw new Error('A atualização não corresponde à biblioteca desta sessão.');
    }
    return previous;
  }
  const files = readDriveFiles(result.files);
  if (!files) throw new Error('A lista de arquivos retornada é inválida.');
  const pending = result.pendingUploads ?? [];
  if (!Array.isArray(pending) || pending.some(file => !file || typeof file.id !== 'string' || !file.id ||
      typeof file.name !== 'string' || typeof file.complete !== 'boolean')) {
    throw new Error('A lista de envios pendentes é inválida.');
  }
  const version = typeof result.version === 'string' && /^[a-f0-9]{64}$/.test(result.version)
    ? result.version : undefined;
  return {files, pending, version};
}

export async function fetchFilesFromScript(signal?: AbortSignal): Promise<MediaItem[]> {
  const previous = pages;
  const next: LibraryPage[] = [];
  const cursors = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < 100; page++) {
    const result = await appApi<PageResponse>('/api/media', undefined, {
      signal, cursor, pageVersion: previous[page]?.version,
    });
    signal?.throwIfAborted();
    if (pages !== previous) throw new Error('A biblioteca mudou durante a leitura.');
    next.push(readPage(result, previous[page]));
    if (result.nextPageToken == null || result.nextPageToken === '') {
      if (mapped && next.length === previous.length && next.every((entry, i) => entry === previous[i])) {
        return mapped;
      }
      const files = next.flatMap(entry => entry.files);
      const pending = next.flatMap(entry => entry.pending);
      const ids = new Set(files.map(file => file.id));
      if (ids.size !== files.length) throw new Error('A lista contém arquivos duplicados. Atualize novamente.');
      for (const file of pending) {
        if (ids.has(file.id)) throw new Error('A lista contém envios duplicados. Atualize novamente.');
        ids.add(file.id);
      }
      mapped = mapDriveFiles(files);
      snapshot = files;
      pendingSnapshot = pending;
      pages = next;
      return mapped;
    }
    if (typeof result.nextPageToken !== 'string' || result.nextPageToken.length > 2000 || cursors.has(result.nextPageToken)) break;
    cursor = result.nextPageToken;
    cursors.add(cursor);
  }
  throw new Error('Não foi possível carregar a biblioteca completa. Tente novamente.');
}
export function getCachedFiles(): MediaItem[] { return mapDriveFiles(snapshot); }

/** Read-only review. Never replaces the library snapshot or runs a cleanup. */
export async function reviewOlderFiles(days: 7 | 14, signal?: AbortSignal): Promise<MediaItem[]> {
  if (days !== 7 && days !== 14) throw new Error('Escolha 7 ou 14 dias.');
  const all: DriveFile[] = [], cursors = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < 100; page++) {
    const result = await appApi<{files: unknown; nextPageToken?: unknown}>('/api/media',
      {action: 'retentionPreview', days, ...(cursor ? {cursor} : {})}, {signal});
    const files = readDriveFiles(result.files);
    if (!files) throw new Error('Não foi possível conferir os arquivos antigos.');
    all.push(...files);
    if (!result.nextPageToken) {
      if (!readDriveFiles(all)) throw new Error('A revisão contém arquivos duplicados. Tente novamente.');
      return mapDriveFiles(all);
    }
    if (typeof result.nextPageToken !== 'string' || result.nextPageToken.length > 2000 || cursors.has(result.nextPageToken)) break;
    cursor = result.nextPageToken; cursors.add(cursor);
  }
  throw new Error('Não foi possível concluir a revisão. Tente novamente.');
}
