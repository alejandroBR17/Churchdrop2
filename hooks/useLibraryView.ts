import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {MediaItem, MediaType, ShowToast} from '../types';
import {indexLibraryDays} from '../services/libraryDays';
import {countMedia, searchLibrary} from '../services/libraryFilter';
import {rangeSelection} from '../services/rangeSelection';
import {isTextEntry} from '../services/keyboard';
import {groupItemsByEvent} from '../services/churchService';

export function useLibraryView(items: MediaItem[], showToast: ShowToast) {
  const [activeFilter, setActiveFilter] = useState<MediaType | 'all'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDay, setSelectedDay] = useState('recent');
  const {days, byDay} = useMemo(() => indexLibraryDays(items), [items]);
  const resolvedDay =
    selectedDay === 'recent' ? days[0]?.key : selectedDay === 'all' ? undefined : selectedDay;
  const dayItems = useMemo(
    () => resolvedDay ? byDay.get(resolvedDay) ?? [] : items,
    [items, resolvedDay, byDay],
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectionAnchor = useRef<string | null>(null);
  const selectedItems = useMemo(
    () => {
      if (!selectedIds.length) return [];
      const picked = new Set(selectedIds);
      return items.filter(item => picked.has(item.id));
    },
    [items, selectedIds],
  );
  const [visibleItemLimit, setVisibleItemLimit] = useState<number>(12);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  // Reset visible limit on filter/search change (progressive chunking)
  useEffect(() => {
    setVisibleItemLimit(12);
    selectionAnchor.current = null;
  }, [activeFilter, searchTerm, resolvedDay]);

  // Counts reflect the search within the day, before applying the type filter.
  const searchItems = useMemo(() => searchLibrary(dayItems, searchTerm), [dayItems, searchTerm]);
  const counts = useMemo(() => countMedia(searchItems), [searchItems]);
  const filteredItems = useMemo(
    () => searchItems.filter((item) => activeFilter === 'all' || item.type === activeFilter),
    [searchItems, activeFilter],
  );
  useEffect(() => {
    const visible = new Set(filteredItems.map((item) => item.id));
    setSelectedIds((previous) => previous.filter((id) => visible.has(id)));
  }, [filteredItems]);

  // Grouping by Service/Event Name
  const groupedItems = useMemo(() => {
    return groupItemsByEvent(filteredItems);
  }, [filteredItems]);

  const sortedEventNames = useMemo(() => {
    return Object.keys(groupedItems).sort((a, b) => {
      const dateA = new Date(groupedItems[a][0].date).getTime();
      const dateB = new Date(groupedItems[b][0].date).getTime();
      return dateB - dateA;
    });
  }, [groupedItems]);

  const visibleSelectionIds = useMemo(
    () =>
      sortedEventNames.flatMap((name) =>
        collapsedGroups[name] ? [] : groupedItems[name].slice(0, visibleItemLimit).map((item) => item.id),
      ),
    [sortedEventNames, groupedItems, collapsedGroups, visibleItemLimit],
  );

  // Shift follows displayed order and applies the clicked item state to the range.
  const handleToggleSelect = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (e?.shiftKey) e.preventDefault();
    if (!visibleSelectionIds.includes(id)) return;
    const anchor = selectionAnchor.current;
    const shift = Boolean(e?.shiftKey);
    if (!shift || anchor === null || !visibleSelectionIds.includes(anchor)) selectionAnchor.current = id;
    setSelectedIds((previous) => rangeSelection(previous, visibleSelectionIds, anchor, id, shift));
  };

  const handleSelectAll = useCallback(() => {
    selectionAnchor.current = null;
    setSelectedIds(filteredItems.map((i) => i.id));
  }, [filteredItems]);

  const handleClearSelection = () => {
    selectionAnchor.current = null;
    setSelectedIds([]);
  };

  // Leave typing and open dialogs in control of their own keyboard shortcuts.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        isTextEntry(e.target) ||
        document.querySelector('[role="dialog"][aria-modal="true"]')
      )
        return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && !e.altKey) {
        e.preventDefault();
        handleSelectAll();
        showToast(`${filteredItems.length} itens selecionados`, 'info');
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        document.getElementById('library-search')?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredItems.length, handleSelectAll, showToast]);

  const toggleFromViewer = (viewerItem: MediaItem | null) => {
    if (!viewerItem || !filteredItems.some((file) => file.id === viewerItem.id)) return;
    selectionAnchor.current = viewerItem.id;
    const group = groupedItems[viewerItem.eventName || 'Geral'] || [];
    const position = group.findIndex((file) => file.id === viewerItem.id);
    if (!selectedIds.includes(viewerItem.id))
      setVisibleItemLimit((previous) => Math.max(previous, position + 1));
    setSelectedIds((previous) =>
      previous.includes(viewerItem.id)
        ? previous.filter((id) => id !== viewerItem.id)
        : [...previous, viewerItem.id],
    );
  };

  const toggleGroupCollapse = (groupName: string) => {
    setCollapsedGroups((prev) => ({...prev, [groupName]: !prev[groupName]}));
  };

  function changeDay(day: string) {
    setSelectedDay(day);
    handleClearSelection();
  }

  function resetFilters() {
    changeDay('all');
    setActiveFilter('all');
    setSearchTerm('');
    setCollapsedGroups({});
  }

  return {
    selectedDay,
    resolvedDay,
    setSelectedDay,
    changeDay,
    days,
    resetFilters,
    activeFilter,
    setActiveFilter,
    searchTerm,
    setSearchTerm,
    counts,
    filteredItems,
    selectedItems,
    selectedIds,
    setSelectedIds,
    handleToggleSelect,
    handleSelectAll,
    handleClearSelection,
    toggleFromViewer,
    groupedItems,
    sortedEventNames,
    collapsedGroups,
    toggleGroupCollapse,
    visibleItemLimit,
    setVisibleItemLimit,
  };
}
