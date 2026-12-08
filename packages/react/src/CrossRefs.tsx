import { useMemo, type ReactNode } from 'react';
import { referencesFor, type Graph, type WorkId, type WorkReference } from 'continuity-graph';

export interface UseCrossRefsResult {
  /** References the viewer may see. A note is safe to show only when `visibility` is 'full'. */
  visible: WorkReference[];
  /** References still hidden by progress. Show the count rather than dropping them silently. */
  hiddenCount: number;
}

/** Spoiler-safe cross-references of one work. */
export function useCrossRefs(graph: Graph, work: WorkId, watched: ReadonlySet<WorkId>): UseCrossRefsResult {
  return useMemo(() => referencesFor(graph, work, watched), [graph, work, watched]);
}

export interface CrossRefsProps {
  graph: Graph;
  work: WorkId;
  watched: ReadonlySet<WorkId>;
  className?: string;
  /** Replace the default content of each `<li>`. */
  renderReference?: (ref: WorkReference) => ReactNode;
  /** Text for the hidden count. Default: "2 cross-references hidden". */
  hiddenLabel?: (count: number) => ReactNode;
}

const defaultHiddenLabel = (n: number) => `${n} cross-reference${n === 1 ? '' : 's'} hidden`;

/**
 * Lists a work's connections the viewer may see, with a count of the ones
 * still hidden. Unstyled; parts carry `data-part` and `data-*` attributes.
 * Renders nothing when the work has no connections at all.
 */
export function CrossRefs({ graph, work, watched, className, renderReference, hiddenLabel = defaultHiddenLabel }: CrossRefsProps) {
  const { visible, hiddenCount } = useCrossRefs(graph, work, watched);
  if (visible.length === 0 && hiddenCount === 0) return null;
  return (
    <div className={className} data-part="cross-refs">
      {visible.length > 0 && (
        <ul data-part="list">
          {visible.map((ref) => (
            <li
              key={`${ref.direction}:${ref.connection.id ?? `${ref.connection.from}>${ref.connection.to}>${ref.connection.type}`}`}
              data-part="reference"
              data-direction={ref.direction}
              data-type={ref.connection.type}
              data-visibility={ref.visibility}
            >
              {renderReference ? renderReference(ref) : <DefaultReference graph={graph} reference={ref} />}
            </li>
          ))}
        </ul>
      )}
      {hiddenCount > 0 && <p data-part="hidden">{hiddenLabel(hiddenCount)}</p>}
    </div>
  );
}

function DefaultReference({ graph, reference: ref }: { graph: Graph; reference: WorkReference }) {
  const title = graph.work(ref.other).title;
  const label = graph.connectionType(ref.connection.type)?.label ?? ref.connection.type;
  return (
    <>
      <span data-part="relation">{ref.direction === 'in' ? 'Builds on' : 'Leads to'}</span>{' '}
      <span data-part="title">{title}</span> <span data-part="type">({label})</span>
      {ref.visibility === 'full' && ref.connection.note && (
        <>
          {' '}
          <span data-part="note">{ref.connection.note}</span>
        </>
      )}
    </>
  );
}
