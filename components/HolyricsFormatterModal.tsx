import {useDialogFocus} from '../hooks/useDialogFocus';
import React, {useEffect, useMemo, useState} from 'react';
import {X, Music, Copy, Check, Undo2, Redo2} from 'lucide-react';
import {useBodyScrollLock} from '../hooks/useBodyScrollLock';
import {useDialogEscape} from '../hooks/useDialogEscape';
import {prepareSongs} from '../services/songbook';

interface HolyricsFormatterModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (message: string, type: 'success' | 'error' | 'info') => void;
}

const initial = {
  source: '',
  active: 0,
  titles: {} as Record<number, string>,
  overrides: {} as Record<number, 'keep' | 'remove'>,
  removeCredits: true,
  removeSections: true,
  removeSymbols: true,
  removeChords: true,
  linesPerSlide: 2,
};
type Edition = typeof initial;

export const HolyricsFormatterModal: React.FC<HolyricsFormatterModalProps> = ({
  isOpen,
  onClose,
  showToast,
}) => {
  const [history, setHistory] = useState({past: [] as Edition[], current: initial, future: [] as Edition[]});
  const {past, current, future} = history;
  const {
    source,
    active,
    titles,
    overrides,
    removeCredits,
    removeSections,
    removeSymbols,
    removeChords,
    linesPerSlide,
  } = current;
  const [draft, setDraft] = useState<Edition | null>(null);
  const edit = (changes: Partial<Edition>) =>
    setHistory((h) => ({
      past: [...h.past.slice(-24), h.current],
      current: {...h.current, ...changes},
      future: [],
    }));
  const undo = () => {
    if (past.length)
      setHistory({past: past.slice(0, -1), current: past[past.length - 1], future: [current, ...future]});
  };
  const redo = () => {
    if (future.length) setHistory({past: [...past, current], current: future[0], future: future.slice(1)});
  };
  const [copied, setCopied] = useState<'title' | 'lyrics' | null>(null);
  const [reviewLimit, setReviewLimit] = useState(20);
  const result = useMemo(
    () =>
      prepareSongs(source, {
        removeCredits,
        removeSections,
        removeSymbols,
        removeChords,
        linesPerSlide,
        overrides,
      }),
    [source, removeCredits, removeSections, removeSymbols, removeChords, linesPerSlide, overrides],
  );
  const index = Math.min(active, Math.max(0, result.songs.length - 1));
  const song = result.songs[index];
  const title = titles[index] ?? song?.title ?? '';
  useEffect(() => setCopied(null), [title, song?.lyrics]);
  const blocks = useMemo(() => song?.lyrics.split('\n\n').filter(Boolean) ?? [], [song?.lyrics]);
  const updateSource = (text: string) => {
    edit({source: text, active: 0, titles: {}, overrides: {}});
    setReviewLimit(20);
  };
  const overrideLine = (line: number, action?: 'keep' | 'remove') => {
    const next = {...overrides};
    if (action) next[line] = action;
    else delete next[line];
    edit({overrides: next});
  };
  const copy = async (kind: 'title' | 'lyrics') => {
    const value = kind === 'title' ? title : song?.lyrics;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      showToast(kind === 'title' ? 'Nome copiado.' : 'Letra copiada.', 'success');
    } catch {
      showToast('Não foi possível copiar. Selecione o texto e copie manualmente.', 'error');
    }
  };
  useBodyScrollLock(isOpen);
  const dialogRef = useDialogFocus<HTMLElement>(isOpen);
  useDialogEscape(isOpen, onClose);
  useEffect(() => {
    if (!isOpen) return;
    const handle = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && song?.lyrics) {
        e.preventDefault();
        void copy('lyrics');
      }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  });
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm">
      <section
        ref={dialogRef} role="dialog"
        aria-modal="true"
        aria-label="Formatador Holyrics"
        className="workspace-dialog w-full max-w-6xl max-h-[92dvh] overflow-hidden flex flex-col bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100"
      >
        <header className="flex items-center justify-between gap-3 p-3 sm:px-5 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="rounded-2xl bg-blue-50 dark:bg-blue-950/40 p-3 text-blue-500">
              <Music size={20} />
            </span>
            <div>
              <h2 className="text-base font-bold">Letras para o Holyrics</h2>
              <p className="mt-1 text-xs text-neutral-500">Cole o texto, revise e copie a letra.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar formatador"
            className="shrink-0 rounded-xl p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <X size={20} />
          </button>
        </header>
        <div className="dialog-scroll min-h-0 overflow-y-auto p-3 sm:px-5 space-y-3">
          <div className="flex items-center flex-wrap gap-1 sm:gap-3 text-xs font-semibold">
            <label className="flex items-center gap-2">
              <span className="inline">Blocos</span>
              <select
                aria-label="Linhas por bloco"
                className="border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-2"
                value={linesPerSlide}
                onChange={(e) => edit({linesPerSlide: Number(e.target.value)})}
              >
                <option value={2}>2 linhas</option>
                <option value={3}>3 linhas</option>
                <option value={4}>4 linhas</option>
                <option value={0}>Estrofes</option>
              </select>
            </label>
            <button
              aria-label="Desfazer"
              title="Desfazer"
              disabled={!past.length}
              className="icon-button disabled:opacity-30"
              onClick={undo}
            >
              <Undo2 size={17} />
            </button>
            <button
              aria-label="Refazer"
              title="Refazer"
              disabled={!future.length}
              className="icon-button disabled:opacity-30"
              onClick={redo}
            >
              <Redo2 size={17} />
            </button>
          </div>
          {result.error && (
            <p
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-950/30 p-3 text-sm text-rose-600 dark:text-rose-300"
            >
              {result.error}
            </p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-5">
            <div className="min-w-0 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="lyrics-source" className="text-xs font-semibold">
                  Texto original
                </label>
                {source && (
                  <button
                    type="button"
                    onClick={() => updateSource('')}
                    className="text-xs text-neutral-500 hover:text-rose-500"
                  >
                    Limpar texto
                  </button>
                )}
              </div>
              <textarea
                id="lyrics-source"
                aria-label="Letra original"
                value={source}
                onChange={(event) => updateSource(event.target.value)}
                placeholder={'Nome da música\nAutor, se houver\n\nCole a letra aqui…'}
                className="w-full min-h-28 h-32 md:h-[clamp(14rem,39dvh,35rem)] resize-y rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 p-4 text-sm leading-relaxed outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="min-w-0 space-y-3">
              {result.songs.length > 1 && (
                <label className="block text-xs font-semibold">
                  Música · {index + 1} de {result.songs.length}
                  <select
                    aria-label="Música para copiar"
                    value={index}
                    onChange={(event) => {
                      setHistory({...history, current: {...current, active: Number(event.target.value)}});
                      setCopied(null);
                      setReviewLimit(20);
                    }}
                    className="mt-2 block w-full min-w-0 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm"
                  >
                    {result.songs.map((item, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {titles[i] ?? item.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block text-xs font-semibold">
                Nome da música
                <input
                  aria-label="Nome da música"
                  value={title}
                  onChange={(event) => {
                    edit({titles: {...titles, [index]: event.target.value}});
                    setCopied(null);
                  }}
                  disabled={!song}
                  className="mt-2 block w-full min-w-0 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm disabled:opacity-50"
                />
              </label>
              <label className="block text-xs font-semibold">
                Resultado · {blocks.length} {blocks.length === 1 ? 'bloco' : 'blocos'}
                <textarea
                  aria-label="Resultado para o Holyrics"
                  readOnly
                  value={song?.lyrics ?? ''}
                  placeholder="A letra aparece aqui, com uma linha em branco entre os blocos."
                  className="mt-2 block w-full h-40 md:h-[clamp(9rem,calc(39dvh-5rem),30rem)] resize-y rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-4 text-sm font-normal leading-relaxed outline-none focus:ring-2 focus:ring-blue-500"
                />
              </label>
            </div>
          </div>
          {song && (song.changes.length > 0 || song.review.length > 0) && (
            <details className="rounded-2xl border border-neutral-200 dark:border-neutral-800">
              <summary className="cursor-pointer p-3 text-xs font-semibold">
                Conferir alterações{song.review.length > 0 ? ' · revisar ' + song.review.length : ''}
              </summary>
              <div className="space-y-3 p-3 pt-0 text-xs">
                <p className="leading-relaxed text-neutral-500">
                  A limpeza é local. Confira o resultado; o original permanece disponível.
                </p>
                {song.review.slice(0, reviewLimit).map((row) => (
                  <div
                    key={`review-${row.line}`}
                    className="rounded-xl bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2"
                  >
                    <p className="break-words whitespace-pre-wrap">{row.text}</p>
                    <p className="text-neutral-500">{row.reason}</p>
                    <button
                      type="button"
                      onClick={() => overrideLine(row.line, 'remove')}
                      className="text-blue-600 dark:text-blue-400 underline"
                    >
                      Remover esta linha
                    </button>
                  </div>
                ))}
                {song.changes.slice(0, reviewLimit).map((row) => (
                  <div
                    key={`change-${row.line}`}
                    className="rounded-xl bg-neutral-50 dark:bg-neutral-800 p-3 space-y-2"
                  >
                    <p className="break-words whitespace-pre-wrap">{row.before}</p>
                    <p className="text-neutral-500">{row.kept ? 'Original mantido' : row.reason}</p>
                    <button
                      type="button"
                      onClick={() => overrideLine(row.line, row.kept ? undefined : 'keep')}
                      className="text-blue-600 dark:text-blue-400 underline"
                    >
                      {row.kept ? 'Aplicar limpeza' : 'Manter original'}
                    </button>
                  </div>
                ))}
                {Math.max(song.changes.length, song.review.length) > reviewLimit && (
                  <button
                    type="button"
                    onClick={() => setReviewLimit((n) => n + 20)}
                    className="secondary-button"
                  >
                    Mostrar mais
                  </button>
                )}
              </div>
            </details>
          )}
          <details className="rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <summary className="cursor-pointer p-3 text-xs font-semibold">
              Rascunho {draft ? '· guardado nesta sessão' : ''}
            </summary>
            <div className="p-3 pt-0 text-xs space-y-2">
              <p>
                Guarde uma versão do texto, dos títulos e das opções na memória desta aba. Ela se perde ao
                recarregar a página ou sair da sessão.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  className="secondary-button disabled:opacity-40"
                  disabled={!source}
                  onClick={() => setDraft(current)}
                >
                  {draft ? 'Substituir rascunho' : 'Guardar rascunho'}
                </button>
                {draft && (
                  <>
                    <button
                      className="secondary-button"
                      onClick={() => {
                        edit(draft);
                        setReviewLimit(20);
                      }}
                    >
                      Restaurar
                    </button>
                    <button className="secondary-button" onClick={() => setDraft(null)}>
                      Excluir rascunho
                    </button>
                  </>
                )}
              </div>
            </div>
          </details>
          <details className="rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <summary className="cursor-pointer p-3 text-xs font-semibold">Opções de limpeza</summary>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 pt-0 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={removeSymbols}
                  onChange={(e) => edit({removeSymbols: e.target.checked})}
                />
                Remover emojis e decoração
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={removeSections}
                  onChange={(e) => edit({removeSections: e.target.checked})}
                />
                Remover Trecho, Refrão e repetições indicadas
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={removeCredits}
                  onChange={(e) => edit({removeCredits: e.target.checked})}
                />
                Remover créditos de autor
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={removeChords}
                  onChange={(e) => edit({removeChords: e.target.checked})}
                />
                Remover linhas de cifras
              </label>
            </div>
            <p className="px-3 pb-3 text-xs leading-relaxed text-neutral-500">
              Sem títulos claros entre as músicas? Cole uma por vez. A letra original sempre fica disponível
              para conferir.
            </p>
          </details>
        </div>
        <footer className="shrink-0 flex flex-wrap justify-end items-center gap-2 p-3 border-t border-neutral-200 dark:border-neutral-800">
          <span className="mr-auto hidden md:block text-xs text-neutral-500">
            Ctrl + Enter copia a letra · Esc fecha
          </span>
          <button
            type="button"
            disabled={!title}
            onClick={() => copy('title')}
            className="secondary-button inline-flex items-center gap-2 px-3 py-2.5 text-xs disabled:opacity-40"
          >
            {copied === 'title' ? <Check size={15} /> : <Copy size={15} />}Copiar nome
          </button>
          <button
            type="button"
            disabled={!song?.lyrics || Boolean(result.error)}
            onClick={() => copy('lyrics')}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40"
          >
            {copied === 'lyrics' ? <Check size={15} /> : <Copy size={15} />}Copiar letra
          </button>
        </footer>
      </section>
    </div>
  );
};
