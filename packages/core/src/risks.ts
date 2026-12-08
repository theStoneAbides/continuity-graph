import type { Graph } from './graph.js';
import { byRelease } from './orders.js';
import type { Connection, WorkId } from './types.js';

/**
 * Why watching `work` now might spoil `spoils`:
 * - 'builds-on': a connection runs from `spoils` to `work`, so `work` is a
 *   payoff of something the viewer hasn't seen yet. Likely spoiler.
 * - 'released-after': no recorded connection, but `work` came out after
 *   `spoils`, so it was made knowing what happens there. Possible spoiler.
 */
export type SpoilerRiskReason = 'builds-on' | 'released-after';

export interface SpoilerRisk {
  /** The unwatched work the viewer is about to reach. */
  work: WorkId;
  /** An unwatched work later in the order that `work` may spoil. */
  spoils: WorkId;
  reason: SpoilerRiskReason;
  /** The connection behind a 'builds-on' risk. */
  connection?: Connection;
}

export interface SpoilerRiskOptions {
  /**
   * Report 'released-after' risks too. Default true. Turn off to warn only
   * about recorded connections.
   */
  releaseRisks?: boolean;
}

/**
 * Spoiler risks of watching an order as listed, given what the viewer has
 * already watched. Meant for orders that differ from release order (story
 * order, custom orders): for each unwatched work, which unwatched works
 * later in the order it may spoil, and why.
 *
 * A watched work on either side never produces a risk: what the viewer has
 * seen is safe, and what they've already watched can't be spoiled. Works not
 * in `order` are ignored. Works with no risks are left out of the result.
 */
export function spoilerRisks(
  graph: Graph,
  order: readonly WorkId[],
  watched: ReadonlySet<WorkId>,
  options: SpoilerRiskOptions = {},
): Map<WorkId, SpoilerRisk[]> {
  const releaseRisks = options.releaseRisks ?? true;
  const releasePos = new Map(byRelease(graph).works.map((id, i) => [id, i]));
  const orderPos = new Map(order.map((id, i) => [id, i]));
  const result = new Map<WorkId, SpoilerRisk[]>();

  order.forEach((work, i) => {
    if (watched.has(work)) return;
    const risks: SpoilerRisk[] = [];
    const linked = new Set<WorkId>();

    for (const c of graph.incoming(work)) {
      const at = orderPos.get(c.from);
      if (at !== undefined && at > i && !watched.has(c.from) && !linked.has(c.from)) {
        linked.add(c.from);
        risks.push({ work, spoils: c.from, reason: 'builds-on', connection: c });
      }
    }

    if (releaseRisks) {
      const released = releasePos.get(work)!;
      for (let j = i + 1; j < order.length; j++) {
        const other = order[j]!;
        if (watched.has(other) || linked.has(other) || other === work) continue;
        if (releasePos.get(other)! < released) risks.push({ work, spoils: other, reason: 'released-after' });
      }
    }

    if (risks.length) {
      // Likely spoilers first, then by position in the order.
      risks.sort(
        (a, b) =>
          Number(a.reason !== 'builds-on') - Number(b.reason !== 'builds-on') ||
          orderPos.get(a.spoils)! - orderPos.get(b.spoils)!,
      );
      result.set(work, risks);
    }
  });

  return result;
}
