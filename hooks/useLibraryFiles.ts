import {useEffect, useRef, useState} from 'react';
import type {Dispatch, SetStateAction} from 'react';
import type {MediaItem, ShowToast} from '../types';
import {libraryDays} from '../services/libraryDays';
import {useLibrarySync} from './useLibrarySync';
import {
  fetchFilesFromScript,
  deleteFileFromScript,
  renameFileInScript,
  getCachedFiles,
  getPendingUploads,
  setFilePreservation,
} from '../services/churchService';

interface LibraryContext {
  items: MediaItem[];
  setItems: Dispatch<SetStateAction<MediaItem[]>>;
  selectedIds: string[];
  setSelectedIds: Dispatch<SetStateAction<string[]>>;
  selectedDay: string;
  resolvedDay?: string;
  setSelectedDay: (day: string) => void;
  paused: boolean;
  showToast: ShowToast;
  dismissToast: () => void;
}

// Keep read cancellation, automatic refresh and mutations behind the same lock.
export function useLibraryFiles({
  items,
  setItems,
  selectedIds,
  setSelectedIds,
  selectedDay,
  resolvedDay,
  setSelectedDay,
  paused,
  showToast,
  dismissToast,
}: LibraryContext) {
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [readyToRecover, setReadyToRecover] = useState(0);
  const [listError, setListError] = useState('');
  const listRequest = useRef<AbortController | null>(null);
  const preservationRequest = useRef<AbortController | null>(null);
  const [preservingId, setPreservingId] = useState<string | null>(null);
  useEffect(() => () => preservationRequest.current?.abort(), []);
  const [loadingStage, setLoadingStage] = useState<'idle' | 'stage1_cache' | 'stage2_server'>('idle');
  // Rename & Delete Confirm Modals
  const [itemToRename, setItemToRename] = useState<MediaItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);
  const [isBulkDeleteConfirm, setIsBulkDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [interrupted, setInterrupted] = useState<{done: number; name: string; pending: number} | null>(null);
  const mutationCount = useRef(0);
  const syncContext = useRef({selectedDay, resolvedDay, selectedIds, blocked: false});
  syncContext.current = {
    selectedDay,
    resolvedDay,
    selectedIds,
    blocked: Boolean(
      paused || isLoading || itemToRename || itemToDelete || isBulkDeleteConfirm || isDeleting,
    ),
  };
  const cancelLibraryRead = () => {
    listRequest.current?.abort();
    listRequest.current = null;
    setIsRefreshing(false);
    setIsLoading(false);
    setLoadingStage('idle');
  };
  // Automatic reads preserve the current view; explicit refresh keeps its feedback.
  const loadFiles = async (
    reason: 'initial' | 'manual' | 'automatic' | 'upload',
  ): Promise<boolean | undefined> => {
    const showLoadingSpinner = reason === 'initial';
    const automatic = reason === 'automatic';
    if (preservationRequest.current || mutationCount.current) {
      if (!automatic) showToast('Aguarde a alteração terminar antes de atualizar.', 'info');
      return;
    }
    if (automatic && listRequest.current) return;
    listRequest.current?.abort();
    const request = new AbortController();
    listRequest.current = request;
    if (showLoadingSpinner) setIsLoading(true);
    setIsRefreshing(true);
    if (!automatic) {
      setListError('');
      setLoadingStage('stage1_cache');
    }
    const cached = showLoadingSpinner ? getCachedFiles() : items;
    try {
      // Step 1: Rapid Cache Hydration
      if (showLoadingSpinner && cached.length > 0) {
        setItems(cached);
        setIsLoading(false);
      }

      // Step 2: Background Server Sync
      if (!automatic) setLoadingStage('stage2_server');
      const freshFiles = await fetchFilesFromScript(request.signal);
      if (listRequest.current !== request || request.signal.aborted) return;
      setListError('');
      setReadyToRecover(getPendingUploads().filter(file => file.complete).length);
      if (reason === 'manual') showToast('Lista atualizada.', 'success', 2500);
      if (freshFiles === items) return true;
      const ids = new Set(freshFiles.map((file) => file.id));
      const view = syncContext.current;
      // A new publication day must not hide photos the user has already selected.
      if (
        view.selectedDay === 'recent' &&
        view.resolvedDay &&
        view.selectedIds.some((id) => ids.has(id)) &&
        libraryDays(freshFiles)[0]?.key !== view.resolvedDay
      )
        setSelectedDay(view.resolvedDay);
      setItems(freshFiles);
      setSelectedIds((previous) => {
        const next = previous.filter((id) => ids.has(id));
        return next.length === previous.length ? previous : next;
      });
      return true;
    } catch {
      if (listRequest.current !== request || request.signal.aborted) return;
      setListError(
        automatic
          ? 'Não foi possível atualizar automaticamente. A lista anterior foi mantida; vamos tentar novamente.'
          : cached.length > 0
            ? 'Não foi possível atualizar. Você está vendo a última lista desta sessão.'
            : 'Não foi possível carregar os arquivos. Verifique sua conexão e tente novamente.',
      );
      return false;
    } finally {
      if (listRequest.current === request && !request.signal.aborted) {
        setIsLoading(false);
        setIsRefreshing(false);
        setLoadingStage('idle');
        listRequest.current = null;
      }
    }
  };

  useEffect(() => {
    void loadFiles('initial');
    return () => listRequest.current?.abort();
  }, []);

  useLibrarySync(
    () => loadFiles('automatic'),
    () =>
      syncContext.current.blocked ||
      Boolean(listRequest.current || preservationRequest.current || mutationCount.current),
  );
  // Delete File Handler
  const handleConfirmDelete = async () => {
    const ids = isBulkDeleteConfirm ? selectedIds : itemToDelete ? [itemToDelete] : [];
    if (isDeleting || !ids.length) return;
    setInterrupted(null);
    dismissToast();
    mutationCount.current++;
    cancelLibraryRead();
    setIsDeleting(true);
    let done = 0;
    try {
      for (const id of ids) {
        await deleteFileFromScript(id);
        done++;
        setItems((prev) => prev.filter((item) => item.id !== id));
        setSelectedIds((prev) => prev.filter((selected) => selected !== id));
      }
      showToast(
        done === 1 ? 'Arquivo enviado à lixeira.' : `${done} arquivos enviados à lixeira.`,
        'success',
      );
    } catch {
      const name = items.find((item) => item.id === ids[done])?.name ?? 'Arquivo';
      if (isBulkDeleteConfirm) setInterrupted({done, name, pending: ids.length - done - 1});
      else showToast('Exclusão não confirmada. Atualize a biblioteca antes de tentar novamente.', 'error');
    } finally {
      mutationCount.current--;
      setIsDeleting(false);
      setItemToDelete(null);
      setIsBulkDeleteConfirm(false);
    }
  };

  const handlePreservation = async (item: MediaItem) => {
    if (preservationRequest.current || isRefreshing) return;
    const controller = new AbortController();
    preservationRequest.current = controller;
    setPreservingId(item.id);
    const preserved = !item.preserved;
    try {
      await setFilePreservation(item.id, preserved, controller.signal);
      if (controller.signal.aborted) return;
      setItems((previous) => previous.map((file) => (file.id === item.id ? {...file, preserved} : file)));
      showToast(
        preserved
          ? 'Arquivo fora da revisão por idade. A exclusão manual continua disponível.'
          : 'Arquivo incluído novamente na revisão por idade.',
        'success',
      );
    } catch {
      if (!controller.signal.aborted)
        showToast('Não foi possível salvar. Atualize a biblioteca e tente novamente.', 'error');
    } finally {
      if (preservationRequest.current === controller) preservationRequest.current = null;
      if (!controller.signal.aborted) setPreservingId(null);
    }
  };

  const handleConfirmRename = async (id: string, newName: string) => {
    mutationCount.current++;
    cancelLibraryRead();
    try {
      await renameFileInScript(id, newName);
      setItems((prev) => prev.map((i) => (i.id === id ? {...i, name: newName} : i)));
    } finally {
      mutationCount.current--;
    }
  };

  return {
    readyToRecover,
    isLoading,
    isRefreshing,
    listError,
    loadingStage,
    loadFiles,
    preservingId,
    handlePreservation,
    itemToRename,
    setItemToRename,
    handleConfirmRename,
    itemToDelete,
    setItemToDelete,
    isBulkDeleteConfirm,
    setIsBulkDeleteConfirm,
    isDeleting,
    handleConfirmDelete,
    interrupted,
    dismissReport: () => setInterrupted(null),
  };
}
