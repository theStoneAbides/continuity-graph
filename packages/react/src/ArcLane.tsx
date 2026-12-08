import { useMemo, type CSSProperties, type ReactNode, type SVGProps } from 'react';
import {
  arcPath,
  connectionVisibility,
  layoutArcs,
  type Arc,
  type Connection,
  type ConnectionType,
  type ConnectionVisibility,
  type Graph,
  type WorkId,
} from 'continuity-graph';

export interface UseArcLaneOptions {
  graph: Graph;
  order: readonly WorkId[];
  /**
   * The viewer's progress. When given, only threads whose both ends are
   * watched are laid out. Leave it out to show every thread.
   */
  watched?: ReadonlySet<WorkId>;
  /** Extra filter, e.g. by connection type or weight. */
  include?: (c: Connection) => boolean;
  /** Distance between consecutive items along the spine, in px. Match your list's row height. */
  step: number;
  /** How far each nesting level bulges from the spine, in px. Default 16. */
  depthSpacing?: number;
  /** Position of the first item's center along the spine. Default step / 2. */
  offset?: number;
  /** 'vertical' for a list (default), 'horizontal' for a timeline. */
  orientation?: 'vertical' | 'horizontal';
  /** Side of the spine arcs bulge toward: 'start' = left/top (default), 'end' = right/bottom. */
  side?: 'start' | 'end';
  /** Room left around the arcs for stroke width, in px. Default 4. */
  padding?: number;
}

export interface LaneArc extends Arc {
  /** SVG path data. */
  d: string;
  /** 'line' or 'full' when progress was given, otherwise 'full'. */
  visibility: Exclude<ConnectionVisibility, 'hidden'>;
  type: ConnectionType | undefined;
}

export interface ArcLaneGeometry {
  arcs: LaneArc[];
  maxDepth: number;
  width: number;
  height: number;
}

/** Arc layout plus SVG paths and a viewport size, for drawing threads beside a list. */
export function useArcLane(options: UseArcLaneOptions): ArcLaneGeometry {
  const {
    graph,
    order,
    watched,
    include,
    step,
    depthSpacing = 16,
    offset,
    orientation = 'vertical',
    side = 'start',
    padding = 4,
  } = options;

  return useMemo(() => {
    const layout = layoutArcs(order, graph.connections, {
      include: (c) =>
        (!watched || connectionVisibility(c, watched) !== 'hidden') && (!include || include(c)),
    });
    const cross = layout.maxDepth * depthSpacing + padding * 2;
    const spine = side === 'start' ? cross - padding : padding;
    const length = order.length * step;
    const arcs = layout.arcs.map(
      (arc): LaneArc => ({
        ...arc,
        d: arcPath(arc, { step, offset, spine, depthSpacing, orientation, side }),
        visibility: watched ? (connectionVisibility(arc.connection, watched) as LaneArc['visibility']) : 'full',
        type: graph.connectionType(arc.connection.type),
      }),
    );
    return {
      arcs,
      maxDepth: layout.maxDepth,
      width: orientation === 'vertical' ? cross : length,
      height: orientation === 'vertical' ? length : cross,
    };
  }, [graph, order, watched, include, step, depthSpacing, offset, orientation, side, padding]);
}

const DASHES: Record<string, string | undefined> = { dashed: '6 4', dotted: '1 4' };

/** Default stroke attributes for an arc, from its connection type's style hint. */
export function arcStrokeProps(arc: LaneArc): SVGProps<SVGPathElement> {
  const line = arc.type?.style?.line;
  return {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: arc.type?.style?.width ?? 1.5,
    strokeDasharray: line ? DASHES[line] : undefined,
    strokeLinecap: line === 'dotted' ? 'round' : undefined,
  };
}

export interface ArcLaneProps extends UseArcLaneOptions {
  className?: string;
  style?: CSSProperties;
  /** Replace the default `<path>` for each arc. */
  renderArc?: (arc: LaneArc) => ReactNode;
}

/**
 * Draws connection threads as arcs beside a list. Unstyled: arcs use
 * `currentColor` and carry `data-*` attributes (type, direction, weight,
 * visibility) to style against. Hidden from assistive tech; pair it with
 * `<CrossRefs>`, which lists the same threads as text.
 */
export function ArcLane({ className, style, renderArc, ...options }: ArcLaneProps) {
  const { arcs, width, height } = useArcLane(options);
  return (
    <svg
      className={className}
      style={style}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
    >
      {arcs.map((arc) =>
        renderArc ? (
          <g key={arcKey(arc)}>{renderArc(arc)}</g>
        ) : (
          <path
            key={arcKey(arc)}
            d={arc.d}
            data-type={arc.connection.type}
            data-direction={arc.direction}
            data-weight={arc.connection.weight ?? 2}
            data-visibility={arc.visibility}
            data-depth={arc.depth}
            {...arcStrokeProps(arc)}
          />
        ),
      )}
    </svg>
  );
}

const arcKey = (arc: Arc) => arc.connection.id ?? `${arc.connection.from}>${arc.connection.to}>${arc.connection.type}`;
