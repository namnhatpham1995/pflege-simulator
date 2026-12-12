'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

/** The entry ids behind the active value: a blood-pressure entry carries its pair. */
export type HoveredIds = readonly string[];

/** Where the selection started: a table value box or a point on the chart. */
export type HoverSource = 'chart' | 'table';

const NONE: HoveredIds = [];

interface Selection {
  ids: HoveredIds;
  source: HoverSource | null;
}

const EMPTY: Selection = { ids: NONE, source: null };

interface EntryHoverValue {
  /** The ids to highlight: the pinned selection, or the hovered one. */
  activeIds: HoveredIds;
  /** Where the active selection started; null when nothing is active. */
  activeSource: HoverSource | null;
  isPinned: boolean;
  setHovered: (ids: HoveredIds, source: HoverSource) => void;
  clearHovered: () => void;
  /** A click keeps the selection until a click somewhere else. */
  pin: (ids: HoveredIds, source: HoverSource) => void;
  clearAll: () => void;
}

const EntryHoverContext = createContext<EntryHoverValue | null>(null);

export function EntryHoverProvider({ children }: { children: ReactNode }) {
  // Hover is transient, a click pins the selection. A pinned selection wins.
  const [hovered, setHoveredState] = useState<Selection>(EMPTY);
  const [pinned, setPinnedState] = useState<Selection>(EMPTY);

  const clearAll = useCallback(() => {
    setPinnedState(EMPTY);
    setHoveredState(EMPTY);
  }, []);

  // A tap outside any value box or chart point dismisses the label.
  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Element | null;
      if (target?.closest('[data-entry-box], [data-entry-point]')) return;
      setPinnedState(EMPTY);
      setHoveredState(EMPTY);
    }
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  const setHovered = useCallback(
    (ids: HoveredIds, source: HoverSource) => setHoveredState({ ids, source }),
    [],
  );
  const clearHovered = useCallback(() => setHoveredState(EMPTY), []);
  const pin = useCallback(
    (ids: HoveredIds, source: HoverSource) => setPinnedState({ ids, source }),
    [],
  );

  const active = pinned.ids.length > 0 ? pinned : hovered;

  return (
    <EntryHoverContext.Provider
      value={{
        activeIds: active.ids,
        activeSource: active.source,
        isPinned: pinned.ids.length > 0,
        setHovered,
        clearHovered,
        pin,
        clearAll,
      }}
    >
      {children}
    </EntryHoverContext.Provider>
  );
}

export function useEntryHover(): EntryHoverValue {
  const value = useContext(EntryHoverContext);
  if (!value) throw new Error('useEntryHover muss innerhalb des EntryHoverProvider verwendet werden.');
  return value;
}
