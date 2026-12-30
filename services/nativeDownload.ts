import {recordDownloadRequest,clearDownloadRequests} from './downloadRequests.ts';
/** Browser-native downloads keep large video bytes out of JS memory and Vercel. */
export function browserDownloadUrl(value: string): string {
  let url: URL;
  try {url = new URL(value);} catch {throw new Error('O link de download não está disponível.');}
  const accepted = (url.hostname === 'drive.google.com' && url.pathname === '/uc') ||
    (url.hostname === 'drive.usercontent.google.com' && url.pathname === '/download');
  if (!accepted || url.protocol !== 'https:' || url.port || url.username || url.password || url.hash ||
      !/^[\w-]{5,200}$/.test(url.searchParams.get('id') || '') || url.searchParams.get('export') !== 'download') {
    throw new Error('O link não é um download direto do arquivo. Atualize a biblioteca.');
  }
  return url.href;
}

const active = new Set<() => void>();
export function clearNativeDownloads() {for(const cleanup of [...active]) cleanup();clearDownloadRequests();}

// Large Drive responses may be a confirmation page instead of a file.
// Use a visible tab only for a direct user gesture, never for a timer in a batch.
export function needsVisibleDownload(sizeBytes?: number) {
  return sizeBytes !== undefined && sizeBytes >= 100_000_000;
}

/** Requests a download; browsers do not expose whether the user saved or cancelled it. */
export function requestNativeDownload(value: string, name = 'Arquivo', sizeBytes?: number) {
  const url = browserDownloadUrl(value);
  if (needsVisibleDownload(sizeBytes)) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.referrerPolicy = 'no-referrer';
    try { document.body.appendChild(link); link.click(); } finally { link.remove(); }
    recordDownloadRequest(new URL(url).searchParams.get('id')!);
    return;
  }
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.name = `univer-download-${crypto.randomUUID()}`;
  frame.title = 'Transferência de arquivo';
  frame.referrerPolicy = 'no-referrer';
  frame.sandbox.add('allow-same-origin', 'allow-scripts', 'allow-downloads');
  document.body.appendChild(frame);
  const timer = setTimeout(cleanup, 300000);
  function cleanup() {clearTimeout(timer);frame.remove();active.delete(cleanup);}
  active.add(cleanup);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.target = frame.name; anchor.download = name;
  anchor.referrerPolicy = 'no-referrer';
  try {document.body.appendChild(anchor);anchor.click();} catch(error) {cleanup();throw error;}
  finally {anchor.remove();}
  recordDownloadRequest(new URL(url).searchParams.get('id')!);
}
