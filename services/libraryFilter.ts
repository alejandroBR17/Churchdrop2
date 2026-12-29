import type {MediaItem, MediaType} from '../types.ts';

export function searchLibrary(items: MediaItem[], term: string) {
  const query = term.trim().toLocaleLowerCase('pt-BR');
  if (!query) return items;
  return items.filter(
    (item) =>
      item.name.toLocaleLowerCase('pt-BR').includes(query) ||
      item.eventName?.toLocaleLowerCase('pt-BR').includes(query),
  );
}

export function countMedia(items: MediaItem[]): Record<MediaType | 'all', number> {
  const counts = {all: items.length, video: 0, image: 0, pdf: 0, audio: 0, text: 0};
  for (const item of items) counts[item.type]++;
  return counts;
}
