import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createMemoryStore,
  decodeShareCode,
  encodeShareCode,
  nextUp,
  watchedThrough,
  workVisibility,
  type Graph,
  type ProgressStore,
  type SpoilerPolicy,
  type WorkId,
  type WorkVisibility,
} from 'continuity-graph';

export interface UseDocketOptions {
  graph: Graph;
  /** The order being shown. Progress itself is stored by work id, independent of order. */
  order: readonly WorkId[];
  /**
   * Where progress lives. Default: in memory (lost on reload).
   * Pass a stable object (create it outside the component or memoize it);
   * a different store reloads progress from it.
   */
  store?: ProgressStore;
  policy?: SpoilerPolicy;
}

export interface Docket {
  /** Every watched work, including ones outside the current order. */
  watched: ReadonlySet<WorkId>;
  /** Visibility of each work in the order. */
  visibility: ReadonlyMap<WorkId, WorkVisibility>;
  /** First unwatched work in the order. */
  next: WorkId | undefined;
  /** Watched works in the current order. */
  watchedCount: number;
  /** Works in the current order. */
  total: number;
  isWatched(id: WorkId): boolean;
  /** Flips a work, or sets it when `value` is given. */
  toggle(id: WorkId, value?: boolean): void;
  /** Marks every work up to and including `index` in the order as watched. Nothing is unmarked. */
  markThrough(index: number): void;
  /** Replaces the whole watched set. */
  setWatched(ids: Iterable<WorkId>): void;
  reset(): void;
  /** Progress as a share code (see `encodeShareCode`). */
  shareCode: string;
  /**
   * Loads a share code, replacing progress or merging into it. Returns
   * `undefined` for an unreadable code, otherwise any sequence numbers this
   * dataset doesn't know (the code came from newer data).
   */
  importShareCode(code: string, mode?: 'replace' | 'merge'): { unknownSeqs: number[] } | undefined;
}

/** Viewer progress for one order: watched set, visibility, persistence and share codes. */
export function useDocket({ graph, order, store, policy }: UseDocketOptions): Docket {
  const [fallback] = useState(createMemoryStore);
  const activeStore = store ?? fallback;

  const [watched, setState] = useState<ReadonlySet<WorkId>>(() => activeStore.load());
  // The set last read from or written to the store, so loading never triggers a save.
  const synced = useRef(watched);
  const loadedFrom = useRef(activeStore);

  useEffect(() => {
    if (loadedFrom.current !== activeStore) {
      loadedFrom.current = activeStore;
      const loaded = activeStore.load();
      synced.current = loaded;
      setState(loaded);
      return;
    }
    if (synced.current !== watched) {
      synced.current = watched;
      activeStore.save(watched);
    }
  }, [activeStore, watched]);

  const policyKey = `${policy?.redactUnwatched ?? ''}|${policy?.revealNext ?? ''}`;
  const visibility = useMemo(
    () => workVisibility(order, watched, policy),
    // `policy` is usually an inline object; depend on its values instead.
    [order, watched, policyKey],
  );
  const watchedCount = useMemo(() => order.filter((id) => watched.has(id)).length, [order, watched]);
  const shareCode = useMemo(() => encodeShareCode(graph, watched), [graph, watched]);

  const toggle = useCallback((id: WorkId, value?: boolean) => {
    setState((prev) => {
      const on = value ?? !prev.has(id);
      if (on === prev.has(id)) return prev;
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const markThrough = useCallback(
    (index: number) => {
      setState((prev) => {
        const add = [...watchedThrough(order, index)].filter((id) => !prev.has(id));
        return add.length ? new Set([...prev, ...add]) : prev;
      });
    },
    [order],
  );

  const setWatched = useCallback((ids: Iterable<WorkId>) => setState(new Set(ids)), []);
  const reset = useCallback(() => setState(new Set()), []);

  const importShareCode = useCallback(
    (code: string, mode: 'replace' | 'merge' = 'replace') => {
      const decoded = decodeShareCode(graph, code.trim());
      if (!decoded) return undefined;
      setState((prev) => (mode === 'merge' ? new Set([...prev, ...decoded.watched]) : decoded.watched));
      return { unknownSeqs: decoded.unknownSeqs };
    },
    [graph],
  );

  const isWatched = useCallback((id: WorkId) => watched.has(id), [watched]);

  return {
    watched,
    visibility,
    next: nextUp(order, watched),
    watchedCount,
    total: order.length,
    isWatched,
    toggle,
    markThrough,
    setWatched,
    reset,
    shareCode,
    importShareCode,
  };
}
