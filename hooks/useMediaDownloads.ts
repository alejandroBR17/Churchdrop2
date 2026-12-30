import {useEffect, useState, useSyncExternalStore} from 'react';
import {getDownloadRequests, subscribeDownloadRequests} from '../services/downloadRequests';
import {needsVisibleDownload, requestNativeDownload, clearNativeDownloads} from '../services/nativeDownload';
import type {MediaItem, ShowToast} from '../types';

export function useMediaDownloads(items: MediaItem[], selectedItems: MediaItem[], showToast: ShowToast) {
  const requestedDownloads = useSyncExternalStore(subscribeDownloadRequests, getDownloadRequests);
  const [downloadQueue, setDownloadQueue] = useState<{files: MediaItem[]; requestedIds: string[]} | null>(
    null,
  );
  useEffect(() => () => clearNativeDownloads(), []);
  // Keep video data out of JS and surface large-file confirmations.
  const handleDownload = (url: string) => {
    if (!navigator.onLine) {
      showToast('Sem conexão. Aguarde a internet voltar para baixar o arquivo.', 'info');
      return;
    }
    try {
      const file = items.find((item) => item.downloadUrl === url);
      requestNativeDownload(url, file?.name, file?.sizeBytes);
      showToast(needsVisibleDownload(file?.sizeBytes) ? 'Confira a nova aba. O Google pode pedir confirmação para baixar.' : 'Download solicitado. Confira os downloads do navegador.', 'info');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não foi possível solicitar o download.', 'error');
    }
  };
  const handleSeparateDownloads = () => {
    if (!selectedItems.length) return;
    if (!navigator.onLine) {
      setDownloadQueue({files: [...selectedItems], requestedIds: []});
      return;
    }
    if (selectedItems.length === 1) handleDownload(selectedItems[0].downloadUrl);
    else {
      const first = selectedItems[0];
      try {
        // Preserve the user gesture for the first browser-native download.
        requestNativeDownload(first.downloadUrl, first.name, first.sizeBytes);
        setDownloadQueue({files: [...selectedItems], requestedIds: [first.id]});
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Não foi possível iniciar os downloads.', 'error');
      }
    }
  };

  // Bulk Copy Links
  const handleBulkCopyLinks = async () => {
    const links = selectedItems.map((i) => `${i.name}: ${i.downloadUrl || i.url}`).join('\n');
    try {
      await navigator.clipboard.writeText(links);
      showToast(`${selectedItems.length} links copiados!`, 'success');
    } catch {
      showToast('Não foi possível copiar os links. Tente novamente.', 'error');
    }
  };

  return {
    requestedDownloads,
    downloadQueue,
    closeQueue: () => setDownloadQueue(null),
    handleDownload,
    handleSeparateDownloads,
    handleBulkCopyLinks,
  };
}
