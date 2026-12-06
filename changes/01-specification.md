# 01 · Specification & architecture

**Date:** 2026-12-06

## Goal

Before any code: define _what_ is built, for whom, how it is checked, and the decisions that are expensive to change.
This follows the Spec-Driven Development flow: spec → architecture/ADR → **human approval** → implementation.

## What was added

| File                                              | Content                                                                                                                                                                                                        |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`docs/spec.md`](../docs/spec.md)                 | Problem & goal, roles (host / player / voter / spectator / optional account), game rules, 6 user journeys with acceptance criteria, non-functional requirements, non-goals, mapping to the course requirements |
| [`docs/architecture.md`](../docs/architecture.md) | Deployment diagram, server modules (hexagonal), phase state machine, MongoDB data model (ER), WebSocket protocol, sequence diagram of one round                                                                |
| [`docs/adr/`](../docs/adr/README.md)              | 7 Architecture Decision Records: Nuxt 4, MongoDB, WebSocket + single instance, Render + Atlas hosting, anonymous tokens, stroke format, SCSS + PostCSS                                                         |

## Key decisions (short)

- **Game loop:** `lobby → drawing (60 s) → voting (20 s) → results (10 s) → … → finished`; after the host presses _Start_, it runs by itself.
- **Roles:** anyone can be a player, voter or spectator and switch at any time; the host chooses too.
- **Real-time:** a single WebSocket endpoint; the server holds the authoritative room state in memory and persists every change to MongoDB.
- **Data:** room with embedded participants; drawings and votes in their own collections; a unique index prevents double votes.
- **Hosting:** Render (Node server with WebSocket) + MongoDB Atlas M0 + GitHub Actions, all free tiers.

## Visualisations

The diagrams are written in Mermaid inside [`docs/architecture.md`](../docs/architecture.md) and render directly on GitHub:
deployment & communication, module structure, state machine, ER model, round sequence.

Game phases at a glance:

```mermaid
stateDiagram-v2
  direction LR
  [*] --> lobby
  lobby --> drawing: Start
  drawing --> voting: 60 s
  voting --> results: 20 s
  results --> drawing: next round
  results --> finished: last round
```

## Verification

| Check                                                            | Result                           |
| ---------------------------------------------------------------- | -------------------------------- |
| Every course guideline (1–8) maps to a concrete feature          | ✅ spec §7                       |
| Every journey has testable acceptance criteria                   | ✅ AC1.1 – AC6.2                 |
| Presentation constraint (≈ 6 min, autonomous play, late joiners) | ✅ rules §3.8, J1, J6            |
| Spec approved by the author                                      | ⏳ pending (gate before step 02) |

## Requirements progress

No code yet; spec §7 shows how each requirement will be covered.

## Next step

02 · Walking skeleton: Nuxt 4 project, linters, Docker MongoDB, `/api/health`, tests, CI.

---

## Revision 1 (same day): avatars, look & feel, screen formats, no Docker

The author's feedback on the first draft added these requirements:

| Change                                                                                                                                                                                        | Where                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| **Avatars**: DiceBear hand-drawn styles (Open Peeps / Notionists, CC0 artwork, MIT code), editor, optional photo used as the avatar's face (cropped, re-encoded, EXIF stripped, consent, TTL) | spec §4, [ADR-0008](../docs/adr/0008-avatars-dicebear-photo-face.md) |
| **Sketchbook visual style** + attention to detail (blinking/reacting avatars, pencil timer, curled paper corners, paper confetti, …)                                                          | spec §5                                                              |
| **Rare-event choreography** (crown transfer when the leader is overtaken, comeback, flawless round, unanimous duel, …) detected by a pure, unit-tested function                               | spec §5, [ADR-0009](../docs/adr/0009-look-and-motion.md)             |
| **Any host aspect ratio**: 4:3 primary (presentation), 16:10, 16:9, 21:9, portrait; verified by screenshots                                                                                   | spec §6, AC7.2                                                       |
| **Authorship** “Made by Aleksandrs Ahiļčenoks” in the footer/about and `<meta name="author">`                                                                                                 | spec §5                                                              |
| **No Docker**: real `mongod` via mongodb-memory-server for dev and tests (Docker would need BIOS virtualisation changes)                                                                      | [ADR-0002](../docs/adr/0002-database-mongodb.md)                     |
| ER diagram: avatar config on participants/users, new `avatarPhotos` collection                                                                                                                | [architecture §4](../docs/architecture.md#4-data-model-mongodb)      |

## Revision 2: agent instructions

| File                        | Purpose                                                                                                                                                                                                                                                                                                                           |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`AGENTS.md`](../AGENTS.md) | Cross-tool instructions for AI coding agents: project summary, the mandatory work loop (plan → implement → verify → requirements check → changes log → commit), architecture rules, don'ts (no weakening tests, no secrets, no Docker, no force-push/deploy without approval), definition of done. Commands are added in step 02. |
| [`CLAUDE.md`](../CLAUDE.md) | Imports `AGENTS.md` (`@AGENTS.md`) plus a few Claude Code specifics, so there is one source of truth                                                                                                                                                                                                                              |
