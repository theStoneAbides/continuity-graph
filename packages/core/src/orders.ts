import { releaseKey, type Graph } from './graph.js';
import type { Connection, OrderDef, OrderWarning, ResolvedOrder, Work, WorkId } from './types.js';

/** Which connections a generator should follow. */
export type FollowRule = 'required' | 'all' | ((c: Connection) => boolean);

function followPredicate(graph: Graph, rule: FollowRule = 'required', minWeight = 1): (c: Connection) => boolean {
  const base =
    rule === 'all' ? () => true : rule === 'required' ? (c: Connection) => graph.isRequired(c) : rule;
  return (c) => (c.weight ?? 2) >= minWeight && base(c);
}

/** Checks an ordered list against the connection graph. */
export function analyzeOrder(graph: Graph, works: readonly WorkId[]): OrderWarning[] {
  const warnings: OrderWarning[] = [];
  const pos = new Map<WorkId, number>();
  works.forEach((id, i) => {
    if (pos.has(id)) warnings.push({ kind: 'duplicate', work: id });
    else pos.set(id, i);
  });
  for (const c of graph.connections) {
    const a = pos.get(c.from);
    const b = pos.get(c.to);
    if (a !== undefined && b !== undefined && a > b) {
      warnings.push({ kind: 'payoff-before-setup', connection: c, fromIndex: a, toIndex: b });
    }
  }
  for (const id of pos.keys()) {
    for (const c of graph.incoming(id)) {
      if (graph.isRequired(c) && !pos.has(c.from)) {
        warnings.push({ kind: 'missing-required', work: c.from, requiredBy: id, connection: c });
      }
    }
  }
  return warnings;
}

function finish(graph: Graph, id: string, name: string, works: WorkId[], notes: Record<WorkId, string> = {}): ResolvedOrder {
  return { id, name, works, notes, warnings: analyzeOrder(graph, works) };
}

/** Turns a curated order from the dataset into a `ResolvedOrder`. */
export function resolveOrder(graph: Graph, def: OrderDef): ResolvedOrder {
  const notes: Record<WorkId, string> = {};
  const works = def.items.map((it) => {
    if (typeof it === 'string') return it;
    if (it.note) notes[it.work] = it.note;
    return it.work;
  });
  return finish(graph, def.id, def.name, works, notes);
}

/** Every work (or those passing `filter`) by release date. Ties keep dataset order. */
export function byRelease(
  graph: Graph,
  options: { filter?: (w: Work) => boolean; id?: string; name?: string } = {},
): ResolvedOrder {
  const indexed = graph.works.map((w, i) => ({ w, i }));
  const picked = options.filter ? indexed.filter(({ w }) => options.filter!(w)) : indexed;
  picked.sort((x, y) => {
    const a = releaseKey(x.w.releaseDate);
    const b = releaseKey(y.w.releaseDate);
    return a < b ? -1 : a > b ? 1 : x.i - y.i;
  });
  return finish(graph, options.id ?? 'release', options.name ?? 'Release order', picked.map(({ w }) => w.id));
}

/** Sorts ids by their position in `base`; ids missing from `base` go after, by release. */
function sortBy(graph: Graph, ids: Iterable<WorkId>, base: readonly WorkId[]): WorkId[] {
  const pos = new Map(base.map((id, i) => [id, i]));
  const rel = new Map(byRelease(graph).works.map((id, i) => [id, i]));
  const big = base.length;
  return [...ids].sort((a, b) => (pos.get(a) ?? big + rel.get(a)!) - (pos.get(b) ?? big + rel.get(b)!));
}

export interface PrepOptions {
  /** Connections to follow backwards from the target. Default: required types only. */
  follow?: FollowRule;
  /** Ignore connections lighter than this (1–3). Default 1. */
  minWeight?: 1 | 2 | 3;
  /**
   * Order to sort the result by. Default: release order. Works missing from
   * `base` go just before the first listed work they set up.
   */
  base?: readonly WorkId[];
  /** Works to leave out, typically ones already watched. Their prerequisites are still followed. */
  exclude?: Iterable<WorkId>;
  /** Include the target(s) themselves. Default true. */
  includeTargets?: boolean;
}

/**
 * "Get ready for X": every work the target(s) build on, followed transitively,
 * sorted into a watchable order.
 */
export function prepFor(graph: Graph, targets: WorkId | WorkId[], options: PrepOptions = {}): ResolvedOrder {
  const list = Array.isArray(targets) ? targets : [targets];
  const follows = followPredicate(graph, options.follow, options.minWeight);
  const seen = new Set<WorkId>(list);
  const stack = [...list];
  while (stack.length) {
    const id = stack.pop()!;
    for (const c of graph.incoming(id)) {
      if (follows(c) && !seen.has(c.from)) {
        seen.add(c.from);
        stack.push(c.from);
      }
    }
  }
  if (options.includeTargets === false) list.forEach((t) => seen.delete(t));
  for (const id of options.exclude ?? []) seen.delete(id);
  const base = options.base ?? byRelease(graph).works;
  const names = list.map((t) => graph.work(t).title).join(' + ');
  const sorted = placeOutsideBase(graph, sortBy(graph, seen, base), base, follows);
  return finish(graph, `prep:${list.join('+')}`, `Prep for ${names}`, sorted);
}

/**
 * Moves works that `base` doesn't list (sortBy puts them at the end) to just
 * before the first listed work they set up, so setup still comes first, but
 * never ahead of a placed work that sets them up. Works that set up nothing
 * on the list stay at the end, in release order.
 */
function placeOutsideBase(graph: Graph, ids: WorkId[], base: readonly WorkId[], follows: (c: Connection) => boolean): WorkId[] {
  const inBase = new Set(base);
  const outside = ids.filter((id) => !inBase.has(id));
  if (outside.length === 0) return ids;
  const listed = new Set(ids);
  const setsUp = (id: WorkId) => graph.outgoing(id).filter((c) => follows(c) && listed.has(c.to)).map((c) => c.to);
  const result = ids.filter((id) => inBase.has(id));
  // sortBy left the outside works in release order.
  result.push(...outside.filter((id) => setsUp(id).length === 0));
  // Latest first, so a chain of outside works lands in order.
  for (const id of outside.filter((id) => setsUp(id).length > 0).reverse()) {
    const targets = new Set(setsUp(id));
    const setups = new Set(graph.incoming(id).filter(follows).map((c) => c.from));
    const first = result.findIndex((x) => targets.has(x));
    const after = result.reduce((last, x, i) => (setups.has(x) ? i + 1 : last), 0);
    result.splice(Math.max(first === -1 ? result.length : first, after), 0, id);
  }
  return result;
}

/** Small seeded PRNG so shuffles are reproducible and shareable. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A random order that still puts every followed connection's `from` before its `to`.
 * Same seed, same order.
 */
export function constrainedShuffle(
  graph: Graph,
  works: readonly WorkId[],
  options: { seed: number; follow?: FollowRule; minWeight?: 1 | 2 | 3 },
): ResolvedOrder {
  const follows = followPredicate(graph, options.follow, options.minWeight);
  const rand = mulberry32(options.seed);
  const set = new Set(works);
  const indeg = new Map<WorkId, number>(works.map((id) => [id, 0]));
  const edges = new Map<WorkId, WorkId[]>();
  for (const c of graph.connections) {
    if (!follows(c) || !set.has(c.from) || !set.has(c.to)) continue;
    (edges.get(c.from) ?? edges.set(c.from, []).get(c.from)!).push(c.to);
    indeg.set(c.to, indeg.get(c.to)! + 1);
  }
  const ready = works.filter((id) => indeg.get(id) === 0);
  const out: WorkId[] = [];
  const remaining = new Set(works);
  while (remaining.size) {
    if (ready.length === 0) {
      // A cycle in the followed connections: release the earliest remaining work in the input order.
      const next = works.find((id) => remaining.has(id))!;
      ready.push(next);
      indeg.set(next, 0);
    }
    const pick = ready.splice(Math.floor(rand() * ready.length), 1)[0]!;
    if (!remaining.has(pick)) continue;
    remaining.delete(pick);
    out.push(pick);
    for (const to of edges.get(pick) ?? []) {
      if (!remaining.has(to)) continue;
      const d = indeg.get(to)! - 1;
      indeg.set(to, d);
      if (d === 0) ready.push(to);
    }
  }
  return finish(graph, `shuffle:${options.seed}`, 'Shuffled', out);
}

export interface BudgetOptions {
  /** Prioritise what this work needs. */
  target?: WorkId;
  /** Works to choose from. Default: every work. */
  candidates?: readonly WorkId[];
  /** Order to present the result in. Default: release order. */
  base?: readonly WorkId[];
  /** Runtime assumed for works without `runtimeMinutes`. Default 120. */
  defaultRuntime?: number;
  follow?: FollowRule;
}

export interface BudgetResult extends ResolvedOrder {
  totalMinutes: number;
  cut: WorkId[];
}

/**
 * Picks the most connected works that fit in `minutes`, pulling in each pick's
 * required context when it fits. With a `target`, its prerequisites go first.
 */
export function timeBudget(graph: Graph, minutes: number, options: BudgetOptions = {}): BudgetResult {
  const follows = followPredicate(graph, options.follow);
  const runtime = (id: WorkId) => graph.work(id).runtimeMinutes ?? options.defaultRuntime ?? 120;
  const candidates = new Set(options.candidates ?? graph.works.map((w) => w.id));
  const score = (id: WorkId) =>
    [...graph.incoming(id), ...graph.outgoing(id)].reduce((s, c) => s + (c.weight ?? 2), 0);

  const ancestors = (id: WorkId): WorkId[] => {
    const seen = new Set<WorkId>();
    const stack = [id];
    while (stack.length) {
      for (const c of graph.incoming(stack.pop()!)) {
        if (follows(c) && candidates.has(c.from) && !seen.has(c.from)) {
          seen.add(c.from);
          stack.push(c.from);
        }
      }
    }
    return [...seen];
  };

  const priority: WorkId[] = [];
  if (options.target && candidates.has(options.target)) {
    priority.push(...sortBy(graph, ancestors(options.target), byRelease(graph).works), options.target);
  }
  const rest = [...candidates].filter((id) => !priority.includes(id)).sort((a, b) => score(b) - score(a));

  const chosen = new Set<WorkId>();
  let used = 0;
  const tryAdd = (group: WorkId[]) => {
    const fresh = group.filter((id) => !chosen.has(id));
    const cost = fresh.reduce((s, id) => s + runtime(id), 0);
    if (used + cost <= minutes) {
      fresh.forEach((id) => chosen.add(id));
      used += cost;
    }
  };
  for (const id of priority) tryAdd([id]);
  for (const id of rest) tryAdd([...ancestors(id), id]);

  const base = options.base ?? byRelease(graph).works;
  const works = sortBy(graph, chosen, base);
  const cut = sortBy(graph, [...candidates].filter((id) => !chosen.has(id)), base);
  const label = options.target ? ` for ${graph.work(options.target).title}` : '';
  return {
    ...finish(graph, `budget:${minutes}`, `${Math.round(minutes / 60)} hours${label}`, works),
    totalMinutes: used,
    cut,
  };
}
