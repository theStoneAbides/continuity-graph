import type { Connection, ConnectionType, Dataset, Universe, Work, WorkId } from './types.js';

/** Read-only indexes over a dataset. Build once, pass everywhere. */
export interface Graph {
  dataset: Dataset;
  work(id: WorkId): Work;
  hasWork(id: WorkId): boolean;
  universe(id: string): Universe | undefined;
  connectionType(id: string): ConnectionType | undefined;
  works: readonly Work[];
  connections: readonly Connection[];
  /** Connections where `id` is the `from` end (what it leads to). */
  outgoing(id: WorkId): readonly Connection[];
  /** Connections where `id` is the `to` end (what it builds on). */
  incoming(id: WorkId): readonly Connection[];
  /** True if the connection's type is marked `required`. */
  isRequired(c: Connection): boolean;
}

/**
 * Indexes a dataset. Assumes it is valid; run `validateDataset` first
 * (for example at build time) when the data is not trusted.
 */
export function createGraph(dataset: Dataset): Graph {
  const works = new Map(dataset.works.map((w) => [w.id, w]));
  const universes = new Map(dataset.universes.map((u) => [u.id, u]));
  const types = new Map(dataset.franchise.connectionTypes.map((t) => [t.id, t]));
  const out = new Map<WorkId, Connection[]>();
  const inc = new Map<WorkId, Connection[]>();
  for (const c of dataset.connections) {
    (out.get(c.from) ?? out.set(c.from, []).get(c.from)!).push(c);
    (inc.get(c.to) ?? inc.set(c.to, []).get(c.to)!).push(c);
  }
  const empty: readonly Connection[] = Object.freeze([]);

  return {
    dataset,
    works: dataset.works,
    connections: dataset.connections,
    work(id) {
      const w = works.get(id);
      if (!w) throw new Error(`Unknown work "${id}"`);
      return w;
    },
    hasWork: (id) => works.has(id),
    universe: (id) => universes.get(id),
    connectionType: (id) => types.get(id),
    outgoing: (id) => out.get(id) ?? empty,
    incoming: (id) => inc.get(id) ?? empty,
    isRequired: (c) => types.get(c.type)?.required ?? false,
  };
}

/** Sort key for release dates given as YYYY, YYYY-MM or YYYY-MM-DD. */
export function releaseKey(date: string): string {
  const [y = '0000', m = '00', d = '00'] = date.split('-');
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}
