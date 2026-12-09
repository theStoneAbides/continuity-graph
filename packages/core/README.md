# continuity-graph

> Franchise-agnostic engine for watch orders, connection graphs,
> spoiler-safe progress and arc-diagram layout. **Zero runtime dependencies.**

Give it a dataset of works (films, seasons, books…), the connections between
them, and any curated orders. It gives you back ordered lists, warnings, what a
viewer may safely see, and the geometry to draw connection threads alongside a
list. Rendering is up to you.

```ts
import { createGraph, byRelease, prepFor, workVisibility, referencesFor, timeProgress, layoutArcs, arcPath } from 'continuity-graph';
import { validateDataset } from 'continuity-graph/validate';

const { ok, issues } = validateDataset(data); // run in CI or at build time
const graph = createGraph(data);

const order = byRelease(graph).works;                    // or resolveOrder(graph, data.orders[0])
const prep = prepFor(graph, 'avengers-doomsday');        // shortest required context
const watched = new Set(['iron-man', 'hulk']);

const visibility = workVisibility(order, watched);       // watched | next | visible | redacted
const refs = referencesFor(graph, 'iron-man', watched);  // visible cross-refs + hidden count
const time = timeProgress(graph, order.works, watched);  // watched / total minutes, untimed works listed

const { arcs } = layoutArcs(order, graph.connections, {
  include: (c) => watched.has(c.from) && watched.has(c.to),
});
const d = arcPath(arcs[0], { step: 56, spine: 220, depthSpacing: 24 }); // SVG path
```

## Concepts

| Thing | What it is |
| --- | --- |
| **Work** | One unit: a film, a season, a book. Has a release date, a universe and an optional stable `seq`. |
| **Universe** | A continuity, with a display designation ("Earth-616") and a status ("on screen", "fan-assigned"). |
| **Connection** | `from` sets up `to`. Typed by the franchise config; types marked `required` drive "prep" orders. Optional `weight` (1–3), `note`, and `spoilerBoundary`. |
| **Order** | Curated lists in the data, or generated: `byRelease`, `prepFor`, `timeBudget`, `constrainedShuffle`. Every order comes back with warnings such as a payoff placed before its setup. |

## Spoiler rules

- A work is `watched`, `next` (first unwatched), `visible` or `redacted`.
- A connection's thread shows once **both ends** are watched.
- Its note shows once its `spoilerBoundary` work is watched too.
- `spoilerRisks(graph, order, watched)` flags, for an order that differs from
  release (e.g. story order), which unwatched works may spoil unwatched works
  placed later: `builds-on` (connected, likely) or `released-after` (possible).

## Progress

`createLocalStorageStore({ key })` keeps a viewer's watched set under one
versioned key and falls back to memory when storage is unavailable.
`encodeShareCode` / `decodeShareCode` pack progress into a short URL-safe code
using each work's `seq`, so progress can move between devices without a server.
Never reuse or renumber a `seq`.

## Example

`examples/holmes/dataset.json` is a small public-domain dataset (Conan Doyle's
Sherlock Holmes books) used by the tests and as a template.

## Credits

Built with AI assistance (Claude). All code and data reviewed by the maintainer.

## License

MIT
