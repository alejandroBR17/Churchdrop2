import {useDialogFocus} from '../hooks/useDialogFocus';
import {useDialogEscape} from '../hooks/useDialogEscape';
import {useBodyScrollLock} from '../hooks/useBodyScrollLock';
import React, {useEffect, useRef, useState} from 'react';
import { 
  X, HardDrive, Database, RefreshCw, Trash2, ShieldCheck, 
  Activity, CheckCircle2, AlertTriangle, Layers
} from 'lucide-react';
import {clearLibraryCache, fetchFilesFromScript, reviewOlderFiles} from '../services/churchService';
import type {MediaItem} from '../types';

interface StorageStatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  totalCount: number;
  counts: {
    video: number;
    image: number;
    text: number;
    pdf: number;
    audio: number;
  };
  showToast: (msg: string, type: 'success' | 'error' | 'info') => void;
  onRefresh: () => void;
}

export const StorageStatsModal: React.FC<StorageStatsModalProps> = ({
  isOpen,
  onClose,
  totalCount,
  counts,
  showToast,
  onRefresh
}) => {
  const [pinging, setPinging] = useState(false);
  const [latency, setLatency] = useState<number | null>(null);
  const [reviewDays, setReviewDays] = useState<7 | 14>(14);
  const [olderFiles, setOlderFiles] = useState<MediaItem[] | null>(null);
  const [reviewError, setReviewError] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const reviewRequest = useRef<AbortController | null>(null);
  const diagnosticRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!isOpen) {
      reviewRequest.current?.abort(); diagnosticRequest.current?.abort();
      setOlderFiles(null); setReviewError(''); setReviewing(false); setPinging(false); setLatency(null);
    }
    return () => {reviewRequest.current?.abort(); diagnosticRequest.current?.abort();};
  }, [isOpen]);
  useBodyScrollLock(isOpen);
  const dialogRef = useDialogFocus<HTMLDivElement>(isOpen);
  useDialogEscape(isOpen, onClose);
  if (!isOpen) return null;

  const testConnection = async () => {
    diagnosticRequest.current?.abort();
    const controller = new AbortController(); diagnosticRequest.current = controller;
    setPinging(true);
    setLatency(null);
    const start = Date.now();
    try {
      await fetchFilesFromScript(controller.signal);
      if (controller.signal.aborted) return;
      const duration = Date.now() - start;
      setLatency(duration);
      showToast(`Conexão OK! Latência: ${duration}ms`, 'success');
    } catch (e) {
      if (!controller.signal.aborted) showToast('Erro ao conectar ao servidor do Google Drive', 'error');
    } finally {
      if (!controller.signal.aborted) setPinging(false);
    }
  };

  const clearCache = () => {
    clearLibraryCache();
    showToast('Cache local limpo! Atualizando arquivos...', 'info');
    onRefresh();
    onClose();
  };

  const reviewAge = async () => {
    reviewRequest.current?.abort();
    const controller = new AbortController(); reviewRequest.current = controller;
    setReviewing(true); setOlderFiles(null); setReviewError('');
    try {
      const files = await reviewOlderFiles(reviewDays, controller.signal);
      if (!controller.signal.aborted) setOlderFiles(files);
    } catch (error) {
      if (!controller.signal.aborted) setReviewError(error instanceof Error ? error.message : 'Não foi possível revisar os arquivos.');
    } finally {if (!controller.signal.aborted) setReviewing(false);}
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Diagnóstico do Servidor" className="workspace-dialog relative w-full max-w-lg max-h-[90dvh] bg-white dark:bg-neutral-900 rounded-3xl shadow-2xl border border-neutral-200/80 dark:border-neutral-800/80 overflow-hidden flex flex-col">
        
        {/* Header */}
        <div className="p-5 border-b border-neutral-100 dark:border-neutral-800/80 flex items-center justify-between gap-3 shrink-0 bg-neutral-50/50 dark:bg-neutral-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center font-bold">
              <HardDrive size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-white">Diagnóstico do Servidor</h2>
              <p className="text-xs text-neutral-500">Leitura do Drive e contagem da biblioteca carregada</p>
            </div>
          </div>
          <button aria-label="Fechar janela" onClick={onClose} className="p-2 text-neutral-400 hover:text-neutral-700 dark:hover:text-white rounded-xl transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="dialog-scroll min-h-0 overflow-y-auto p-5 space-y-5">
          
          {/* Status Badge */}
          <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CheckCircle2 size={24} className="text-emerald-500 shrink-0" />
              <div>
                <span className="block text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  Conexão com o Google Drive
                </span>
                <span className="block text-[10px] text-emerald-700 dark:text-emerald-400">
                  Use Testar leitura para conferir a conexão agora
                </span>
              </div>
            </div>
            <button 
              onClick={testConnection}
              disabled={pinging}
              className="px-3 py-1.5 bg-white dark:bg-neutral-900 border border-emerald-300 dark:border-emerald-700 rounded-xl text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
            >
              {pinging ? 'Testando...' : latency !== null ? `${latency}ms` : 'Testar leitura'}
            </button>
          </div>

          {/* Media Breakdown Cards */}
          <div>
            <h3 className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
              <Layers size={14} /> Distribuição de Mídias ({totalCount} total)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-xl border border-neutral-200/60 dark:border-neutral-800/60">
                <span className="block text-[10px] font-bold text-amber-500 uppercase">Vídeos</span>
                <span className="text-lg font-extrabold text-neutral-900 dark:text-white">{counts.video}</span>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-xl border border-neutral-200/60 dark:border-neutral-800/60">
                <span className="block text-[10px] font-bold text-blue-500 uppercase">Imagens</span>
                <span className="text-lg font-extrabold text-neutral-900 dark:text-white">{counts.image}</span>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-xl border border-neutral-200/60 dark:border-neutral-800/60">
                <span className="block text-[10px] font-bold text-rose-500 uppercase">PDFs</span>
                <span className="text-lg font-extrabold text-neutral-900 dark:text-white">{counts.pdf}</span>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-xl border border-neutral-200/60 dark:border-neutral-800/60">
                <span className="block text-[10px] font-bold text-purple-500 uppercase">Áudios</span>
                <span className="text-lg font-extrabold text-neutral-900 dark:text-white">{counts.audio}</span>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-xl border border-neutral-200/60 dark:border-neutral-800/60">
                <span className="block text-[10px] font-bold text-emerald-500 uppercase">Anotações</span>
                <span className="text-lg font-extrabold text-neutral-900 dark:text-white">{counts.text}</span>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-xl border border-neutral-200/60 dark:border-neutral-800/60">
                <span className="block text-[10px] font-bold text-sky-500 uppercase">Sessão</span>
                <span className="text-xs font-bold text-neutral-900 dark:text-white mt-1 block truncate">Navegador</span>
              </div>
            </div>
          </div>

          <details className="rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <summary className="cursor-pointer p-3 text-sm font-semibold">Revisar arquivos antigos</summary>
            <div className="px-3 pb-3 space-y-3">
              <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">Confira materiais publicados há 7 ou 14 dias. Arquivos preservados ficam fora desta revisão. A limpeza automática está desligada.</p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1 text-xs font-medium">Idade dos arquivos
                  <select value={reviewDays} disabled={reviewing} onChange={event=>{setReviewDays(Number(event.target.value) as 7 | 14); setOlderFiles(null); setReviewError('');}} className="mt-1 block w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm"><option value={7}>7 dias ou mais</option><option value={14}>14 dias ou mais</option></select>
                </label>
                <button type="button" disabled={reviewing} onClick={reviewAge} className="rounded-xl px-3 py-2.5 bg-blue-600 text-white text-xs font-semibold disabled:opacity-50">{reviewing ? 'Conferindo…' : 'Conferir arquivos'}</button>
              </div>
              {reviewError && <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">{reviewError}</p>}
              {olderFiles !== null && <div role="status" className="space-y-2">
                <p className="text-xs font-semibold">{olderFiles.length ? `${olderFiles.length} arquivo(s) para revisar` : 'Nenhum arquivo neste período.'}</p>
                {olderFiles.length > 0 && <ul className="space-y-2">{olderFiles.map(file=><li key={file.id} className="rounded-xl bg-neutral-50 dark:bg-neutral-800 p-3"><p className="break-words text-xs font-medium">{file.name}</p><p className="mt-1 text-xs text-neutral-500">{file.date.toLocaleDateString('pt-BR')} · {file.size}</p></li>)}</ul>}
              </div>}
              <p className="text-xs text-neutral-500">Esta consulta não apaga nem altera arquivos. Revise o material na biblioteca antes de decidir o que remover.</p>
            </div>
          </details>

          {/* Clear Cache Action */}
          <div className="p-3.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-2xl flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 basis-40">
              <span className="block text-xs font-bold text-amber-900 dark:text-amber-200">
                Cache Local Armazenado
              </span>
              <span className="block text-[10px] text-amber-700 dark:text-amber-400">
                Esvazie o cache se notar divergências com o Google Drive
              </span>
            </div>
            <button 
              onClick={clearCache}
              className="shrink-0 whitespace-nowrap px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold transition-colors shadow-sm"
            >
              Limpar Cache
            </button>
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 shrink-0 border-t border-neutral-100 dark:border-neutral-800/80 bg-neutral-50/50 dark:bg-neutral-900/50 flex justify-end">
          <button 
            onClick={onClose}
            className="px-5 py-2 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 rounded-xl text-xs font-bold transition-colors"
          >
            Fechar
          </button>
        </div>

      </div>
    </div>
  );
};
