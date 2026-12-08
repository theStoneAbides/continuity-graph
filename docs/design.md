# Design notes

Distilled from the planning conversation (2026-12-07). Decisions first, reasons second.

## The two projects

| | continuity-graph (this repo) | Bureau of Branch Records (separate repo, later) |
|---|---|---|
| What | Reusable engine for watch orders, connections, spoilers, arc layout | Unofficial MCU fan guide |
| Content | None. Example data is public domain (Holmes) | MCU dataset, case-file theme |
| Distribution | GitHub repo, MIT (npm publishing deferred) | Static site |

Build the package first, with a real consumer from day one: the `examples/` demo plus the Bureau linked locally (`pnpm link` / `file:`). Publishing to npm is deferred (decided 2026-12-08); the repo goes public on GitHub when it's used. If npm comes back: `0.x` once the Bureau runs on it, `1.0` after the API holds through a second franchise.

## Architecture: three layers

1. **core** (this package): pure TS, no DOM, no runtime deps. Data model, validation, graph, orders and generators, spoiler rules, arc layout, storage adapter interface.
2. **UI adapter** (`packages/react`, next): headless hooks and components; React as a peer dependency; arcs drawn as hand-written SVG (no D3). A Web Components wrapper can come later; keeping logic in core makes that cheap.
3. **App** (Bureau): content pack, theme, routing.

## Data model

- **Work**: `id`, optional stable `seq`, `title`, `kind`, `releaseDate` (YYYY / YYYY-MM / YYYY-MM-DD), `universe`, `runtimeMinutes`, `tags`, free-form `meta`.
  - Series enter at the **season** level (Loki S1 and S2 sit in different places).
- **Universe**: `id`, `designation` ("Earth-616"), `name`, `status` (e.g. on-screen / published / fan-assigned / disputed), `aliases`, `sources`.
- **Connection**: `from`, `to`, `type`, `weight` (1–3, default 2), `note`, `spoilerBoundary`, `sources`.
- **Order**: curated list of work ids with optional per-item notes and sources.
- **Franchise config**: connection types (with `required` and a style hint), universe label, designation statuses.

Chronological order is **editorial, not computed**: sources disagree (including Disney+'s own timeline). Store it as a list with a source.

## Orders

Curated (in data): release, chronological, spoiler-safe chronological, multiverse order, character arcs, thematic threads.

Generated (in core):
- `byRelease`
- `prepFor(target)`: transitive required context, sorted by a base order. The headline feature ("prep for Avengers: Doomsday").
- `timeBudget(minutes, { target })`: target's context first, then most-connected works; returns `cut`.
- `constrainedShuffle(seed)`: random topological order; reproducible.
- `analyzeOrder`: warnings for any order, including user-built ones.

Planned: custom user orders (drag to build, share by URL) that surface warnings.

## Spoilers

- Store progress as a **set of watched ids**, never a position: positions differ between orders.
- "Mark reviewed through here" = watch every work up to that index in the current order.
- Work visibility: watched / next / visible / redacted (redaction optional; next can be revealed).
- Thread visible when both ends are watched; note visible when `spoilerBoundary` is watched too. Write notes so they reveal nothing past their boundary.
- Hidden items are counted ("2 cross-references classified") rather than silently dropped.

## Arc diagram

Watch order is the spine; connections are arcs beside it. Depth assignment keeps nested threads from crossing (see CLAUDE.md). `direction: 'backward'` marks arcs where the payoff comes first (e.g. a prequel released later), which the UI can style differently. On phones, arcs become per-card cross-reference chips; the text list of references is the accessible equivalent of the arcs.

## Storage and sync

- One namespaced `localStorage` key with `{ v: 1, watched, updatedAt }`; fall back to memory when storage fails.
- Cross-device without a backend: share codes (bitset over `seq`, base64url, version prefix `a`) and export/import.

## Hosting, cost, external calls (Bureau)

- Static site; Cloudflare Pages free tier (unlimited bandwidth). Expected cost ≈ a domain name.
- Bundle all data and self-host fonts. The only external requests: poster images.
- TMDB: free for non-commercial use with attribution (logo + "uses the TMDB API but is not endorsed or certified by TMDB"). Call the **API at build time only** (key stays in a CI secret), store poster `file_path`s in the dataset, load images from TMDB's image CDN at runtime, lazy-loaded, sensible sizes, placeholder fallback. Revisit if the site ever makes money.
- Don't store streaming availability; link out instead.

## Legal and provenance (not legal advice)

- Ideas aren't protected; code and text are. Don't copy other projects' code, data files or prose. Check licenses before reusing anything.
- Facts (titles, dates, directors, which film follows which) are fine. Write notes in our own words. Wikipedia/Fandom text is CC BY-SA: don't copy it.
- No Marvel logos or character art; posters only via TMDB with attribution. Clear "unofficial fan project, not affiliated with Marvel or Disney" notice.
- Built by prompting Claude on the Pro plan: Anthropic assigns its rights in outputs to the user; copyrightability of AI output depends on human authorship, so keep commits, design notes and edits as a record. Run a license/similarity scanner (e.g. ScanCode) in CI.
- AI disclosure isn't legally required here; we add a short README/About note anyway.

## Bureau of Branch Records: design direction

Mockups: https://claude.ai/artifact/JCbQEqhK1Zu84cBg33Gn8X (made under the earlier placeholder name "The Variance Files").

- Theme: mid-century government case files (manila folders, typewriter type, stamps, redaction bars), TVA-flavored without using TVA/Loki marks, logos, Miss Minutes, or the show's exact motifs.
- Spoilers as redaction; marking watched = "declassify"; Earth numbers as file designations; connections as red string.
- Separate desktop and mobile layouts.
- Fonts: Special Elite (display), IBM Plex Mono / Sans (body), self-hosted (SIL OFL).
- Screens: watch-order docket, title case file, Earth designations registry.
- Universes in v1: Earth-616 (primary), Fox X-Men, Sony's Spider-Man films, Raimi and Webb Spider-Man, Netflix Defenders, What If…? / X-Men '97. Some designations in the mockup are unverified; verify before shipping data.
- First orders: release, chronological, spoiler-safe chronological, Prep for X.
