import { describe, expect, it } from 'vitest';
import raw from '../../../examples/holmes/dataset.json';
import {
  analyzeOrder,
  byRelease,
  connectionVisibility,
  constrainedShuffle,
  createGraph,
  createLocalStorageStore,
  createMemoryStore,
  decodeShareCode,
  encodeShareCode,
  layoutArcs,
  arcPath,
  nextUp,
  prepFor,
  referencesFor,
  resolveOrder,
  spoilerRisks,
  timeBudget,
  timeProgress,
  watchedThrough,
  workVisibility,
  type Dataset,
} from '../src/index.js';
import { assertDataset, validateDataset } from '../src/validate.js';

const data = raw as Dataset;
const graph = createGraph(data);

describe('validateDataset', () => {
  it('accepts the example dataset', () => {
    const r = validateDataset(data);
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('reports broken references, duplicates and bad fields', () => {
    const bad = structuredClone(data) as unknown as Record<string, any>;
    bad.works.push({ ...bad.works[0], seq: 2 });
    bad.connections.push({ from: 'study', to: 'nowhere', type: 'sequel' });
    bad.connections.push({ from: 'sign', to: 'sign', type: 'nope' });
    bad.orders[0].items.push('ghost');
    const r = validateDataset(bad);
    expect(r.ok).toBe(false);
    const messages = r.issues.map((i) => `${i.path}: ${i.message}`).join('\n');
    expect(messages).toMatch(/duplicate work id "study"/);
    expect(messages).toMatch(/seq 2 already used/);
    expect(messages).toMatch(/unknown work "nowhere"/);
    expect(messages).toMatch(/cannot connect to itself/);
    expect(messages).toMatch(/unknown connection type "nope"/);
    expect(messages).toMatch(/unknown work "ghost"/);
    expect(() => assertDataset(bad)).toThrow(/Invalid dataset/);
  });

  it('never throws on garbage', () => {
    expect(validateDataset(null).ok).toBe(false);
    expect(validateDataset({ schemaVersion: 1 }).ok).toBe(false);
  });
});

describe('orders', () => {
  it('sorts by release date with partial dates', () => {
    expect(byRelease(graph).works).toEqual([
      'study', 'sign', 'adventures', 'memoirs', 'hound', 'return', 'valley', 'lastbow', 'casebook',
    ]);
  });

  it('flags a payoff placed before its setup in a curated order', () => {
    const chrono = resolveOrder(graph, data.orders![0]!);
    const flagged = chrono.warnings.filter((w) => w.kind === 'payoff-before-setup');
    expect(flagged.map((w) => w.kind === 'payoff-before-setup' && `${w.connection.from}>${w.connection.to}`)).toEqual([
      'memoirs>valley',
      'memoirs>hound',
      'lastbow>casebook',
    ]);
  });

  it('flags missing required context and duplicates', () => {
    const w = analyzeOrder(graph, ['sign', 'sign']);
    expect(w.some((x) => x.kind === 'duplicate')).toBe(true);
    expect(w.some((x) => x.kind === 'missing-required' && x.work === 'study')).toBe(true);
  });

  it('prepFor follows required links transitively and skips optional ones', () => {
    expect(prepFor(graph, 'return').works).toEqual(['study', 'adventures', 'memoirs', 'return']);
    expect(prepFor(graph, 'hound').works).toEqual(['hound']);
    expect(prepFor(graph, 'hound', { follow: 'all' }).works).toEqual(['study', 'adventures', 'memoirs', 'hound']);
  });

  it('prepFor can exclude watched works and sort by another order', () => {
    const chrono = resolveOrder(graph, data.orders![0]!).works;
    expect(prepFor(graph, 'valley', { exclude: ['study'], base: chrono }).works).toEqual(['valley', 'adventures', 'memoirs']);
  });

  it('prepFor puts works missing from base before what they set up', () => {
    expect(prepFor(graph, 'return', { base: ['memoirs', 'return'] }).works).toEqual(['study', 'adventures', 'memoirs', 'return']);
    expect(prepFor(graph, 'return', { base: ['return'] }).works).toEqual(['study', 'adventures', 'memoirs', 'return']);
  });

  it('constrainedShuffle is reproducible and respects required links', () => {
    const all = graph.works.map((w) => w.id);
    const a = constrainedShuffle(graph, all, { seed: 42 });
    const b = constrainedShuffle(graph, all, { seed: 42 });
    expect(a.works).toEqual(b.works);
    expect(new Set(a.works)).toEqual(new Set(all));
    for (const c of graph.connections.filter((c) => graph.isRequired(c))) {
      expect(a.works.indexOf(c.from)).toBeLessThan(a.works.indexOf(c.to));
    }
    const seeds = new Set([1, 2, 3, 4, 5, 6].map((s) => constrainedShuffle(graph, all, { seed: s }).works.join()));
    expect(seeds.size).toBeGreaterThan(1);
  });

  it('timeBudget fits the target and its context first', () => {
    const r = timeBudget(graph, 2200, { target: 'return' });
    expect(r.works.slice(0, 4)).toEqual(['study', 'adventures', 'memoirs', 'return']);
    expect(r.totalMinutes).toBeLessThanOrEqual(2200);
    expect([...r.works, ...r.cut].sort()).toEqual(graph.works.map((w) => w.id).sort());
    expect(r.warnings.filter((w) => w.kind === 'missing-required')).toEqual([]);
  });
});

describe('progress and spoilers', () => {
  const order = byRelease(graph).works;

  it('marks through an index and finds what is next', () => {
    const watched = watchedThrough(order, 2);
    expect([...watched]).toEqual(['study', 'sign', 'adventures']);
    expect(nextUp(order, watched)).toBe('memoirs');
  });

  it('redacts unwatched works except the next one', () => {
    const v = workVisibility(order, watchedThrough(order, 1));
    expect(v.get('sign')).toBe('watched');
    expect(v.get('adventures')).toBe('next');
    expect(v.get('memoirs')).toBe('redacted');
    expect(workVisibility(order, new Set(), { redactUnwatched: false }).get('memoirs')).toBe('visible');
  });

  it('shows a thread once both ends are watched and its note at the spoiler boundary', () => {
    const c = { from: 'study', to: 'adventures', type: 'setup', spoilerBoundary: 'sign' };
    expect(connectionVisibility(c, new Set(['study']))).toBe('hidden');
    expect(connectionVisibility(c, new Set(['study', 'adventures']))).toBe('line');
    expect(connectionVisibility(c, new Set(['study', 'adventures', 'sign']))).toBe('full');
  });

  it('measures progress by running time, setting aside works without one', () => {
    const p = timeProgress(graph, ['study', 'adventures', 'memoirs'], new Set(['adventures', 'hound']));
    expect(p).toEqual({ watchedMinutes: 600, totalMinutes: 1400, fraction: 600 / 1400, untimed: [] });
    expect(timeProgress(graph, [], new Set()).fraction).toBe(0);

    const untimed = createGraph({ ...data, works: data.works.map((w) => (w.id === 'sign' ? { ...w, runtimeMinutes: undefined } : w)) });
    const q = timeProgress(untimed, ['study', 'sign'], new Set(['study', 'sign']));
    expect(q).toEqual({ watchedMinutes: 240, totalMinutes: 240, fraction: 1, untimed: ['sign'] });
  });

  it('lists visible references and counts hidden ones', () => {
    const r = referencesFor(graph, 'memoirs', new Set(['study', 'adventures', 'memoirs']));
    expect(r.visible.map((x) => `${x.direction}:${x.other}`)).toEqual(['in:adventures']);
    expect(r.hiddenCount).toBe(3);
  });
});

describe('spoilerRisks', () => {
  // study, sign, valley, hound, adventures, memoirs, return, casebook, lastbow
  const chrono = resolveOrder(graph, data.orders!.find((o) => o.id === 'chronological')!).works;
  const summary = (m: ReturnType<typeof spoilerRisks>) =>
    Object.fromEntries([...m].map(([work, risks]) => [work, risks.map((r) => `${r.reason}:${r.spoils}`)]));

  it('flags payoffs before setups first, then later releases, in order position', () => {
    expect(summary(spoilerRisks(graph, chrono, new Set()))).toEqual({
      valley: ['builds-on:memoirs', 'released-after:hound', 'released-after:adventures', 'released-after:return'],
      hound: ['builds-on:memoirs', 'released-after:adventures'],
      casebook: ['builds-on:lastbow'],
    });
  });

  it('carries the connection behind a builds-on risk, including non-required types', () => {
    const hound = spoilerRisks(graph, chrono, new Set()).get('hound')!;
    expect(hound[0]!.connection).toMatchObject({ from: 'memoirs', to: 'hound', type: 'mention' });
  });

  it('treats anything already watched as safe, on either side', () => {
    expect(summary(spoilerRisks(graph, chrono, new Set(['memoirs', 'casebook'])))).toEqual({
      valley: ['released-after:hound', 'released-after:adventures', 'released-after:return'],
      hound: ['released-after:adventures'],
    });
  });

  it('can limit warnings to recorded connections', () => {
    expect(summary(spoilerRisks(graph, chrono, new Set(), { releaseRisks: false }))).toEqual({
      valley: ['builds-on:memoirs'],
      hound: ['builds-on:memoirs'],
      casebook: ['builds-on:lastbow'],
    });
  });

  it('finds nothing in release order', () => {
    expect(spoilerRisks(graph, byRelease(graph).works, new Set()).size).toBe(0);
  });
});

describe('layoutArcs', () => {
  it('nests overlapping arcs and skips works outside the order', () => {
    const order = ['study', 'sign', 'adventures', 'memoirs', 'return'];
    const { arcs, maxDepth } = layoutArcs(order, graph.connections);
    const byKey = Object.fromEntries(arcs.map((a) => [`${a.connection.from}>${a.connection.to}`, a]));
    expect(Object.keys(byKey).sort()).toEqual(['adventures>memoirs', 'memoirs>return', 'study>adventures', 'study>sign']);
    expect(byKey['study>sign']!.depth).toBe(1);
    expect(byKey['study>adventures']!.depth).toBe(2);
    expect(byKey['adventures>memoirs']!.depth).toBe(1);
    expect(maxDepth).toBe(2);
  });

  it('marks backward arcs when the payoff comes first', () => {
    const { arcs } = layoutArcs(['valley', 'memoirs'], graph.connections);
    expect(arcs[0]!.direction).toBe('backward');
  });

  it('is deterministic regardless of connection order', () => {
    const order = byRelease(graph).works;
    const a = layoutArcs(order, graph.connections).arcs.map((x) => `${x.start}-${x.end}-${x.depth}`);
    const b = layoutArcs(order, [...graph.connections].reverse()).arcs.map((x) => `${x.start}-${x.end}-${x.depth}`);
    expect(a).toEqual(b);
  });

  it('builds SVG paths', () => {
    expect(arcPath({ start: 0, end: 2, depth: 1 }, { step: 50, spine: 100, depthSpacing: 30 })).toBe(
      'M 100 25 C 60 25 60 125 100 125',
    );
  });
});

describe('storage and share codes', () => {
  it('round-trips progress through a share code', () => {
    const watched = new Set(['study', 'memoirs', 'casebook']);
    const code = encodeShareCode(graph, watched);
    expect(code).toMatch(/^a[A-Za-z0-9_-]+$/);
    expect(decodeShareCode(graph, code)).toEqual({ watched, unknownSeqs: [] });
    expect(decodeShareCode(graph, encodeShareCode(graph, []))!.watched.size).toBe(0);
  });

  it('reports sequence numbers it does not know and rejects junk', () => {
    const fewer = createGraph({ ...data, works: data.works.filter((w) => w.id !== 'casebook') });
    const code = encodeShareCode(graph, ['study', 'casebook']);
    expect(decodeShareCode(fewer, code)).toEqual({ watched: new Set(['study']), unknownSeqs: [9] });
    expect(decodeShareCode(graph, 'zzz')).toBeUndefined();
    expect(decodeShareCode(graph, 'a$$')).toBeUndefined();
  });

  it('persists to a storage object and survives a broken one', () => {
    const backing = new Map<string, string>();
    const storage = {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => void backing.set(k, v),
      removeItem: (k: string) => void backing.delete(k),
    };
    const store = createLocalStorageStore({ key: 'test', storage });
    store.save(['study', 'sign']);
    expect(createLocalStorageStore({ key: 'test', storage }).load()).toEqual(new Set(['study', 'sign']));
    store.clear();
    expect(store.load().size).toBe(0);

    const throwing = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('denied'); },
      removeItem: () => { throw new Error('denied'); },
    };
    const fragile = createLocalStorageStore({ key: 'x', storage: throwing });
    fragile.save(['study']);
    expect(fragile.load()).toEqual(new Set(['study']));
    expect(createMemoryStore(['a']).load()).toEqual(new Set(['a']));
  });
});
