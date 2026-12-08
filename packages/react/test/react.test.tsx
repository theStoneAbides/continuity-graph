import { act, StrictMode, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import raw from '../../../examples/holmes/dataset.json';
import {
  arcPath,
  byRelease,
  createGraph,
  createMemoryStore,
  encodeShareCode,
  type Dataset,
  type ProgressStore,
  type WorkId,
} from 'continuity-graph';
import { ArcLane, CrossRefs, useArcLane, useDocket, type Docket, type UseDocketOptions } from '../src/index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data = raw as Dataset;
const graph = createGraph(data);
const release = byRelease(graph).works;
// study, sign, adventures, memoirs, hound, return, valley, lastbow, casebook

let root: Root | undefined;
let container: HTMLDivElement | undefined;

function render(node: ReactNode): HTMLDivElement {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(node));
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

/** Renders `useDocket` and returns a getter for its latest result. */
function renderDocket(options: UseDocketOptions, strict = false) {
  let latest: Docket | undefined;
  const Probe = (props: UseDocketOptions) => {
    latest = useDocket(props);
    return null;
  };
  const el = <Probe {...options} />;
  render(strict ? <StrictMode>{el}</StrictMode> : el);
  return {
    get current() {
      return latest!;
    },
    rerender(next: UseDocketOptions) {
      act(() => root!.render(<Probe {...next} />));
    },
  };
}

function spyStore(initial: WorkId[] = []): ProgressStore & { saves: WorkId[][] } {
  const inner = createMemoryStore(initial);
  const saves: WorkId[][] = [];
  return {
    saves,
    load: () => inner.load(),
    save: (w) => {
      saves.push([...w]);
      inner.save(w);
    },
    clear: () => inner.clear(),
  };
}

describe('useDocket', () => {
  it('loads progress from the store and derives visibility', () => {
    const store = spyStore(['study']);
    const docket = renderDocket({ graph, order: release, store });
    expect([...docket.current.watched]).toEqual(['study']);
    expect(docket.current.next).toBe('sign');
    expect(docket.current.visibility.get('study')).toBe('watched');
    expect(docket.current.visibility.get('sign')).toBe('next');
    expect(docket.current.visibility.get('adventures')).toBe('redacted');
    expect(docket.current.watchedCount).toBe(1);
    expect(docket.current.total).toBe(9);
  });

  it('respects the spoiler policy', () => {
    const docket = renderDocket({ graph, order: release, policy: { redactUnwatched: false } });
    expect(docket.current.visibility.get('adventures')).toBe('visible');
  });

  it('does not write to the store on mount, even in StrictMode', () => {
    const store = spyStore(['study']);
    renderDocket({ graph, order: release, store }, true);
    expect(store.saves).toEqual([]);
  });

  it('toggles works and saves each change', () => {
    const store = spyStore();
    const docket = renderDocket({ graph, order: release, store });
    act(() => docket.current.toggle('sign'));
    expect(docket.current.isWatched('sign')).toBe(true);
    act(() => docket.current.toggle('sign'));
    expect(docket.current.isWatched('sign')).toBe(false);
    act(() => docket.current.toggle('hound', true));
    act(() => docket.current.toggle('hound', true)); // no-op
    expect(store.saves).toEqual([['sign'], [], ['hound']]);
    expect([...store.load()]).toEqual(['hound']);
  });

  it('marks everything through an index without unmarking later works', () => {
    const docket = renderDocket({ graph, order: release, store: createMemoryStore(['casebook']) });
    act(() => docket.current.markThrough(2));
    expect(new Set(docket.current.watched)).toEqual(new Set(['casebook', 'study', 'sign', 'adventures']));
    expect(docket.current.next).toBe('memoirs');
  });

  it('counts only works in the current order', () => {
    const docket = renderDocket({ graph, order: ['study', 'sign'], store: createMemoryStore(['study', 'hound']) });
    expect(docket.current.watchedCount).toBe(1);
    expect(docket.current.total).toBe(2);
  });

  it('round-trips progress through share codes', () => {
    const docket = renderDocket({ graph, order: release, store: createMemoryStore(['study', 'memoirs']) });
    const code = docket.current.shareCode;
    expect(code).toBe(encodeShareCode(graph, ['study', 'memoirs']));

    act(() => docket.current.setWatched(['hound']));
    let result: ReturnType<Docket['importShareCode']>;
    act(() => {
      result = docket.current.importShareCode(` ${code} `, 'merge');
    });
    expect(result!).toEqual({ unknownSeqs: [] });
    expect(new Set(docket.current.watched)).toEqual(new Set(['hound', 'study', 'memoirs']));

    act(() => {
      result = docket.current.importShareCode(code);
    });
    expect(new Set(docket.current.watched)).toEqual(new Set(['study', 'memoirs']));
  });

  it('rejects unreadable share codes without touching progress', () => {
    const docket = renderDocket({ graph, order: release, store: createMemoryStore(['study']) });
    let result: ReturnType<Docket['importShareCode']> = { unknownSeqs: [] };
    act(() => {
      result = docket.current.importShareCode('zzz');
    });
    expect(result).toBeUndefined();
    expect([...docket.current.watched]).toEqual(['study']);
  });

  it('resets progress', () => {
    const store = spyStore(['study']);
    const docket = renderDocket({ graph, order: release, store });
    act(() => docket.current.reset());
    expect(docket.current.watched.size).toBe(0);
    expect(store.saves).toEqual([[]]);
  });

  it('reloads when given a different store, without saving into it', () => {
    const a = spyStore(['study']);
    const b = spyStore(['hound']);
    const docket = renderDocket({ graph, order: release, store: a });
    docket.rerender({ graph, order: release, store: b });
    expect([...docket.current.watched]).toEqual(['hound']);
    expect(a.saves).toEqual([]);
    expect(b.saves).toEqual([]);
  });

  it('keeps callbacks stable across renders', () => {
    const docket = renderDocket({ graph, order: release });
    const { toggle, reset } = docket.current;
    act(() => docket.current.toggle('study'));
    expect(docket.current.toggle).toBe(toggle);
    expect(docket.current.reset).toBe(reset);
  });
});

describe('useArcLane', () => {
  function lane(options: Parameters<typeof useArcLane>[0]) {
    let latest: ReturnType<typeof useArcLane> | undefined;
    const Probe = () => {
      latest = useArcLane(options);
      return null;
    };
    render(<Probe />);
    return latest!;
  }

  it('lays out only threads whose ends are both watched', () => {
    expect(lane({ graph, order: release, watched: new Set(), step: 40 }).arcs).toEqual([]);
    const { arcs, maxDepth } = lane({
      graph,
      order: release,
      watched: new Set(['study', 'sign', 'adventures']),
      step: 40,
    });
    expect(arcs.map((a) => [a.connection.from, a.connection.to, a.depth])).toEqual([
      ['study', 'sign', 1],
      ['study', 'adventures', 2],
    ]);
    expect(maxDepth).toBe(2);
    expect(arcs.every((a) => a.visibility === 'full')).toBe(true);
  });

  it('shows every thread when no progress is given', () => {
    const { arcs } = lane({ graph, order: release, step: 40 });
    expect(arcs).toHaveLength(data.connections.length);
  });

  it('sizes the viewport and places the spine on the requested side', () => {
    const v = lane({ graph, order: release, watched: new Set(['study', 'sign', 'adventures']), step: 40, depthSpacing: 10, padding: 3 });
    expect(v.width).toBe(2 * 10 + 6);
    expect(v.height).toBe(9 * 40);
    expect(v.arcs[0]!.d).toBe(arcPath(v.arcs[0]!, { step: 40, spine: 23, depthSpacing: 10 }));

    const h = lane({ graph, order: release, step: 40, depthSpacing: 10, padding: 3, orientation: 'horizontal', side: 'end' });
    expect(h.width).toBe(9 * 40);
    expect(h.height).toBe(h.maxDepth * 10 + 6);
    expect(h.arcs[0]!.d).toBe(
      arcPath(h.arcs[0]!, { step: 40, spine: 3, depthSpacing: 10, orientation: 'horizontal', side: 'end' }),
    );
  });

  it('applies the include filter', () => {
    const { arcs } = lane({ graph, order: release, step: 40, include: (c) => c.type === 'setup' });
    expect(arcs.map((a) => a.connection.type)).toEqual(['setup', 'setup']);
  });

  it('marks threads whose note is still behind a spoiler boundary', () => {
    const g = createGraph({
      ...data,
      connections: [{ from: 'study', to: 'sign', type: 'sequel', note: 'n', spoilerBoundary: 'hound' }],
    });
    const { arcs } = lane({ graph: g, order: release, watched: new Set(['study', 'sign']), step: 40 });
    expect(arcs[0]!.visibility).toBe('line');
  });
});

describe('<ArcLane>', () => {
  it('renders one decorative path per visible thread, styled by connection type', () => {
    const el = render(
      <ArcLane graph={graph} order={release} watched={new Set(['study', 'sign', 'adventures'])} step={40} className="lane" />,
    );
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('class')).toBe('lane');
    const paths = [...svg.querySelectorAll('path')];
    expect(paths.map((p) => p.dataset.type)).toEqual(['sequel', 'setup']);
    expect(paths[0]!.getAttribute('stroke-dasharray')).toBeNull();
    expect(paths[1]!.getAttribute('stroke-dasharray')).toBe('6 4');
    expect(paths[0]!.getAttribute('stroke')).toBe('currentColor');
    expect(paths[0]!.dataset.direction).toBe('forward');
    expect(paths[0]!.dataset.weight).toBe('3');
  });

  it('marks backward arcs when the payoff comes first', () => {
    const el = render(<ArcLane graph={graph} order={['sign', 'study']} step={40} />);
    expect(el.querySelector('path')!.dataset.direction).toBe('backward');
  });

  it('accepts a custom renderer', () => {
    const renderArc = vi.fn((arc) => <path d={arc.d} data-custom="yes" />);
    const el = render(<ArcLane graph={graph} order={release} step={40} renderArc={renderArc} />);
    expect(renderArc).toHaveBeenCalledTimes(data.connections.length);
    expect(el.querySelectorAll('[data-custom="yes"]')).toHaveLength(data.connections.length);
  });
});

describe('<CrossRefs>', () => {
  it('lists visible references and counts the hidden ones', () => {
    const el = render(<CrossRefs graph={graph} work="study" watched={new Set(['study', 'adventures'])} />);
    const items = [...el.querySelectorAll('li')];
    expect(items).toHaveLength(1);
    expect(items[0]!.textContent).toBe(
      'Leads to The Adventures of Sherlock Holmes (Sets up) Introduces Holmes, Watson and their rooms at Baker Street.',
    );
    expect(items[0]!.dataset.direction).toBe('out');
    expect(el.querySelector('[data-part="hidden"]')!.textContent).toBe('1 cross-reference hidden');
  });

  it('shows only the count when nothing is visible yet', () => {
    const el = render(<CrossRefs graph={graph} work="memoirs" watched={new Set(['memoirs'])} hiddenLabel={(n) => `${n} classified`} />);
    expect(el.querySelector('ul')).toBeNull();
    expect(el.querySelector('[data-part="hidden"]')!.textContent).toBe('4 classified');
  });

  it('hides a note until its spoiler boundary is watched', () => {
    const g = createGraph({
      ...data,
      connections: [{ from: 'study', to: 'sign', type: 'sequel', note: 'Secret', spoilerBoundary: 'hound' }],
    });
    const el = render(<CrossRefs graph={g} work="sign" watched={new Set(['study', 'sign'])} />);
    expect(el.querySelector('li')!.textContent).toBe('Builds on A Study in Scarlet (Sequel)');
    expect(el.querySelector('li')!.dataset.visibility).toBe('line');
    expect(el.querySelector('[data-part="note"]')).toBeNull();
  });

  it('renders nothing for a work without connections', () => {
    const g = createGraph({ ...data, connections: [] });
    const el = render(<CrossRefs graph={g} work="study" watched={new Set()} />);
    expect(el.innerHTML).toBe('');
  });

  it('accepts a custom reference renderer', () => {
    const el = render(
      <CrossRefs
        graph={graph}
        work="sign"
        watched={new Set(['study', 'sign'])}
        renderReference={(ref) => `${ref.other}:${ref.visibility}`}
      />,
    );
    expect(el.querySelector('li')!.textContent).toBe('study:full');
  });
});
