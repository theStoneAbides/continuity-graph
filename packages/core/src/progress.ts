import type { Graph } from './graph.js';
import type { Connection, WorkId } from './types.js';

/** What a viewer may see of a work, given their progress. */
export type WorkVisibility = 'watched' | 'next' | 'visible' | 'redacted';

/** What a viewer may see of a connection: nothing, the thread only, or the thread plus its note. */
export type ConnectionVisibility = 'hidden' | 'line' | 'full';

export interface SpoilerPolicy {
  /** Hide unwatched works (except the next one) instead of showing them. Default true. */
  redactUnwatched?: boolean;
  /** Show the first unwatched work in the order even when redacting. Default true. */
  revealNext?: boolean;
}

/** Every work up to and including `index` in the order counts as watched. */
export function watchedThrough(order: readonly WorkId[], index: number): Set<WorkId> {
  return new Set(order.slice(0, Math.max(0, index + 1)));
}

/** The first work in the order not yet watched. */
export function nextUp(order: readonly WorkId[], watched: ReadonlySet<WorkId>): WorkId | undefined {
  return order.find((id) => !watched.has(id));
}

/** Progress through a list measured by running time rather than by count. */
export interface TimeProgress {
  /** Runtime of the watched works on the list, in minutes. */
  watchedMinutes: number;
  /** Runtime of every work on the list, in minutes. */
  totalMinutes: number;
  /** watchedMinutes / totalMinutes, from 0 to 1 (0 for an empty list). */
  fraction: number;
  /** Works on the list with no runtime: left out of both totals, so callers can say so. */
  untimed: WorkId[];
}

/**
 * How far through `works` a viewer is by running time. A long season counts
 * for more than a short film, which a count of titles can't show.
 */
export function timeProgress(graph: Graph, works: readonly WorkId[], watched: ReadonlySet<WorkId>): TimeProgress {
  let watchedMinutes = 0;
  let totalMinutes = 0;
  const untimed: WorkId[] = [];
  for (const id of works) {
    const minutes = graph.work(id).runtimeMinutes;
    if (!minutes) {
      untimed.push(id);
      continue;
    }
    totalMinutes += minutes;
    if (watched.has(id)) watchedMinutes += minutes;
  }
  return { watchedMinutes, totalMinutes, fraction: totalMinutes ? watchedMinutes / totalMinutes : 0, untimed };
}

/** Per-work visibility for an order. */
export function workVisibility(
  order: readonly WorkId[],
  watched: ReadonlySet<WorkId>,
  policy: SpoilerPolicy = {},
): Map<WorkId, WorkVisibility> {
  const redact = policy.redactUnwatched ?? true;
  const revealNext = policy.revealNext ?? true;
  const next = nextUp(order, watched);
  return new Map(
    order.map((id): [WorkId, WorkVisibility] => {
      if (watched.has(id)) return [id, 'watched'];
      if (id === next && revealNext) return [id, 'next'];
      return [id, redact ? 'redacted' : 'visible'];
    }),
  );
}

/**
 * A thread appears once both ends are watched; its note appears once the
 * `spoilerBoundary` work (if any) is watched too.
 */
export function connectionVisibility(c: Connection, watched: ReadonlySet<WorkId>): ConnectionVisibility {
  if (!watched.has(c.from) || !watched.has(c.to)) return 'hidden';
  if (c.spoilerBoundary && !watched.has(c.spoilerBoundary)) return 'line';
  return 'full';
}

export interface WorkReference {
  connection: Connection;
  /** 'in': the other work sets this one up. 'out': this work sets the other up. */
  direction: 'in' | 'out';
  other: WorkId;
  visibility: Exclude<ConnectionVisibility, 'hidden'>;
}

/** The cross-references of one work a viewer may see, plus how many are still hidden. */
export function referencesFor(
  graph: Graph,
  id: WorkId,
  watched: ReadonlySet<WorkId>,
): { visible: WorkReference[]; hiddenCount: number } {
  const visible: WorkReference[] = [];
  let hiddenCount = 0;
  const add = (c: Connection, direction: 'in' | 'out') => {
    const v = connectionVisibility(c, watched);
    if (v === 'hidden') hiddenCount++;
    else visible.push({ connection: c, direction, other: direction === 'in' ? c.from : c.to, visibility: v });
  };
  graph.incoming(id).forEach((c) => add(c, 'in'));
  graph.outgoing(id).forEach((c) => add(c, 'out'));
  return { visible, hiddenCount };
}
