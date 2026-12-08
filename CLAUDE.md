# CLAUDE.md

Guidance for Claude Code working in this repo. Read `docs/design.md` for the full reasoning behind these decisions.

## What this is

`continuity-graph` (free on npm as of 2026-12-08) is a **franchise-agnostic engine** for:
- watch orders (curated and generated),
- connection graphs between works (sequel, setup, cameo...),
- spoiler-safe progress (what a viewer may see given what they've watched),
- arc-diagram layout (threads drawn alongside a watch-order list).

Its first consumer will be **Bureau of Branch Records**, an unofficial MCU fan guide (separate repo, not started). The package must never contain franchise-specific content.

## Repo layout

```
packages/core/        the engine (pure TypeScript, zero runtime deps)
  src/types.ts        data model
  src/validate.ts     dataset validator (separate entry: continuity-graph/validate)
  src/graph.ts        indexes over a dataset
  src/orders.ts       byRelease, resolveOrder, prepFor, timeBudget, constrainedShuffle, analyzeOrder
  src/progress.ts     spoiler visibility rules
  src/layout.ts       arc nesting layout + SVG path helper
  src/storage.ts      progress stores + share codes
  test/               vitest
packages/react/       continuity-graph-react: headless hooks/components (React + core are peers)
  src/useDocket.ts    progress for an order: watched set, visibility, persistence, share codes
  src/ArcLane.tsx     useArcLane (geometry) + <ArcLane> (aria-hidden SVG)
  src/CrossRefs.tsx   useCrossRefs + <CrossRefs> (the accessible equivalent of the arcs)
  test/               vitest + jsdom
examples/holmes/      public-domain example dataset (used by tests)
examples/demo/        Vite + React demo on the Holmes data (private, never published)
docs/design.md        design decisions and rationale
.changeset/           Changesets config; .github/workflows/ has CI and release
```

React and the demo typecheck/test against core's `src/` (tsconfig `paths`, vitest/vite aliases); only `tsup` builds resolve the published `dist/`.

## Commands

```
pnpm install
pnpm test        # vitest
pnpm typecheck
pnpm build       # tsup -> ESM + CJS + .d.ts
pnpm dev         # demo app
pnpm changeset   # describe a change for the next release
```
Before publishing: `npx @arethetypeswrong/cli --pack . --profile node16` in `packages/core` and `packages/react` (CI runs it; the legacy node10 resolver cannot see the `/validate` subpath, which is accepted).

## Rules

- **Zero runtime dependencies in core.** Add a runtime dep only if writing it would take more than a day or be risky to get wrong; ask first. Dev deps are fine but keep the list short and the lockfile committed.
- **Core has no DOM or framework code.** Rendering lives in adapters. `layout.ts` returns geometry; `arcPath` returns a string.
- **Everything deterministic and pure** where possible (seeded shuffle, stable sort tie-breaks). Every behavior gets a test.
- **Keep the vocabulary generic**: works, universes, connections, orders. Franchise wording comes from `franchise` config (e.g. `universeLabel: "Earth"`).
- **Never copy code from other projects**, including the similar MCU fan sites (marvel-connection-atlas, marvel-universe-map, mcu-codex, TimeLiner, MCU Nexus). Write from the spec here. Use other libraries only through their public API docs.
- **Never renumber or reuse a work's `seq`**: share codes depend on it.
- Use the Holmes example (public domain) for tests and docs, never Marvel data.

## Core concepts (short)

- **Connection** `from -> to` means `from` sets up `to`. Types declare `required`; required links drive `prepFor` and missing-context warnings. Optional `weight` 1–3, `note`, `spoilerBoundary`.
- **Spoilers**: a work is watched / next / visible / redacted. A thread shows when both ends are watched; its note shows once `spoilerBoundary` is watched too.
- **Orders** return `{ works, notes, warnings }`. Warnings: `payoff-before-setup`, `missing-required`, `duplicate`.
- **Arc depth**: process arcs by span ascending; depth = 1 + max depth of already-placed arcs whose open intervals overlap.
- **Progress** is stored by work id under one versioned key; share codes are a bitset over `seq`, base64url, prefixed `a`.

## Status / next steps

Done: LICENSE names, git + GitHub (private repo), `packages/react`, demo app, Changesets + CI/release workflows.

1. Before the first publish: make the GitHub repo public (npm provenance requires it), add an `NPM_TOKEN` secret or set up npm trusted publishing for both packages, allow GitHub Actions to create pull requests (repo settings), bump past `0.0.0` with a changeset, then set the Actions variable `NPM_PUBLISH=true`. Until that variable is set, the release workflow never publishes (`changeset publish` would publish any version missing from npm, including `0.0.0`).
2. Start the Bureau against these packages (`pnpm link` / `file:`); publish `0.x` once it runs on them.

Ideas not built yet: episode-level interleaving, character/thematic filters, custom user orders with warnings, order comparison view.

## Housekeeping

- The project is built with AI assistance; keep the README note saying so ("Built with AI assistance (Claude). All code and data reviewed by the maintainer.").
- License: MIT.
