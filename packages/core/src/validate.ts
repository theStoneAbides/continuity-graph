import type { Dataset } from './types.js';

export interface ValidationIssue {
  path: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

/**
 * Checks a dataset's shape and its internal references. Zero dependencies,
 * so it is cheap to run in CI or at build time. Never throws.
 */
export function validateDataset(input: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];
  const err = (path: string, message: string) => issues.push({ path, message, severity: 'error' });
  const warn = (path: string, message: string) => issues.push({ path, message, severity: 'warning' });

  if (!isObj(input)) {
    err('', 'dataset must be an object');
    return { ok: false, issues };
  }
  if (input.schemaVersion !== 1) err('schemaVersion', 'must be 1');

  const franchise = input.franchise;
  const typeIds = new Set<string>();
  const statusIds = new Set<string>();
  if (!isObj(franchise)) {
    err('franchise', 'must be an object');
  } else {
    if (!isStr(franchise.id)) err('franchise.id', 'required string');
    if (!isStr(franchise.name)) err('franchise.name', 'required string');
    if (!Array.isArray(franchise.connectionTypes) || franchise.connectionTypes.length === 0) {
      err('franchise.connectionTypes', 'must be a non-empty array');
    } else {
      franchise.connectionTypes.forEach((t, i) => {
        const p = `franchise.connectionTypes[${i}]`;
        if (!isObj(t) || !isStr(t.id)) return err(p, 'needs an id');
        if (typeIds.has(t.id)) err(p, `duplicate type id "${t.id}"`);
        typeIds.add(t.id);
        if (!isStr(t.label)) err(`${p}.label`, 'required string');
        if (typeof t.required !== 'boolean') err(`${p}.required`, 'must be boolean');
      });
    }
    if (Array.isArray(franchise.designationStatuses)) {
      franchise.designationStatuses.forEach((s) => {
        if (isObj(s) && isStr(s.id)) statusIds.add(s.id);
      });
    }
  }

  const universeIds = new Set<string>();
  if (!Array.isArray(input.universes)) {
    err('universes', 'must be an array');
  } else {
    input.universes.forEach((u, i) => {
      const p = `universes[${i}]`;
      if (!isObj(u) || !isStr(u.id)) return err(p, 'needs an id');
      if (universeIds.has(u.id)) err(p, `duplicate universe id "${u.id}"`);
      universeIds.add(u.id);
      if (!isStr(u.designation)) err(`${p}.designation`, 'required string');
      if (!isStr(u.name)) err(`${p}.name`, 'required string');
      if (u.status !== undefined && statusIds.size > 0 && !statusIds.has(String(u.status))) {
        err(`${p}.status`, `unknown status "${String(u.status)}"`);
      }
    });
  }

  const workIds = new Set<string>();
  const seqs = new Map<number, string>();
  if (!Array.isArray(input.works)) {
    err('works', 'must be an array');
  } else {
    input.works.forEach((w, i) => {
      const p = `works[${i}]`;
      if (!isObj(w) || !isStr(w.id)) return err(p, 'needs an id');
      if (workIds.has(w.id)) err(p, `duplicate work id "${w.id}"`);
      workIds.add(w.id);
      if (!isStr(w.title)) err(`${p}.title`, 'required string');
      if (!isStr(w.kind)) err(`${p}.kind`, 'required string');
      if (!isStr(w.releaseDate) || !DATE.test(w.releaseDate)) err(`${p}.releaseDate`, 'must be YYYY, YYYY-MM or YYYY-MM-DD');
      if (!isStr(w.universe)) err(`${p}.universe`, 'required string');
      else if (!universeIds.has(w.universe)) err(`${p}.universe`, `unknown universe "${w.universe}"`);
      if (w.seq !== undefined) {
        if (!Number.isInteger(w.seq) || (w.seq as number) < 1) err(`${p}.seq`, 'must be a positive integer');
        else if (seqs.has(w.seq as number)) err(`${p}.seq`, `seq ${String(w.seq)} already used by "${seqs.get(w.seq as number)}"`);
        else seqs.set(w.seq as number, w.id);
      }
      if (w.runtimeMinutes !== undefined && !(typeof w.runtimeMinutes === 'number' && w.runtimeMinutes > 0)) {
        err(`${p}.runtimeMinutes`, 'must be a positive number');
      }
    });
    if (seqs.size > 0 && seqs.size < workIds.size) {
      warn('works', 'some works have no seq; share codes will skip them');
    }
  }

  if (!Array.isArray(input.connections)) {
    err('connections', 'must be an array');
  } else {
    const seen = new Set<string>();
    input.connections.forEach((c, i) => {
      const p = `connections[${i}]`;
      if (!isObj(c)) return err(p, 'must be an object');
      for (const end of ['from', 'to'] as const) {
        const v = c[end];
        if (!isStr(v)) err(`${p}.${end}`, 'required string');
        else if (!workIds.has(v)) err(`${p}.${end}`, `unknown work "${v}"`);
      }
      if (c.from === c.to) err(p, 'a work cannot connect to itself');
      if (!isStr(c.type) || !typeIds.has(c.type)) err(`${p}.type`, `unknown connection type "${String(c.type)}"`);
      if (c.weight !== undefined && ![1, 2, 3].includes(c.weight as number)) err(`${p}.weight`, 'must be 1, 2 or 3');
      if (c.spoilerBoundary !== undefined && !workIds.has(String(c.spoilerBoundary))) {
        err(`${p}.spoilerBoundary`, `unknown work "${String(c.spoilerBoundary)}"`);
      }
      if (c.note !== undefined && c.spoilerBoundary === undefined) {
        warn(`${p}.spoilerBoundary`, 'note has no spoiler boundary; it will show once both ends are watched');
      }
      const key = `${String(c.from)}>${String(c.to)}>${String(c.type)}`;
      if (seen.has(key)) warn(p, `duplicate connection ${key}`);
      seen.add(key);
    });
  }

  if (input.orders !== undefined) {
    if (!Array.isArray(input.orders)) {
      err('orders', 'must be an array');
    } else {
      const orderIds = new Set<string>();
      input.orders.forEach((o, i) => {
        const p = `orders[${i}]`;
        if (!isObj(o) || !isStr(o.id)) return err(p, 'needs an id');
        if (orderIds.has(o.id)) err(p, `duplicate order id "${o.id}"`);
        orderIds.add(o.id);
        if (!isStr(o.name)) err(`${p}.name`, 'required string');
        if (!Array.isArray(o.items)) return err(`${p}.items`, 'must be an array');
        const inOrder = new Set<string>();
        o.items.forEach((it, j) => {
          const id = typeof it === 'string' ? it : isObj(it) ? it.work : undefined;
          if (!isStr(id)) return err(`${p}.items[${j}]`, 'must be a work id or { work }');
          if (!workIds.has(id)) err(`${p}.items[${j}]`, `unknown work "${id}"`);
          if (inOrder.has(id)) err(`${p}.items[${j}]`, `"${id}" appears twice`);
          inOrder.add(id);
        });
      });
    }
  }

  return { ok: !issues.some((i) => i.severity === 'error'), issues };
}

/** Like `validateDataset`, but throws a readable error listing every problem. */
export function assertDataset(input: unknown): asserts input is Dataset {
  const { ok, issues } = validateDataset(input);
  if (!ok) {
    const lines = issues.filter((i) => i.severity === 'error').map((i) => `  ${i.path || '(root)'}: ${i.message}`);
    throw new Error(`Invalid dataset:\n${lines.join('\n')}`);
  }
}
