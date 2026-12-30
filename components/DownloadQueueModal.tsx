import {useDialogFocus} from '../hooks/useDialogFocus';
import {useDialogEscape} from '../hooks/useDialogEscape';
import React, {useEffect, useRef, useState} from 'react';
import {Download, X, ExternalLink, Pause, Files} from 'lucide-react';
import type {MediaItem} from '../types';
import {needsVisibleDownload, requestNativeDownload, browserDownloadUrl} from '../services/nativeDownload';
import {useBodyScrollLock} from '../hooks/useBodyScrollLock';

export function DownloadQueueModal({files,onClose,initialRequestedIds=[],autoStart=false}:{files:MediaItem[];onClose:()=>void;initialRequestedIds?:string[];autoStart?:boolean}) {
  const [requested,setRequested] = useState<Set<string>>(()=>new Set(initialRequestedIds));
  const [errors,setErrors] = useState<Record<string,string>>({});
  const [running,setRunning] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [paused, setPaused] = useState(!navigator.onLine);
  const epoch = useRef(0);
  const runningRef = useRef(false);
  useBodyScrollLock(true);
  const dialogRef = useDialogFocus<HTMLElement>(true);
  useDialogEscape(true, ()=>{if(!runningRef.current)onClose()});
  useEffect(()=>()=>{epoch.current++;runningRef.current=false;},[]);
  const pause = () => {
    epoch.current++;
    runningRef.current = false;
    setRunning(false);
    setPaused(true);
  };
  useEffect(() => {
    const disconnected = () => { setOffline(true); pause(); };
    const connected = () => setOffline(false);
    window.addEventListener('offline', disconnected);
    window.addEventListener('online', connected);
    return () => {
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('online', connected);
    };
  }, []);
  const request = (file:MediaItem) => {
    if (!navigator.onLine) { setOffline(true); pause(); return; }
    try {
      requestNativeDownload(file.downloadUrl,file.name,file.sizeBytes);
      setRequested(previous=>new Set(previous).add(file.id));
      setErrors(previous=>{const next={...previous};delete next[file.id];return next;});
    } catch(error) {setErrors(previous=>({...previous,[file.id]:error instanceof Error ? error.message : 'Não foi possível solicitar o arquivo.'}));}
  };
  const requestAll = async (initialDelay=0) => {
    if (runningRef.current || !navigator.onLine) return;
    setPaused(false);
    runningRef.current=true;
    const run = ++epoch.current;setRunning(true);
    const remaining=files.filter(file=>!requested.has(file.id) && !needsVisibleDownload(file.sizeBytes));
    if(initialDelay)await new Promise(resolve=>setTimeout(resolve,initialDelay));
    for(let i=0;i<remaining.length;i++) {
      if(epoch.current!==run)break;
      request(remaining[i]);
      // Space browser requests, not simulated download progress/completion.
      if(i<remaining.length-1)await new Promise(resolve=>setTimeout(resolve,1200));
    }
    if(epoch.current===run){runningRef.current=false;setRunning(false);}
  };
  useEffect(()=>{
    if(!autoStart || !navigator.onLine)return;
    // Deferring the effect lets StrictMode cancel its rehearsal without duplicates.
    const initialEpoch=epoch.current;
    const timer=setTimeout(()=>{if(epoch.current===initialEpoch)void requestAll(1200);},0);
    return()=>clearTimeout(timer);
  },[autoStart]);

  const remainingCount = files.filter(file=>!requested.has(file.id) && !needsVisibleDownload(file.sizeBytes)).length;
  const automatic = files.find(file=>!requested.has(file.id) && !needsVisibleDownload(file.sizeBytes));
  const next = automatic ?? files.find(file=>!requested.has(file.id));
  const resumeLabel = remainingCount === 1 ? 'Retomar 1 pendente' : `Retomar ${remainingCount} pendentes`;
  return <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 bg-black/60 backdrop-blur-sm">
    <section ref={dialogRef} role="dialog" aria-modal="true" aria-label="Baixar arquivos separados" className="workspace-dialog max-w-lg w-full flex flex-col overflow-hidden text-neutral-900 dark:text-neutral-100">
      <header className="p-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3 shrink-0"><div><p className="eyebrow mb-1">Sem compactar</p><h2 className="text-lg font-bold flex items-center gap-2"><Files size={20} className="text-blue-500"/>Baixar arquivos separados</h2></div><button className="icon-button" aria-label="Fechar downloads" onClick={()=>{pause();onClose();}}><X size={18}/></button></header>
      <div className="shrink-0 border-b border-neutral-200 px-5 py-3 dark:border-neutral-800" role="status">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
          <span>{offline && next ? 'Fila pausada · sem conexão' : paused && next ? 'Fila pausada' : 'Solicitações ao navegador'}</span>
          <span>{requested.size} de {files.length}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
          <div className="h-full rounded-full bg-blue-600" style={{width: `${100 * requested.size / files.length}%`}}/>
        </div>
        {next && (offline || paused) && <p className="mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
          {offline ? 'Quando a internet voltar, retome os arquivos pendentes.' : 'Você pode continuar sem repetir as solicitações anteriores.'}
        </p>}
      </div>
      <div className="dialog-scroll min-h-0 overflow-y-auto p-5 space-y-4">
        <p className="text-xs leading-relaxed text-neutral-500">O navegador pode pedir permissão para vários downloads. Confira os arquivos salvos na lista de downloads.</p>

        {files.some(file=>needsVisibleDownload(file.sizeBytes)) && <p className="text-xs font-semibold">Arquivos a partir de 100 MB abrem em outra aba. Baixe um por vez para conferir o aviso do Google.</p>}
        <ul className="space-y-2">{files.map(file=><li key={file.id} className="rounded-xl border border-neutral-200 dark:border-neutral-700 p-3 space-y-2">
          <div className="flex items-center gap-3"><div className="min-w-0 flex-1"><p className="text-sm font-semibold break-words">{file.name}</p><p className="text-[11px] mt-1 text-neutral-500">{requested.has(file.id)?'Solicitado · confira os downloads do navegador':file.size || 'Pronto para solicitar'}</p></div><button disabled={running || offline} className="icon-button" aria-label={`Baixar ${file.name}`} onClick={()=>request(file)}><Download size={17}/></button></div>
          {errors[file.id] && <p role="alert" className="text-xs text-rose-500">{errors[file.id]}</p>}
          {requested.has(file.id) && <a href={browserDownloadUrl(file.downloadUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400">Não iniciou? Verificar no Google<ExternalLink size={12}/></a>}
        </li>)}</ul>
        <p className="text-[11px] leading-relaxed text-neutral-500">O app não consegue confirmar se o arquivo foi salvo. Arquivos grandes podem exigir uma confirmação do Google; nesse caso, use o link de verificação do arquivo.</p>
      </div>
      <footer className="p-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap justify-end gap-2 shrink-0">
        {running ? <button className="secondary-button" onClick={pause}><Pause size={16}/>Pausar fila</button> : !next ? <button className="primary-button" onClick={onClose}>Fechar</button> : <><button className="secondary-button disabled:opacity-40" disabled={!next || offline} onClick={()=>{if(next)request(next);}}>{automatic ? 'Baixar próximo' : 'Abrir próximo no Google'}</button>{automatic && <button className="primary-button disabled:opacity-40" disabled={!next || offline} onClick={()=>{void requestAll();}}><Download size={16}/>{paused ? resumeLabel : (files.some(file=>needsVisibleDownload(file.sizeBytes)) ? 'Baixar menores de 100 MB' : 'Baixar todos separados')}</button>}</>}
      </footer>
    </section>
  </div>;
}
