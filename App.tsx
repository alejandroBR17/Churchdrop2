import {useCallback, useState, useEffect, useRef} from 'react';
import {Plus, Search, RefreshCw, Loader2, Sparkles, ChevronDown, ChevronUp, Folder} from 'lucide-react';
import {clearDownloadRequests} from './services/downloadRequests';
import {useLibraryView} from './hooks/useLibraryView';
import {useLibraryFiles} from './hooks/useLibraryFiles';
import {useAppPreferences} from './hooks/useAppPreferences';
import {useMediaDownloads} from './hooks/useMediaDownloads';
import {CategoryTabs} from './components/CategoryTabs';
import type {MediaItem, ToastState, ViewMode, ShowToast} from './types';
import {DownloadQueueModal} from './components/DownloadQueueModal';
import { Toast } from './components/Toast';
import { Header } from './components/Header';
import { DesktopSidebar } from './components/DesktopSidebar';
import { MediaCard } from './components/MediaCard';
import { MediaViewerModal } from './components/MediaViewerModal';
import { UploadModal } from './components/UploadModal';
import { HolyricsFormatterModal } from './components/HolyricsFormatterModal';
import { BatchActionBar } from './components/BatchActionBar';
import { QuickShareModal } from './components/QuickShareModal';
import { StorageStatsModal } from './components/StorageStatsModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { RenameModal } from './components/RenameModal';
import { ConfirmModal } from './components/ConfirmModal';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileSidebarDrawer } from './components/MobileSidebarDrawer';
const GOLD_TEXT_CLASS = "text-amber-600 dark:text-univer-gold";

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [items, setItems] = useState<MediaItem[]>([]);
  // Modals & Active Viewers
  const [viewerItem, setViewerItem] = useState<MediaItem | null>(null);
  const [activeAudioItem, setActiveAudioItem] = useState<MediaItem | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showHolyricsModal, setShowHolyricsModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showMobileSidebar, setShowMobileSidebar] = useState(false);
  // Toast System
  const [toast, setToast] = useState<ToastState>({ show: false, message: '', type: 'info' });

  const showToast = useCallback<ShowToast>((message, type, duration = 3500) => {
    setToast({show: true, message, type, duration});
  }, []);
  const dismissToast = () => setToast(previous => ({...previous, show: false}));
  const {isDarkMode, toggleTheme, os, deferredPrompt, handleInstallClick} = useAppPreferences(showToast);
  const {
    selectedDay, resolvedDay, setSelectedDay, changeDay, days, resetFilters,
    activeFilter, setActiveFilter, searchTerm, setSearchTerm, counts, filteredItems,
    selectedItems, selectedIds, setSelectedIds, handleToggleSelect, handleSelectAll,
    handleClearSelection, toggleFromViewer, groupedItems, sortedEventNames,
    collapsedGroups, toggleGroupCollapse, visibleItemLimit, setVisibleItemLimit,
  } = useLibraryView(items, showToast);
  const {
    requestedDownloads, downloadQueue, closeQueue, handleDownload,
    handleSeparateDownloads, handleBulkCopyLinks,
  } = useMediaDownloads(items, selectedItems, showToast);
  const {
    readyToRecover, isLoading, isRefreshing, listError, loadingStage, loadFiles,
    preservingId, handlePreservation, itemToRename, setItemToRename, handleConfirmRename,
    itemToDelete, setItemToDelete, isBulkDeleteConfirm, setIsBulkDeleteConfirm,
    isDeleting, handleConfirmDelete, interrupted, dismissReport,
  } = useLibraryFiles({
    items, setItems, selectedIds, setSelectedIds, selectedDay, resolvedDay,
    setSelectedDay, showToast, dismissToast,
    paused: Boolean(showUploadModal || viewerItem || downloadQueue || showStatsModal || showHolyricsModal),
  });

  const report = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (interrupted) report.current?.scrollIntoView({block: 'start'});
  }, [interrupted]);
  // Media Viewer Navigation
  const currentViewerIndex = viewerItem ? filteredItems.findIndex(i => i.id === viewerItem.id) : -1;
  const hasNextViewer = currentViewerIndex !== -1 && currentViewerIndex < filteredItems.length - 1;
  const hasPrevViewer = currentViewerIndex > 0;

  const handleNextViewer = () => {
    if (hasNextViewer) setViewerItem(filteredItems[currentViewerIndex + 1]);
  };

  const handlePrevViewer = () => {
    if (hasPrevViewer) setViewerItem(filteredItems[currentViewerIndex - 1]);
  };

  // Open Media or Play Audio
  const handleViewMedia = (item: MediaItem) => {
    if (item.type === 'audio') {
      setActiveAudioItem(item);
    } else {
      setViewerItem(item);
    }
  };

  return (
    <div className="app-shell min-h-screen bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 flex flex-col font-sans antialiased transition-colors duration-200 select-none">

      {/* Toast Notification */}
      {toast.show && (
        <Toast
          show={toast.show}
          message={toast.message}
          type={toast.type}
          duration={toast.duration}
          onClose={dismissToast}
        />
      )}

      {/* Desktop Sidebar */}
      <DesktopSidebar
        activeFilter={activeFilter}
        setActiveFilter={setActiveFilter}
        setSearchTerm={setSearchTerm}
        setShowShortcuts={setShowShortcutsModal}
        setShowHolyricsModal={setShowHolyricsModal}
        setShowStatsModal={setShowStatsModal}
        deferredPrompt={deferredPrompt}
        handleInstallClick={handleInstallClick}
        toggleTheme={toggleTheme}
        isDarkMode={isDarkMode}
        GOLD_TEXT_CLASS={GOLD_TEXT_CLASS}
        counts={counts}
      />

      {/* Main Container Area */}
      <div className={`flex-1 md:pl-64 flex flex-col ${activeAudioItem ? 'pb-[32rem] md:pb-96' : selectedIds.length ? 'pb-48 md:pb-32' : 'pb-24 md:pb-12'}`}>

        {/* Sticky Header */}
        <Header
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          viewMode={viewMode}
          setViewMode={setViewMode}
          activeFilter={activeFilter}
          setActiveFilter={setActiveFilter}
          onRefresh={() => loadFiles('manual')}
          isRefreshing={isRefreshing}
          onOpenUpload={() => setShowUploadModal(true)}
          onOpenShare={() => setShowShareModal(true)}
          onOpenStats={() => setShowStatsModal(true)}
          onOpenHolyrics={() => setShowHolyricsModal(true)}
          isDarkMode={isDarkMode}
          toggleTheme={toggleTheme}
          selectedCount={selectedIds.length}
          totalCount={filteredItems.length}
          onSelectAll={handleSelectAll}
          onClearSelection={handleClearSelection}
          GOLD_TEXT_CLASS={GOLD_TEXT_CLASS}
        />

        {/* 2-Step Loading Status Banner */}
        {loadingStage !== 'idle' && (
          <div className="bg-gradient-to-r from-purple-600 to-univer-blue text-white text-xs px-4 py-2 flex items-center justify-between animate-in fade-in slide-in-from-top-1 duration-200 shadow-sm z-20">
            <div className="flex items-center gap-2.5 font-bold">
              <Loader2 size={15} className="animate-spin" />
              <span>
                {loadingStage === 'stage1_cache'
                  ? 'Preparando a biblioteca…'
                  : 'Consultando arquivos no Drive…'}
              </span>
            </div>
            <span className="text-[10px] font-mono tracking-wider uppercase bg-white/20 px-2.5 py-0.5 rounded-full font-extrabold">
              Passo {loadingStage === 'stage1_cache' ? '1/2' : '2/2'}
            </span>
          </div>
        )}

        {/* Content Body */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-6">
          <section className="library-intro mb-4 sm:mb-7 flex flex-wrap items-end justify-between gap-5">
            <div><p className="eyebrow mb-2 hidden sm:block">Organize. Compartilhe. Projete.</p><h1 className="text-2xl sm:text-4xl font-bold tracking-tight">Sua biblioteca<span className="text-blue-500">.</span></h1><p className="hidden sm:block mt-3 text-sm text-neutral-500 dark:text-neutral-400 max-w-md leading-relaxed">Os materiais da igreja, prontos para encontrar e levar à projeção.</p></div>
            <div className="library-summary flex gap-6" role="group" aria-label="Resumo dos resultados"><div><strong>{filteredItems.length}</strong><span>{filteredItems.length===1?'arquivo':'arquivos'}</span></div><div><strong>{sortedEventNames.length}</strong><span>{sortedEventNames.length===1?'evento':'eventos'}</span></div></div>
          </section>
          <section aria-label="Arquivos por dia" className="day-panel mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4">
            <label className="min-w-0 flex-1 text-xs font-semibold">Dia de envio
              <select aria-label="Dia de envio" value={selectedDay} onChange={event => changeDay(event.target.value)} className="mt-2 block w-full min-w-0 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 px-3 py-2.5 text-sm">
                <option value="recent">{days[0] ? `Mais recente · ${days[0].label}` : 'Dia mais recente'}</option>
                {days.filter(day=>day.key!==days[0]?.key || day.key===selectedDay).map(day=><option key={day.key} value={day.key}>{day.label} · {day.count} arquivo(s)</option>)}
                <option value="all">Todos os dias · biblioteca inteira</option>
              </select>
            </label>
            <div className="day-actions flex flex-wrap gap-2">
              <button type="button" disabled={!filteredItems.length} aria-label={`Selecionar ${filteredItems.length} arquivos dos resultados`} onClick={handleSelectAll} className="rounded-xl bg-blue-600 px-4 py-3 text-xs font-semibold text-white disabled:opacity-40">
                Selecionar ({filteredItems.length})
              </button>
              {items.length>0 && (resolvedDay || activeFilter!=='all' || searchTerm.trim()) && <button type="button" onClick={resetFilters} className="secondary-button">Ver todos ({items.length})</button>}
            </div>
            <div className="w-full space-y-2">
              <p role="status" className="text-xs leading-relaxed text-neutral-500">Mostrando {filteredItems.length} de {items.length} {items.length===1?'arquivo':'arquivos'} · {resolvedDay ? resolvedDay.split('-').reverse().join('/') : 'Todos os dias'}</p>
              {requestedDownloads.size>0 && <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-neutral-500"><span>Marcações de download nesta aba</span><button type="button" disabled={Boolean(downloadQueue)} onClick={clearDownloadRequests} aria-label="Limpar marcações de download" className="min-h-11 rounded-xl px-3 font-semibold text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950 disabled:opacity-40">Limpar marcações</button></div>}
            </div>
          </section>
          {readyToRecover > 0 && !listError && <section aria-label="Recuperar envios" className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-blue-300 bg-blue-50 p-3 text-sm text-blue-950 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-100">
            <p className="min-w-0 flex-1">{readyToRecover === 1 ? 'Um arquivo já chegou ao Drive.' : `${readyToRecover} arquivos já chegaram ao Drive.`} Revise antes de compartilhar. Não precisa enviar de novo.</p>
            <button className="secondary-button" type="button" onClick={() => setShowUploadModal(true)}>Revisar envios pendentes</button>
          </section>}
          <CategoryTabs active={activeFilter} counts={counts} onChange={setActiveFilter} />
          {listError && <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            <p className="min-w-0 flex-1">{listError}</p>
            <button type="button" disabled={isRefreshing} onClick={() => loadFiles('manual')} className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-current px-3 py-2 font-semibold disabled:opacity-50"><RefreshCw size={16}/>Tentar novamente</button>
          </div>}

          {interrupted && (
            <div ref={report} role="alert" className="scroll-mt-56 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
              <div className="min-w-0 flex-1 basis-64 break-words">
                <strong>Exclusão interrompida</strong>
                <p>Na lixeira: {interrupted.done} · Sem confirmação: 1 ({interrupted.name}) · Não processados: {interrupted.pending}</p>
                <p>Atualize a biblioteca e confira a seleção antes de tentar novamente.</p>
              </div>
              <button className="secondary-button" onClick={dismissReport}>Fechar aviso</button>
            </div>
          )}
          {/* Loading Skeleton */}
          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
                <div key={i} className="bg-white dark:bg-neutral-900 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800 animate-pulse space-y-3">
                  <div className="aspect-video w-full bg-neutral-200 dark:bg-neutral-800 rounded-xl" />
                  <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-3/4" />
                  <div className="h-3 bg-neutral-200 dark:bg-neutral-800 rounded w-1/2" />
                </div>
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            /* Empty State */
            <div className="library-empty flex flex-col items-center justify-center p-8 sm:p-12 text-center my-8 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200/80 dark:border-neutral-800/80 shadow-sm max-w-lg mx-auto">
              <div className="w-16 h-16 rounded-2xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-400 mb-4">
                <Search size={32} />
              </div>
              <h3 className="text-base font-bold text-neutral-800 dark:text-neutral-200 mb-1">
                {listError && items.length === 0 ? 'Biblioteca indisponível' : 'Nenhum arquivo encontrado'}
              </h3>
              <p className="text-xs text-neutral-400 max-w-xs mb-6">
                {listError && items.length === 0
                  ? 'Use Tentar novamente para consultar os arquivos no servidor.'
                  : searchTerm
                  ? `Nenhum resultado para "${searchTerm}". Tente buscar outro termo.`
                  : 'A biblioteca de mídias está vazia. Comece enviando novos arquivos.'}
              </p>
              {!listError && <button
                onClick={() => setShowUploadModal(true)}
                className="flex items-center gap-2 bg-univer-blue hover:bg-blue-600 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-all shadow-md shadow-blue-500/20"
              >
                <Plus size={16} />
                <span>Enviar Primeira Mídia</span>
              </button>}
            </div>
          ) : (
            /* Media Cards Accordions grouped by Event */
            <div className="space-y-8">
              {sortedEventNames.map(eventName => {
                const groupList = groupedItems[eventName];
                const isCollapsed = collapsedGroups[eventName];
                const visibleGroupList = groupList.slice(0, visibleItemLimit);
                const hasMoreItems = groupList.length > visibleItemLimit;

                return (
                  <section key={eventName} className="space-y-3">

                    {/* Event Group Banner Header */}
                    <div
                      className="event-heading relative flex items-center justify-between gap-3 p-3.5 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 shadow-xs cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors select-none"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="shrink-0 w-8 h-8 rounded-xl bg-univer-blue/10 text-univer-blue flex items-center justify-center font-bold">
                          <Folder size={18} />
                        </div>
                        <div>
                          <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                            <button type="button" aria-expanded={!isCollapsed} onClick={() => toggleGroupCollapse(eventName)}
                              className="event-toggle text-left [overflow-wrap:anywhere]">{eventName}</button>
                          </h2>
                          <span className="text-[11px] text-neutral-400 font-semibold">
                            {groupList.length} {groupList.length===1?'arquivo':'arquivos'}
                          </span>
                        </div>
                      </div>

                      <span aria-hidden="true" className="p-1.5 text-neutral-500">
                        {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
                      </span>
                    </div>

                    {/* Group Grid or List */}
                    {!isCollapsed && (
                      <>
                        <div className={
                          viewMode === 'grid'
                            ? "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 animate-in fade-in duration-200"
                            : "space-y-2 animate-in fade-in duration-200"
                        }>
                          {visibleGroupList.map(item => (
                            <MediaCard
                              key={item.id}
                              item={item}
                              isSelected={selectedIds.includes(item.id)}
                              downloadRequested={requestedDownloads.has(item.id)}
                              hasSelection={selectedIds.length > 0}
                              onToggle={handleToggleSelect}
                              onDelete={(id) => {
                                setItemToDelete(id);
                                setIsBulkDeleteConfirm(false);
                              }}
                              onRename={(item) => setItemToRename(item)}
                              onPreserve={handlePreservation}
                              isPreserving={preservingId === item.id}
                              preservationDisabled={Boolean(preservingId) || isRefreshing}
                              onDownload={(url) => handleDownload(url)}
                              onView={handleViewMedia}
                              onShare={(item) => {
                                navigator.clipboard.writeText(item.downloadUrl || item.url);
                                showToast('Link do arquivo copiado!', 'success');
                              }}
                            />
                          ))}
                        </div>

                        {/* Progressive Batch Loading Button (Passo 2/2) */}
                        {hasMoreItems && (
                          <div className="pt-3 flex flex-wrap items-center justify-center gap-2">
                            <button
                              onClick={() => setVisibleItemLimit(prev => prev + 12)}
                              className="px-4 py-2 rounded-xl bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 text-xs font-bold transition-all border border-purple-200 dark:border-purple-800/60 flex items-center gap-2 shadow-xs active:scale-95 cursor-pointer"
                            >
                              <Sparkles size={14} />
                              <span>Mais 12 mídias (+{Math.min(12, groupList.length - visibleItemLimit)})</span>
                            </button>
                            <button
                              onClick={() => setVisibleItemLimit(groupList.length)}
                              className="px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs font-bold transition-all border border-neutral-200 dark:border-neutral-700 flex items-center gap-1.5 shadow-xs active:scale-95 cursor-pointer"
                            >
                              <span>Exibir todas ({groupList.length})</span>
                            </button>
                          </div>
                        )}
                      </>
                    )}

                  </section>
                );
              })}
            </div>
          )}

        </main>

      </div>

      {downloadQueue && <DownloadQueueModal files={downloadQueue.files} initialRequestedIds={downloadQueue.requestedIds} autoStart onClose={closeQueue}/>}
      {/* Floating Batch Action Toolbar */}
      <BatchActionBar
        selectedCount={selectedIds.length}
        totalCount={filteredItems.length}
        onSelectAll={handleSelectAll}
        onClearSelection={handleClearSelection}
        onBulkDownload={handleSeparateDownloads}
        onBulkDelete={() => setIsBulkDeleteConfirm(true)}
        onBulkCopyLinks={handleBulkCopyLinks}
      />

      {/* Bottom Audio Player Bar */}
      <AudioPlayerBar
        item={activeAudioItem}
        raised={selectedIds.length > 0}
        onClose={() => setActiveAudioItem(null)}
        onDownload={handleDownload}
      />

      {/* Media Viewer Modal */}
      <MediaViewerModal
        item={viewerItem}
        isSelected={Boolean(viewerItem&&selectedIds.includes(viewerItem.id))}
        selectedCount={selectedIds.length}
        onToggleSelection={() => toggleFromViewer(viewerItem)}
        onClose={() => setViewerItem(null)}
        onNext={handleNextViewer}
        onPrev={handlePrevViewer}
        hasNext={hasNextViewer}
        hasPrev={hasPrevViewer}
        onDownload={handleDownload}
        showToast={showToast}
      />

      {/* Upload Modal */}
      <UploadModal
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        onSuccess={() => loadFiles('upload')}
        showToast={showToast}
      />

      {/* Holyrics Formatter Modal */}
      <HolyricsFormatterModal
        isOpen={showHolyricsModal}
        onClose={() => setShowHolyricsModal(false)}
        showToast={showToast}
      />

      {/* Quick Share QR Modal */}
      <QuickShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        showToast={showToast}
      />

      {/* Storage Diagnostics Modal */}
      <StorageStatsModal
        isOpen={showStatsModal}
        onClose={() => setShowStatsModal(false)}
        totalCount={items.length}
        counts={counts}
        showToast={showToast}
        onRefresh={() => loadFiles('manual')}
      />

      {/* Keyboard Shortcuts Modal */}
      <ShortcutsModal
        isOpen={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
      />

      {/* Rename File Modal */}
      <RenameModal
        item={itemToRename}
        onClose={() => setItemToRename(null)}
        onConfirm={handleConfirmRename}
        showToast={showToast}
      />

      {/* Confirm Delete Dialog */}
      <ConfirmModal
        isOpen={Boolean(itemToDelete) || isBulkDeleteConfirm}
        title={isDeleting ? 'Enviando para a lixeira…' : isBulkDeleteConfirm ? `Excluir ${selectedIds.length} arquivo(s)?` : 'Excluir arquivo?'}
        message="Esta ação enviará o arquivo para a lixeira do Google Drive e removerá o acesso rápido."
        confirmText="Sim, Excluir"
        cancelText="Cancelar"
        isDanger={true}
        isLoading={isDeleting}
        onClose={() => {
          setItemToDelete(null);
          setIsBulkDeleteConfirm(false);
        }}
        onConfirm={handleConfirmDelete}
      />

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav
        activeFilter={activeFilter}
        setActiveFilter={setActiveFilter}
        onOpenUpload={() => setShowUploadModal(true)}
        onOpenHolyrics={() => setShowHolyricsModal(true)}
        setSidebarOpen={setShowMobileSidebar}
        sidebarOpen={showMobileSidebar}
        GOLD_TEXT_CLASS={GOLD_TEXT_CLASS}
        os={os}
      />

      {/* Mobile Sidebar Drawer */}
      <MobileSidebarDrawer
        isOpen={showMobileSidebar}
        onClose={() => setShowMobileSidebar(false)}
        activeFilter={activeFilter}
        setActiveFilter={setActiveFilter}
        onOpenHolyrics={() => setShowHolyricsModal(true)}
        onOpenStats={() => setShowStatsModal(true)}
        onOpenShortcuts={() => setShowShortcutsModal(true)}
        toggleTheme={toggleTheme}
        isDarkMode={isDarkMode}
        GOLD_TEXT_CLASS={GOLD_TEXT_CLASS}
        deferredPrompt={deferredPrompt}
        handleInstallClick={handleInstallClick}
      />

    </div>
  );
}
