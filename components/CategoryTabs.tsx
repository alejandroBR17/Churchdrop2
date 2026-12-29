import type {MediaType} from '../types';

const tabs = [
  ['all', 'Todos', 'bg-univer-blue'],
  ['video', 'Vídeos', 'bg-amber-500'],
  ['image', 'Fotos', 'bg-blue-500'],
  ['pdf', 'PDFs', 'bg-rose-500'],
  ['audio', 'Áudios', 'bg-purple-500'],
  ['text', 'Textos', 'bg-emerald-500'],
] as const;

type Filter = MediaType | 'all';
interface Props {
  counts: Record<Filter, number>;
  active: Filter;
  onChange: (filter: Filter) => void;
}

export function CategoryTabs({counts, active, onChange}: Props) {
  return (
    <div role="group" aria-label="Tipo de arquivo" className="category-tabs flex items-center gap-2 overflow-x-auto pb-3 mb-6 md:hidden custom-scrollbar">
      {tabs.map(([type, label, color]) => (
        <button
          key={type}
          aria-pressed={active === type}
          onClick={() => onChange(type)}
          className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 transition-colors ${
            active === type
              ? `${color} text-white shadow-sm`
              : 'bg-neutral-200/70 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
          }`}
        >
          {`${label} (`}{counts[type]})
        </button>
      ))}
    </div>
  );
}
