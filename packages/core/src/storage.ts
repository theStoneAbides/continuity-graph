import type { Graph } from './graph.js';
import type { WorkId } from './types.js';

/** Where a viewer's progress lives. Swap in your own (IndexedDB, a server...). */
export interface ProgressStore {
  load(): Set<WorkId>;
  save(watched: Iterable<WorkId>): void;
  clear(): void;
}

export function createMemoryStore(initial: Iterable<WorkId> = []): ProgressStore {
  let state = new Set(initial);
  return {
    load: () => new Set(state),
    save: (w) => {
      state = new Set(w);
    },
    clear: () => {
      state = new Set();
    },
  };
}

interface StoredProgress {
  v: 1;
  watched: WorkId[];
  updatedAt: string;
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Progress in `localStorage` (or any compatible storage) under one namespaced key.
 * Falls back to memory when storage is unavailable or throws (private mode, SSR).
 */
export function createLocalStorageStore(options: { key: string; storage?: KeyValueStorage }): ProgressStore {
  let storage: KeyValueStorage | undefined = options.storage;
  if (!storage) {
    try {
      storage = (globalThis as { localStorage?: KeyValueStorage }).localStorage;
    } catch {
      storage = undefined;
    }
  }
  const memory = createMemoryStore();
  if (!storage) return memory;
  const s = storage;

  return {
    load() {
      try {
        const raw = s.getItem(options.key);
        if (!raw) return new Set();
        const parsed = JSON.parse(raw) as Partial<StoredProgress>;
        if (parsed.v !== 1 || !Array.isArray(parsed.watched)) return new Set();
        return new Set(parsed.watched.filter((x): x is string => typeof x === 'string'));
      } catch {
        return memory.load();
      }
    },
    save(watched) {
      const payload: StoredProgress = { v: 1, watched: [...watched], updatedAt: new Date().toISOString() };
      memory.save(payload.watched);
      try {
        s.setItem(options.key, JSON.stringify(payload));
      } catch {
        /* quota or privacy mode: memory copy still holds it */
      }
    },
    clear() {
      memory.clear();
      try {
        s.removeItem(options.key);
      } catch {
        /* ignore */
      }
    },
  };
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const SHARE_VERSION = 'a';

function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = i + 2 < bytes.length ? 4 : i + 1 < bytes.length ? 3 : 2;
    for (let k = 0; k < chars; k++) out += ALPHABET[(n >> (18 - 6 * k)) & 63];
  }
  return out;
}

function fromBase64Url(text: string): Uint8Array | undefined {
  const vals: number[] = [];
  for (const ch of text) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return undefined;
    vals.push(v);
  }
  const bytes: number[] = [];
  for (let i = 0; i < vals.length; i += 4) {
    const n = (vals[i]! << 18) | ((vals[i + 1] ?? 0) << 12) | ((vals[i + 2] ?? 0) << 6) | (vals[i + 3] ?? 0);
    const count = Math.min(3, vals.length - i - 1);
    for (let k = 0; k < count; k++) bytes.push((n >> (16 - 8 * k)) & 255);
  }
  return Uint8Array.from(bytes);
}

/**
 * Packs progress into a short URL-safe code using each work's `seq`.
 * Works without a `seq` are left out.
 */
export function encodeShareCode(graph: Graph, watched: Iterable<WorkId>): string {
  const seqs: number[] = [];
  for (const id of watched) {
    if (graph.hasWork(id)) {
      const s = graph.work(id).seq;
      if (s) seqs.push(s);
    }
  }
  const max = Math.max(0, ...seqs);
  const bytes = new Uint8Array(Math.ceil(max / 8));
  for (const s of seqs) bytes[(s - 1) >> 3]! |= 1 << ((s - 1) & 7);
  let len = bytes.length;
  while (len > 0 && bytes[len - 1] === 0) len--;
  return SHARE_VERSION + toBase64Url(bytes.subarray(0, len));
}

/** Reads a share code. Unknown sequence numbers (from newer data) are reported, not fatal. */
export function decodeShareCode(
  graph: Graph,
  code: string,
): { watched: Set<WorkId>; unknownSeqs: number[] } | undefined {
  if (!code.startsWith(SHARE_VERSION)) return undefined;
  const bytes = fromBase64Url(code.slice(1));
  if (!bytes) return undefined;
  const bySeq = new Map<number, WorkId>();
  for (const w of graph.works) if (w.seq) bySeq.set(w.seq, w.id);
  const watched = new Set<WorkId>();
  const unknownSeqs: number[] = [];
  bytes.forEach((b, i) => {
    for (let bit = 0; bit < 8; bit++) {
      if (b & (1 << bit)) {
        const seq = i * 8 + bit + 1;
        const id = bySeq.get(seq);
        if (id) watched.add(id);
        else unknownSeqs.push(seq);
      }
    }
  });
  return { watched, unknownSeqs };
}
