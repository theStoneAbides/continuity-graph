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
examples/holmes/      public-domain example dataset (used by tests)
docs/design.md        design decisions and rationale
```

Planned: `packages/react` (headless components/hooks: `useDocket`, `<ArcLane>`, `<CrossRefs>`), React as a **peer** dependency; `examples/` demo app.

## Commands

```
pnpm install
pnpm test        # vitest
pnpm typecheck
pnpm build       # tsup -> ESM + CJS + .d.ts
```
Before publishing: `npx @arethetypeswrong/cli --pack .` in `packages/core`.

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

1. Fill in `[YOUR NAME]` in LICENSE files.
2. `git init`, first commit, push to GitHub.
3. Build `packages/react` against the Holmes example.
4. Add a small demo app in `examples/`.
5. Changesets + GitHub Action publishing to npm with provenance; publish `0.x` once the Bureau runs on it.

Ideas not built yet: episode-level interleaving, character/thematic filters, custom user orders with warnings, order comparison view.

## Housekeeping

- The project is built with AI assistance; keep the README note saying so ("Built with AI assistance (Claude). All code and data reviewed by the maintainer.").
- License: MIT.
