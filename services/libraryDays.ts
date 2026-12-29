import type {MediaItem} from '../types.ts';

const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
/** Same publication day on the phone and PC, including near midnight. */
export function uploadDay(date: Date): string {
  const values = Object.fromEntries(parts.formatToParts(date).map(part=>[part.type,part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
export function indexLibraryDays(items: readonly MediaItem[]) {
  const byDay = new Map<string, MediaItem[]>();
  for (const item of items) {
    const key = uploadDay(item.date);
    const group = byDay.get(key);
    if (group) group.push(item);
    else byDay.set(key, [item]);
  }
  const days = Array.from(byDay, ([key, group]) => ({
    key, count: group.length, label: key.split('-').reverse().join('/'),
  })).sort((a, b) => b.key.localeCompare(a.key));
  return {days, byDay};
}

export function libraryDays(items: readonly MediaItem[]) {
  return indexLibraryDays(items).days;
}
