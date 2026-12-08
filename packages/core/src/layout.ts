import type { Connection, WorkId } from './types.js';

export interface Arc {
  connection: Connection;
  /** Lower index of the two ends in the order. */
  start: number;
  /** Higher index of the two ends in the order. */
  end: number;
  span: number;
  /**
   * Nesting level, starting at 1. An arc is always deeper than every arc it
   * overlaps with a smaller span, so drawing depth as distance from the spine
   * keeps nested threads from crossing.
   */
  depth: number;
  /** 'forward' when `from` comes first in this order, 'backward' when the payoff comes first. */
  direction: 'forward' | 'backward';
}

export interface ArcLayout {
  arcs: Arc[];
  maxDepth: number;
}

/**
 * Lays out connections as arcs along a one-dimensional order (an arc diagram).
 * Connections with an end missing from the order are skipped. Deterministic.
 */
export function layoutArcs(
  order: readonly WorkId[],
  connections: readonly Connection[],
  options: { include?: (c: Connection) => boolean } = {},
): ArcLayout {
  const pos = new Map(order.map((id, i) => [id, i]));
  const raw: Omit<Arc, 'depth'>[] = [];
  for (const c of connections) {
    if (options.include && !options.include(c)) continue;
    const a = pos.get(c.from);
    const b = pos.get(c.to);
    if (a === undefined || b === undefined || a === b) continue;
    const start = Math.min(a, b);
    const end = Math.max(a, b);
    raw.push({ connection: c, start, end, span: end - start, direction: a < b ? 'forward' : 'backward' });
  }
  raw.sort(
    (x, y) =>
      x.span - y.span ||
      x.start - y.start ||
      keyOf(x.connection).localeCompare(keyOf(y.connection)),
  );
  const placed: Arc[] = [];
  let maxDepth = 0;
  for (const r of raw) {
    let depth = 1;
    for (const p of placed) {
      // Overlapping open intervals (sharing only an endpoint does not count).
      if (p.start < r.end && r.start < p.end) depth = Math.max(depth, p.depth + 1);
    }
    placed.push({ ...r, depth });
    maxDepth = Math.max(maxDepth, depth);
  }
  placed.sort((x, y) => x.start - y.start || x.end - y.end);
  return { arcs: placed, maxDepth };
}

const keyOf = (c: Connection) => c.id ?? `${c.from}>${c.to}>${c.type}`;

export interface ArcPathOptions {
  /** Distance between consecutive items along the spine, in px. */
  step: number;
  /** Position of the first item's center along the spine. Default step / 2. */
  offset?: number;
  /** Coordinate of the spine on the cross axis. */
  spine: number;
  /** How far each depth level bulges from the spine. */
  depthSpacing: number;
  /** Vertical spine (a list) or horizontal (a timeline). Default 'vertical'. */
  orientation?: 'vertical' | 'horizontal';
  /** Which side of the spine arcs bulge toward. Default 'start' (left or top). */
  side?: 'start' | 'end';
}

/** An SVG path `d` string for an arc: a half-ellipse from one item to the other. */
export function arcPath(arc: Pick<Arc, 'start' | 'end' | 'depth'>, o: ArcPathOptions): string {
  const offset = o.offset ?? o.step / 2;
  const a = offset + arc.start * o.step;
  const b = offset + arc.end * o.step;
  const bulge = arc.depth * o.depthSpacing * (o.side === 'end' ? 1 : -1);
  const ctrl = o.spine + bulge * (4 / 3); // cubic Bézier reaching `bulge` at its midpoint
  const f = (n: number) => Math.round(n * 100) / 100;
  if (o.orientation === 'horizontal') {
    return `M ${f(a)} ${f(o.spine)} C ${f(a)} ${f(ctrl)} ${f(b)} ${f(ctrl)} ${f(b)} ${f(o.spine)}`;
  }
  return `M ${f(o.spine)} ${f(a)} C ${f(ctrl)} ${f(a)} ${f(ctrl)} ${f(b)} ${f(o.spine)} ${f(b)}`;
}
