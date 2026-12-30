import {AppApiError} from '../services/appApi';
import {useDialogFocus} from '../hooks/useDialogFocus';
import {useDialogEscape} from '../hooks/useDialogEscape';
import {duplicateWarnings,interruptedOutcome} from '../services/uploadReview';
import type {UploadOutcome} from '../services/uploadReview';
import {useBodyScrollLock} from '../hooks/useBodyScrollLock';
import React, { useState, useEffect, useRef } from 'react';
import {X, Upload, FileText, Loader2} from 'lucide-react';
import {UploadSessionExpired} from '../services/resumableUpload';
import {runUploadQueue} from '../services/uploadQueue';
import compressionWorkerUrl from 'browser-image-compression/dist/browser-image-compression.js?url';
import type {PendingUpload, UploadStatus} from '../services/churchService';
import {getCachedFiles, getPendingUploads, publishPendingUpload, getServiceName, uploadFileToScript} from '../services/churchService';

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  return `${(value / (value < 1048576 ? 1024 : 1048576)).toLocaleString('pt-BR', {maximumFractionDigits: 1})} ${value < 1048576 ? 'KB' : 'MB'}`;
}

interface UploadReport {
  file: File;
  outcome: UploadOutcome;
  expired?: boolean;
  quota?: boolean;
  phase?: UploadStatus['phase'];
  confirmedBytes?: number;
  totalBytes?: number;
}

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  showToast: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  showToast
}) => {
  const [files, setFiles] = useState<File[]>([]);
  const [report,setReport]=useState<UploadReport[]>([]);
  const [duplicateConsent,setDuplicateConsent]=useState(false);
  const [paused,setPaused]=useState(false);
  const [offline,setOffline]=useState(!navigator.onLine);
  const [library,setLibrary]=useState(getCachedFiles);
  const warnings = React.useMemo(() => duplicateWarnings(files, library), [files, library]);
  const needsRestart = report.some(item => item.expired && files.includes(item.file));
  const updateReport=(file:File,patch:Partial<Omit<UploadReport, 'file'>>)=>setReport(previous=>{
    const old=previous.find(item=>item.file===file);
    return old?previous.map(item=>item.file===file?{...item,...patch}:item):[...previous,{file,outcome:'waiting',...patch}];
  });
  useEffect(()=>{const online=()=>setOffline(false),off=()=>{setOffline(true);request.current?.abort();};window.addEventListener('online',online);window.addEventListener('offline',off);return()=>{window.removeEventListener('online',online);window.removeEventListener('offline',off);};},[]);

  const [uploadDate, setUploadDate] = useState(() => {const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;});
  const [eventName, setEventName] = useState(getServiceName);
  const [isCustomEvent, setIsCustomEvent] = useState(false);
  const [compressImages, setCompressImages] = useState(true);
  
  const [isUploading, setIsUploading] = useState(false);
  const [activeTransfers, setActiveTransfers] = useState<Record<number, {name:string; status:UploadStatus|null; compressing:boolean}>>({});
  const [completedCount, setCompletedCount] = useState(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const [shareByLink, setShareByLink] = useState(false);
  const [draft, setDraft] = useState('');
  const [title, setTitle] = useState('');
  const draftBytes = new Blob([draft]).size;
  const [uploadError, setUploadError] = useState('');
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [recoveryConsent, setRecoveryConsent] = useState(false);
  const [recovering, setRecovering] = useState<string | null>(null);
  const [recoveryError, setRecoveryError] = useState('');
  const request = useRef<AbortController>();
  const resultPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!isUploading && (paused || uploadError || needsRestart)) {
      resultPanel.current?.scrollIntoView({block: 'start'});
    }
  }, [isUploading, paused, uploadError, needsRestart]);
  const prepared = useRef(new WeakMap<File, File>());
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {if (!isOpen) request.current?.abort();}, [isOpen]);
  useEffect(() => {
    if (isOpen) {setLibrary(getCachedFiles());setPendingUploads(getPendingUploads()); setRecoveryConsent(false); setShareByLink(false); setRecoveryError('');}
  }, [isOpen]);


  useEffect(() => {
    if (!isCustomEvent) {
      const dateObj = new Date(uploadDate + 'T12:00:00');
      setEventName(getServiceName(dateObj));
    }
  }, [uploadDate, isCustomEvent]);
  useBodyScrollLock(isOpen);
  const dialogRef = useDialogFocus<HTMLElement>(isOpen);
  useDialogEscape(isOpen, ()=>{if(!isUploading && !recovering)onClose()});
  if (!isOpen) return null;

  // Consent belongs to the reviewed selection, not the next files added to it.
  const changeSelection = (update: React.SetStateAction<File[]>) => {
    setFiles(update);
    setUploadError('');
    setDuplicateConsent(false);
    setShareByLink(false);
  };

  const addText = () => {
    if (isUploading || !draft.trim() || draftBytes > 262144) return;
    const name = title.trim().replace(/\.txt$/i, '').replace(/[\\/:*?"<>|]/g, '-') ||
      'Texto ' + new Date().toLocaleString('pt-BR').replace(/[/,:]/g, '-');
    const note = new window.File([draft], name + '.txt', {type:'text/plain'});
    if (!files.length) setReport([]);
    changeSelection(previous => [...previous, note]);
    setDraft('');
    setTitle('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isUploading) return;
    if (e.target.files) {
      const selected = Array.from(e.target.files);
      if(!files.length&&report.every(item=>item.outcome==='complete'))setReport([]);
      if (selected.length) changeSelection(prev => [...prev, ...selected]);
      e.target.value='';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (isUploading) return;
    setIsDragOver(false);
    if (e.dataTransfer.files) {
      const dropped = Array.from(e.dataTransfer.files);
      if(!files.length&&report.every(item=>item.outcome==='complete'))setReport([]);
      if (dropped.length) changeSelection(prev => [...prev, ...dropped]);
    }
  };

  const removeFile = (index: number) => {
    const removed=files[index];setReport(previous=>previous.filter(item=>item.file!==removed||item.outcome==='complete'));
    changeSelection(prev => prev.filter((_, i) => i !== index));
  };

  const handleStartUpload = async () => {
    if (isUploading || recovering || offline) return;
    const latest=getCachedFiles();setLibrary(latest);
    if(duplicateWarnings(files,latest).size&&!duplicateConsent){showToast('Confira os possíveis repetidos antes de enviar.','info');return;}
    if (files.length === 0 || !shareByLink) {
      showToast('Selecione pelo menos um arquivo para enviar!', 'error');
      return;
    }

    setIsUploading(true);
    setActiveTransfers({}); setCompletedCount(0);
    setUploadError('');setPaused(false);
    setReport(previous=>[...previous.filter(item=>item.outcome==='complete'||!files.includes(item.file)),...files.map(file=>({file,outcome:'waiting' as UploadOutcome}))]);
    const controller = new AbortController(); request.current = controller;
    const batch = [...files];
    // Keep image decoding sequential on memory-constrained phones and notebooks.
    let preparation:Promise<void> = Promise.resolve();
    const prepareImage = (task:()=>Promise<File>) => {
      const result = preparation.then(task);
      preparation = result.then(()=>{},()=>{});
      return result;
    };
    const {completed, error} = await runUploadQueue(batch, async (original, index) => {
      let fileToUpload = prepared.current.get(original) || original;
      let phase: UploadStatus['phase'] | undefined;
      let progress: UploadStatus | undefined;
      const update = (status: UploadStatus | null, compressing = false) => {
        if (status) {
          phase = status.phase;
          progress = status;
        }
        setActiveTransfers(previous => ({...previous, [index]: {name: original.name, status, compressing}}));
      };
      update(null);
      try {
        if (!prepared.current.has(original) && compressImages && /^image\/(?:jpeg|png|webp)$/.test(original.type) && original.size > 1024 * 1024) {
          try {
            fileToUpload = await prepareImage(async()=>{
              controller.signal.throwIfAborted();
              update(null,true);
              const {default:imageCompression} = await import('browser-image-compression');
              controller.signal.throwIfAborted();
              const compressed = await imageCompression(original, {maxSizeMB:2,maxWidthOrHeight:1920,useWebWorker:true,libURL:compressionWorkerUrl,signal:controller.signal});
              return compressed.size<original.size ? new window.File([compressed],original.name,{type:compressed.type,lastModified:original.lastModified}) : original;
            });
          } catch {controller.signal.throwIfAborted();}
        }
        controller.signal.throwIfAborted();
        prepared.current.set(original,fileToUpload);
        update(null);
        await uploadFileToScript(fileToUpload,eventName,undefined,{signal:controller.signal,shareByLink,onStatus:status=>update(status)});
        prepared.current.delete(original);setCompletedCount(count=>count+1);updateReport(original,{outcome:'complete'});
      } catch (cause) {
        if (cause instanceof AppApiError && cause.status === 401) {
          // Stop all workers immediately, before React unmounts the private UI.
          controller.abort();
          throw cause;
        }
        const expired = cause instanceof UploadSessionExpired;
        updateReport(original, {
          outcome: interruptedOutcome(phase, controller.signal.aborted),
          expired, phase, quota: cause instanceof AppApiError && cause.status === 507,
          confirmedBytes: !expired && phase === 'transferring' ? progress?.confirmedBytes : undefined,
          totalBytes: progress?.totalBytes,
        });
        throw cause;
      } finally {
        setActiveTransfers(previous=>{const next={...previous};delete next[index];return next;});
      }
    },controller.signal);
    const remaining = new Set(batch.filter(file=>!completed.has(file)));
    const successCount = completed.size;
    if(error && !(error instanceof UploadSessionExpired) && !controller.signal.aborted)setUploadError(error instanceof AppApiError && error.status === 507 ? 'Falta espaço no Google Drive. Confira os arquivos pendentes abaixo.' : error instanceof Error?error.message:'Falha no envio.');

    setIsUploading(false);setPaused(controller.signal.aborted);
    setFiles([...remaining]);

    if (successCount > 0) {
      onSuccess();
      if (remaining.size === 0) {setShareByLink(false);setUploadError('');}
    }
  };

  const recoverPublication = async (file: PendingUpload) => {
    if (!recoveryConsent || recovering || isUploading) return;
    const controller = new AbortController(); request.current = controller;
    setRecovering(file.id); setRecoveryError('');
    try {
      await publishPendingUpload(file.id, controller.signal);
      if (controller.signal.aborted) return;
      setPendingUploads(getPendingUploads());
      showToast('Arquivo disponível na biblioteca.', 'success'); onSuccess();
    } catch (error) {
      if (!controller.signal.aborted) setRecoveryError(error instanceof Error ? error.message : 'Não foi possível disponibilizar o arquivo.');
    } finally {setRecovering(null);}
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm">
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="upload-title" className="workspace-dialog w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-2xl">
        <header className="flex items-center justify-between gap-3 p-5 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400"><Upload size={20}/></span>
            <div><h2 id="upload-title" className="font-bold text-base">Enviar arquivos</h2><p className="mt-0.5 text-xs text-neutral-500">Escolha o material para a biblioteca.</p></div>
          </div>
          <button type="button" aria-label="Fechar envio" onClick={onClose} disabled={isUploading||Boolean(recovering)} className="p-2 rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40"><X size={20}/></button>
        </header>

        <div className="dialog-scroll min-h-0 overflow-y-auto p-5 space-y-4">
          {!isUploading && <>
          {pendingUploads.length > 0 && <details open={pendingUploads.some(file=>file.complete)} className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20">
            <summary className="cursor-pointer p-3 text-sm font-semibold">Envios pendentes <span className="text-blue-600 dark:text-blue-400">({pendingUploads.length})</span></summary>
            <div className="p-3 pt-0 space-y-3">
              <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">Alguns arquivos chegaram ao Drive, mas ainda não estão na biblioteca. Não é preciso enviá-los novamente quando a transferência estiver completa.</p>
              {pendingUploads.some(file => file.complete) && <label className="flex items-start gap-2 text-xs leading-relaxed"><input type="checkbox" checked={recoveryConsent} disabled={Boolean(recovering)} onChange={e=>setRecoveryConsent(e.target.checked)} className="mt-0.5 shrink-0"/><span>Confirmo que estes materiais podem ser abertos e repassados por quem receber o link.</span></label>}
              <ul className="space-y-2">{pendingUploads.map(file => <li key={file.id} className="rounded-xl bg-white dark:bg-neutral-900 p-3 space-y-2">
                <p className="break-words text-xs font-medium">{file.name}</p>
                {file.complete ? <button type="button" disabled={!recoveryConsent || Boolean(recovering)} onClick={()=>recoverPublication(file)} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 text-white px-3 py-2 text-xs font-semibold disabled:opacity-40">{recovering === file.id && <Loader2 size={14} className="animate-spin"/>}{recovering === file.id ? 'Disponibilizando…' : 'Disponibilizar arquivo'}</button>
                  : <p className="text-xs text-neutral-500">Transferência não confirmada. Se a página original ainda estiver aberta, retome o envio por ela.</p>}
              </li>)}</ul>
              {recoveryError && <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/30 p-3 text-xs leading-relaxed text-rose-700 dark:text-rose-300">{recoveryError}</p>}
              <p className="text-xs text-neutral-500">Nenhum arquivo é publicado ou apagado automaticamente.</p>
            </div>
          </details>}
          <label onDragOver={e=>{e.preventDefault(); if(!isUploading)setIsDragOver(true);}} onDragLeave={()=>setIsDragOver(false)} onDrop={handleDrop}
            className={`relative block cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center focus-within:ring-2 focus-within:ring-blue-500 ${isDragOver ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30' : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/30'}`}>
            <input type="file" multiple disabled={isUploading} onChange={handleFileChange} aria-label="Escolher arquivos" className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"/>
            <Upload size={24} className="mx-auto text-blue-500 mb-2"/>
            <span className="block text-sm font-semibold">Escolher arquivos</span>
            <span className="block mt-1 text-xs text-neutral-500">Fotos, vídeos, áudios ou documentos de até 2 GB por arquivo</span>
          </label>

          <details className="rounded-2xl border border-neutral-200 dark:border-neutral-700" onToggle={e=>{
            if (e.currentTarget.open) e.currentTarget.querySelector('textarea')?.focus();
          }}>
            <summary className="cursor-pointer p-3 text-sm font-semibold">Criar texto</summary>
            <div className="space-y-3 px-3 pb-3">
              <input aria-label="Título do texto" placeholder="Título opcional" maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}
                className="w-full rounded-xl bg-neutral-100 p-3 text-sm dark:bg-neutral-800"/>
              <textarea aria-label="Conteúdo do texto" placeholder="Digite ou cole o texto para copiar em outro aparelho" rows={4}
                className="block w-full rounded-xl bg-neutral-100 p-3 text-sm dark:bg-neutral-800" value={draft} onChange={e=>setDraft(e.target.value)}/>
              {draftBytes > 262144 ? <p role="alert" className="text-xs">Divida o texto em partes de até 256 KB.</p> :
                <p className="text-xs">Adicione o TXT à lista e confirme o envio para salvá-lo na biblioteca.</p>}
              <button type="button" disabled={!draft.trim() || draftBytes > 262144} className="secondary-button disabled:opacity-50"
                onClick={e=>{ addText(); const panel = e.currentTarget.closest('details'); if (panel) panel.open = false; }}>Adicionar texto à lista</button>
            </div>
          </details>

          {files.length > 0 && <section aria-label="Arquivos selecionados" className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs text-neutral-500"><span>{files.length} selecionado(s)</span><button type="button" disabled={isUploading} onClick={()=>{changeSelection([]);setReport(previous=>previous.filter(item=>item.outcome==='complete'));}} className="text-blue-600 dark:text-blue-400 disabled:opacity-40">Limpar lista</button></div>
            {warnings.size>0&&<div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <p className="font-semibold">{warnings.size} possível(is) repetido(s)</p><p className="mt-1">Já há nomes iguais na biblioteca ou nesta seleção. Nome e tamanho não garantem conteúdo igual. Confira antes de continuar.</p>
              <label className="mt-3 flex items-start gap-2"><input type="checkbox" checked={duplicateConsent} onChange={e=>setDuplicateConsent(e.target.checked)} className="mt-0.5"/><span>Conferi e quero enviar também os possíveis repetidos.</span></label>
            </div>}
            <ul className="space-y-2">
              {files.map((file,index)=><li key={index} className="flex items-center gap-2 p-3 rounded-xl bg-neutral-100 dark:bg-neutral-800">
                <FileText size={17} className="shrink-0 text-blue-500"/>
                <div className="min-w-0 flex-1"><span className="block truncate text-xs font-medium" title={file.name}>{file.name}</span>{warnings.has(index)&&<span className="mt-1 block text-[11px] text-amber-700 dark:text-amber-300">{warnings.get(index)==='selection'?'Repetido nesta seleção':warnings.get(index)==='library-exact'?'Mesmo nome e tamanho na biblioteca':'Nome já existe na biblioteca'}</span>}</div>
                <span className="shrink-0 text-[11px] text-neutral-500">{formatBytes(file.size)}</span>
                <button type="button" aria-label={`Remover ${file.name}`} disabled={isUploading} onClick={()=>removeFile(index)} className="flex h-11 w-11 shrink-0 items-center justify-center text-neutral-500 disabled:opacity-40"><X size={15}/></button>
              </li>)}
            </ul>
          </section>}

          <details className="rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <summary className="cursor-pointer p-3 text-xs font-medium text-neutral-600 dark:text-neutral-300">Opções de envio <span className="font-normal text-neutral-400">(opcional)</span></summary>
            <fieldset disabled={isUploading} className="border-t border-neutral-100 dark:border-neutral-800 p-3 space-y-3">
              <label className="block text-xs font-medium">Data
                <input type="date" value={uploadDate} onChange={e=>setUploadDate(e.target.value)} className="mt-1.5 block w-full min-w-0 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 px-3 py-2.5 text-sm"/>
              </label>
              <label className="block text-xs font-medium">Evento ou pasta
                <input type="text" maxLength={100} value={eventName} onChange={e=>{setEventName(e.target.value);setIsCustomEvent(true);}} className="mt-1.5 block w-full min-w-0 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 px-3 py-2.5 text-sm"/>
              </label>
              <label className="flex items-start gap-2 text-xs text-neutral-600 dark:text-neutral-300"><input type="checkbox" checked={compressImages} onChange={e=>setCompressImages(e.target.checked)} className="mt-0.5"/><span>Reduzir fotos grandes antes de enviar</span></label>
            </fieldset>
          </details>

          <label className="flex items-start gap-3 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
            <input type="checkbox" checked={shareByLink} disabled={isUploading} onChange={e=>setShareByLink(e.target.checked)} className="mt-0.5 shrink-0"/>
            <span>Estes arquivos podem ser abertos e repassados por quem receber o link.</span>
          </label>

          </>}
          {isUploading && <div className="space-y-3">
            <p role="status" className="text-sm font-semibold">{completedCount} de {files.length} arquivo(s) concluído(s)</p>
            {Object.entries(activeTransfers).map(([id,item])=><div key={id} className="upload-status rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2"><p className="min-w-0 break-words text-sm font-semibold">{item.name}</p><Loader2 size={16} className="shrink-0 animate-spin text-blue-500"/></div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">{item.compressing ? 'Reduzindo a foto para enviar menos dados…' : !item.status ? 'Preparando o arquivo…' : item.status.phase === 'opening' ? 'Conectando ao Drive…' : item.status.phase === 'publishing' ? 'Transferência concluída. Disponibilizando o link…' : item.status.phase === 'complete' ? 'Arquivo disponível na biblioteca.' : 'Transferindo para o Drive…'}</p>
              {item.status?.phase === 'transferring' && <>
                <div className="flex justify-between gap-2 text-xs tabular-nums"><span>{formatBytes(item.status.confirmedBytes)} de {formatBytes(item.status.totalBytes)}</span><strong>{Math.floor(item.status.confirmedBytes / item.status.totalBytes * 100)}%</strong></div>
                <div role="progressbar" aria-label={`Envio de ${item.name}`} aria-valuemin={0} aria-valuemax={item.status.totalBytes} aria-valuenow={item.status.confirmedBytes} className="h-2 rounded-full bg-blue-100 dark:bg-blue-950 overflow-hidden"><div className="h-full rounded-full bg-blue-600 transition-[width]" style={{width:`${item.status.confirmedBytes/item.status.totalBytes*100}%`}}/></div>
              </>}
            </div>)}
            <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">Mantenha esta página aberta. Arquivos pequenos podem ser enviados em dupla; vídeos grandes usam a conexão um de cada vez.</p>
          </div>}
          {!isUploading&&report.length>0&&<section ref={resultPanel} aria-label="Resultado dos envios" className="space-y-3 rounded-2xl border border-neutral-200 p-3 dark:border-neutral-700">
            <h3 className="text-sm font-bold">{files.length?(paused?'Envio pausado':'Envio interrompido'):'Envio concluído'}</h3>
            {uploadError && <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/30 p-3 text-xs leading-relaxed text-rose-700 dark:text-rose-300">{uploadError}</p>}
            <p role="status" className="text-xs text-neutral-600 dark:text-neutral-300">Na biblioteca: {report.filter(item=>item.outcome==='complete').length} · Pendentes: {files.length}</p>
            <ul className="space-y-2">
              {report.map((item, index) => (
                <li key={index} className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800">
                  <p className="break-words text-xs font-semibold">{item.file.name}</p>
                  <p className={`mt-1 text-xs ${item.outcome === 'complete' ? 'text-emerald-700 dark:text-emerald-300' : 'text-neutral-600 dark:text-neutral-300'}`}>
                    {item.quota ? 'Falta espaço no Google Drive para este arquivo. Libere espaço antes de retomar ou escolha um arquivo menor.' :
                      item.expired ? 'A sessão de envio expirou. Confira a biblioteca antes de reiniciar este arquivo do zero.' :
                      item.outcome === 'complete' ? 'Disponível na biblioteca' :
                      item.outcome === 'publication-pending' ? 'Arquivo transferido. Falta confirmar a publicação. Retomar não envia o arquivo novamente.' :
                      item.outcome === 'waiting' ? 'Ainda não começou' :
                      item.outcome === 'paused' ? 'Transferência pausada.' :
                      item.phase === 'opening' ? 'Não foi possível iniciar o envio. Nenhum dado deste arquivo foi transferido.' :
                      item.phase === 'transferring' ? 'A transferência para o Drive foi interrompida. Retome para conferir o progresso salvo.' :
                      'Não foi possível concluir. Tente novamente.'}
                  </p>
                  {!!item.confirmedBytes && !!item.totalBytes && (
                    <div className="mt-2 space-y-1">
                      <div className="flex justify-between gap-2 text-xs tabular-nums">
                        <span>{formatBytes(item.confirmedBytes)} de {formatBytes(item.totalBytes)} confirmados</span>
                        <strong>{Math.floor(100 * item.confirmedBytes / item.totalBytes)}%</strong>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-blue-100 dark:bg-blue-950">
                        <div className="h-full rounded-full bg-blue-600" style={{width: `${100 * item.confirmedBytes / item.totalBytes}%`}}/>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {files.length>0&&<p className="text-xs text-neutral-500">Mantenha esta aba aberta. Só os arquivos pendentes entrarão na próxima tentativa.</p>}
          </section>}
          {offline&&<p role="status" className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">Sem conexão. Os arquivos desta página continuam na fila; retome quando a internet voltar.</p>}

        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-neutral-100 dark:border-neutral-800 p-4 shrink-0">
          <button type="button" disabled={Boolean(recovering)} onClick={()=>isUploading ? request.current?.abort() : onClose()} className="px-4 py-3 text-xs font-semibold text-neutral-600 dark:text-neutral-300">{isUploading ? 'Pausar' : 'Fechar'}</button>
          <button type="button" onClick={handleStartUpload} disabled={isUploading || Boolean(recovering) || offline || !files.length || !shareByLink || warnings.size>0&&!duplicateConsent} className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-5 py-3 text-xs font-bold text-white disabled:opacity-40 disabled:cursor-not-allowed">
            {isUploading ? <Loader2 size={16} className="animate-spin"/> : <Upload size={16}/>}
            {isUploading ? 'Enviando…' : needsRestart ? (files.length === 1 ? 'Reiniciar envio' : 'Tentar novamente') : report.length&&files.length ? (files.length === 1 ? 'Retomar envio' : `Retomar ${files.length} pendentes`) : 'Enviar arquivos'}
          </button>
        </footer>
      </section>
    </div>
  );
};
