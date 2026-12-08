/** Stable identifier for a work (a film, a season, a special, an episode...). */
export type WorkId = string;
/** Stable identifier for a universe / continuity. */
export type UniverseId = string;
/** Identifier of a connection type declared in the franchise config. */
export type ConnectionTypeId = string;

/** Where a fact came from. Keep these so readers can check the data. */
export interface Source {
  label: string;
  url?: string;
}

/** One watchable/readable unit. Granularity is up to the dataset (film, season, episode...). */
export interface Work {
  id: WorkId;
  /**
   * Stable positive integer, unique per dataset and never reused.
   * Needed for compact share codes; ids can be renamed, `seq` must not change.
   */
  seq?: number;
  title: string;
  /** Free-form kind such as "film", "season", "special", "short", "book". */
  kind: string;
  /** ISO date (YYYY-MM-DD or YYYY). Used for release ordering. */
  releaseDate: string;
  universe: UniverseId;
  runtimeMinutes?: number;
  tags?: string[];
  /** Anything the consuming app wants to carry (posters, directors...). Ignored by the engine. */
  meta?: Record<string, unknown>;
}

export interface Universe {
  id: UniverseId;
  /** Display designation, e.g. "Earth-616". */
  designation: string;
  name: string;
  /** Status id declared in `franchise.designationStatuses`, e.g. "on-screen", "fan-assigned". */
  status?: string;
  aliases?: string[];
  sources?: Source[];
}

export interface ConnectionType {
  id: ConnectionTypeId;
  label: string;
  /**
   * True when the `from` work is needed context for the `to` work.
   * Generators such as `prepFor` follow only required connections by default.
   */
  required: boolean;
  /** Rendering hint for UI adapters. The engine never reads it. */
  style?: { line?: 'solid' | 'dashed' | 'dotted'; width?: number };
}

/**
 * A directed link: `from` establishes something that `to` builds on.
 * (Sequels, setups, cameos, fallout...)
 */
export interface Connection {
  id?: string;
  from: WorkId;
  to: WorkId;
  type: ConnectionTypeId;
  /** Importance from 1 (trivia) to 3 (essential). Defaults to 2. */
  weight?: 1 | 2 | 3;
  /** Short explanation shown to the viewer. */
  note?: string;
  /**
   * The latest work whose content `note` may reveal. If unset, the note is
   * assumed safe once both `from` and `to` are watched.
   */
  spoilerBoundary?: WorkId;
  sources?: Source[];
}

export interface OrderItem {
  work: WorkId;
  note?: string;
}

/** A hand-curated order stored in the dataset. */
export interface OrderDef {
  id: string;
  name: string;
  description?: string;
  items: Array<WorkId | OrderItem>;
  sources?: Source[];
}

export interface FranchiseConfig {
  id: string;
  name: string;
  /** What to call a universe in UI copy, e.g. "Earth", "Timeline", "Continuity". */
  universeLabel?: string;
  connectionTypes: ConnectionType[];
  designationStatuses?: Array<{ id: string; label: string }>;
}

export interface Dataset {
  schemaVersion: 1;
  franchise: FranchiseConfig;
  universes: Universe[];
  works: Work[];
  connections: Connection[];
  orders?: OrderDef[];
}

/** A concrete, ordered list of works plus anything worth flagging about it. */
export interface ResolvedOrder {
  id: string;
  name: string;
  works: WorkId[];
  notes: Record<WorkId, string>;
  warnings: OrderWarning[];
}

export type OrderWarning =
  | { kind: 'payoff-before-setup'; connection: Connection; fromIndex: number; toIndex: number }
  | { kind: 'missing-required'; work: WorkId; requiredBy: WorkId; connection: Connection }
  | { kind: 'duplicate'; work: WorkId };
