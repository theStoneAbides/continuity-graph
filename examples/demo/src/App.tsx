import { useMemo, useState } from 'react';
import {
  byRelease,
  constrainedShuffle,
  createGraph,
  createLocalStorageStore,
  prepFor,
  resolveOrder,
  type Dataset,
  type OrderWarning,
  type ResolvedOrder,
  type WorkId,
} from 'continuity-graph';
import { ArcLane, CrossRefs, useDocket } from 'continuity-graph-react';
import raw from '../../holmes/dataset.json';

const data = raw as Dataset;
const graph = createGraph(data);
const store = createLocalStorageStore({ key: 'continuity-graph-demo:holmes' });
const ROW = 52;

type OrderChoice = { kind: 'release' } | { kind: 'curated'; id: string } | { kind: 'prep'; target: WorkId } | { kind: 'shuffle'; seed: number };

function buildOrder(choice: OrderChoice): ResolvedOrder {
  switch (choice.kind) {
    case 'release':
      return byRelease(graph);
    case 'curated':
      return resolveOrder(graph, data.orders!.find((o) => o.id === choice.id)!);
    case 'prep':
      return prepFor(graph, choice.target);
    case 'shuffle':
      return constrainedShuffle(graph, byRelease(graph).works, { seed: choice.seed });
  }
}

const choiceKey = (c: OrderChoice) =>
  c.kind === 'curated' ? `curated:${c.id}` : c.kind === 'prep' ? 'prep' : c.kind;

export function App() {
  const [choice, setChoice] = useState<OrderChoice>({ kind: 'release' });
  const [redact, setRedact] = useState(true);
  const [selected, setSelected] = useState<WorkId | undefined>();
  const [showAllThreads, setShowAllThreads] = useState(false);

  const order = useMemo(() => buildOrder(choice), [choice]);
  const docket = useDocket({ graph, order: order.works, store, policy: { redactUnwatched: redact } });

  const onPickOrder = (value: string) => {
    if (value === 'release') setChoice({ kind: 'release' });
    else if (value === 'prep') setChoice({ kind: 'prep', target: graph.works.at(-1)!.id });
    else if (value === 'shuffle') setChoice({ kind: 'shuffle', seed: 1 });
    else setChoice({ kind: 'curated', id: value.slice('curated:'.length) });
  };

  return (
    <div className="app">
      <header>
        <h1>{data.franchise.name}</h1>
        <p className="muted">
          A demo of <code>continuity-graph</code> and <code>continuity-graph-react</code>. Progress is saved in this
          browser.
        </p>
      </header>

      <section className="controls" aria-label="Order and spoiler settings">
        <label>
          Order{' '}
          <select value={choiceKey(choice)} onChange={(e) => onPickOrder(e.target.value)}>
            <option value="release">Release order</option>
            {data.orders?.map((o) => (
              <option key={o.id} value={`curated:${o.id}`}>
                {o.name}
              </option>
            ))}
            <option value="prep">Prepare for…</option>
            <option value="shuffle">Shuffle (keeps setups first)</option>
          </select>
        </label>
        {choice.kind === 'prep' && (
          <label>
            Target{' '}
            <select value={choice.target} onChange={(e) => setChoice({ kind: 'prep', target: e.target.value })}>
              {graph.works.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {choice.kind === 'shuffle' && (
          <button type="button" onClick={() => setChoice({ kind: 'shuffle', seed: choice.seed + 1 })}>
            Reshuffle (seed {choice.seed})
          </button>
        )}
        <label>
          <input type="checkbox" checked={redact} onChange={(e) => setRedact(e.target.checked)} /> Hide unwatched titles
        </label>
        <label>
          <input type="checkbox" checked={showAllThreads} onChange={(e) => setShowAllThreads(e.target.checked)} /> Show
          every thread (spoilers)
        </label>
      </section>

      <p className="progress">
        {docket.watchedCount} of {docket.total} read
        {docket.watchedCount > 0 && (
          <button type="button" className="link" onClick={docket.reset}>
            Reset
          </button>
        )}
      </p>

      <div className="layout">
        <div className="docket">
          <ArcLane
            className="lane"
            graph={graph}
            order={order.works}
            watched={showAllThreads ? undefined : docket.watched}
            step={ROW}
            depthSpacing={14}
          />
          <ol className="works" style={{ ['--row' as string]: `${ROW}px` }}>
            {order.works.map((id, i) => {
              const work = graph.work(id);
              const vis = docket.visibility.get(id);
              const hidden = vis === 'redacted';
              return (
                <li key={id} data-visibility={vis} aria-current={selected === id ? 'true' : undefined}>
                  <input
                    type="checkbox"
                    checked={docket.isWatched(id)}
                    onChange={() => docket.toggle(id)}
                    aria-label={hidden ? `Mark item ${i + 1} as read` : `Mark ${work.title} as read`}
                  />
                  <button type="button" className="title" disabled={hidden} onClick={() => setSelected(id)}>
                    {hidden ? (
                      <span className="redacted">
                        <span aria-hidden="true">████████████</span>
                        <span className="sr-only">Hidden until you get here</span>
                      </span>
                    ) : (
                      <>
                        <span>{work.title}</span>
                        <span className="muted small">
                          {work.releaseDate.slice(0, 4)} · {work.kind}
                          {vis === 'next' && ' · up next'}
                        </span>
                      </>
                    )}
                  </button>
                  {!docket.isWatched(id) && (
                    <button type="button" className="link small" onClick={() => docket.markThrough(i)}>
                      Read through here
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        <aside>
          <section>
            <h2>Cross-references</h2>
            {selected ? (
              <>
                <h3>{graph.work(selected).title}</h3>
                {order.notes[selected] && <p className="muted">{order.notes[selected]}</p>}
                <CrossRefs
                  className="refs"
                  graph={graph}
                  work={selected}
                  watched={docket.watched}
                  hiddenLabel={(n) => `${n} more ${n === 1 ? 'thread' : 'threads'} hidden until you read further`}
                />
              </>
            ) : (
              <p className="muted">Pick a title to see what it connects to.</p>
            )}
          </section>

          {order.warnings.length > 0 && (
            <section>
              <h2>Order warnings</h2>
              <ul className="warnings">
                {order.warnings.map((w, i) => (
                  <li key={i}>{describeWarning(w)}</li>
                ))}
              </ul>
            </section>
          )}

          <ShareBox code={docket.shareCode} onImport={docket.importShareCode} />
        </aside>
      </div>
    </div>
  );
}

function describeWarning(w: OrderWarning): string {
  const t = (id: WorkId) => graph.work(id).title;
  switch (w.kind) {
    case 'payoff-before-setup':
      return `${t(w.connection.to)} comes before ${t(w.connection.from)}, which sets it up.`;
    case 'missing-required':
      return `${t(w.requiredBy)} needs ${t(w.work)}, which isn't in this order.`;
    case 'duplicate':
      return `${t(w.work)} appears more than once.`;
  }
}

function ShareBox({
  code,
  onImport,
}: {
  code: string;
  onImport: (code: string, mode?: 'replace' | 'merge') => { unknownSeqs: number[] } | undefined;
}) {
  const [input, setInput] = useState('');
  const [message, setMessage] = useState('');
  return (
    <section>
      <h2>Move progress</h2>
      <p className="small">
        Your code: <code className="code">{code}</code>
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const result = onImport(input);
          setMessage(
            !result
              ? "That code couldn't be read."
              : result.unknownSeqs.length
                ? `Loaded. ${result.unknownSeqs.length} item(s) came from newer data and were skipped.`
                : 'Loaded.',
          );
          if (result) setInput('');
        }}
      >
        <label className="small">
          Load a code{' '}
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="a…" spellCheck={false} />
        </label>{' '}
        <button type="submit" disabled={!input.trim()}>
          Load
        </button>
      </form>
      {message && (
        <p className="small" role="status">
          {message}
        </p>
      )}
    </section>
  );
}
