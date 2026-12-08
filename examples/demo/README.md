# Demo

A small React app on the public-domain Holmes dataset
(`examples/holmes/dataset.json`). It exercises `continuity-graph` and
`continuity-graph-react` together: release, curated, "prepare for" and shuffled
orders; redaction of unread titles; arc threads beside the list; spoiler-safe
cross-references; order warnings; and moving progress with a share code.

```
pnpm install
pnpm dev        # from the repo root, or `pnpm --filter continuity-graph-demo dev`
```

Vite resolves both packages to their `src/` folders, so edits show up without
rebuilding them. Private package; never published.
