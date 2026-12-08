# continuity-graph-react

Headless React hooks and components for
`continuity-graph`: viewer progress, arc lanes and spoiler-safe
cross-references. No styles, no runtime dependencies; `react` and
`continuity-graph` are peer dependencies.

```tsx
import { byRelease, createGraph, createLocalStorageStore } from 'continuity-graph';
import { ArcLane, CrossRefs, useDocket } from 'continuity-graph-react';

const graph = createGraph(data);
const order = byRelease(graph).works;
const store = createLocalStorageStore({ key: 'my-guide:progress' }); // create once, outside components

function WatchList() {
  const docket = useDocket({ graph, order, store });
  return (
    <div style={{ display: 'flex' }}>
      <ArcLane graph={graph} order={order} watched={docket.watched} step={48} />
      <ol>
        {order.map((id, i) => (
          <li key={id} data-visibility={docket.visibility.get(id)} style={{ height: 48 }}>
            <input type="checkbox" checked={docket.isWatched(id)} onChange={() => docket.toggle(id)} />
            {docket.visibility.get(id) === 'redacted' ? '[redacted]' : graph.work(id).title}
            <button onClick={() => docket.markThrough(i)}>Watched through here</button>
            <CrossRefs graph={graph} work={id} watched={docket.watched} />
          </li>
        ))}
      </ol>
    </div>
  );
}
```

## API

| Export | What it does |
| --- | --- |
| `useDocket({ graph, order, store?, policy? })` | Watched set, per-work visibility, `next`, counts, `toggle`, `markThrough`, `setWatched`, `reset`, `shareCode`, `importShareCode`. Saves to `store` on change (memory by default). |
| `useArcLane(options)` | Arc layout with SVG path data and a viewport size, for drawing your own threads. |
| `<ArcLane>` | Draws those arcs as an `<svg>`. Arcs use `currentColor`, take dash and width from the connection type's `style` hint, and carry `data-type`, `data-direction`, `data-weight`, `data-visibility`, `data-depth`. `renderArc` replaces the default path. |
| `useCrossRefs(graph, work, watched)` / `<CrossRefs>` | The threads of one work a viewer may see, plus a count of the hidden ones. Notes appear only once their spoiler boundary is watched. |

`<ArcLane>` is `aria-hidden`: render `<CrossRefs>` (or your own list from
`useCrossRefs`) as the accessible equivalent. On narrow screens, drop the lane
and keep the cross-references.

`step` must match the height (or width, for a horizontal lane) of each row in
your list, so the arcs line up with the items.

Progress loads synchronously from `store` on first render. When rendering on
the server, defer the component to the client or pass a store that is empty on
the server.

## License

MIT
