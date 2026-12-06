# 01 · Specification & architecture

**Date:** 2026-12-06

## Goal
Before any code: define *what* is built, for whom, how it is checked, and the decisions that are expensive to change.
This follows the Spec-Driven Development flow: spec → architecture/ADR → **human approval** → implementation.

## What was added
| File | Content |
|---|---|
| [`docs/spec.md`](../docs/spec.md) | Problem & goal, roles (host / player / voter / spectator / optional account), game rules, 6 user journeys with acceptance criteria, non-functional requirements, non-goals, mapping to the course requirements |
| [`docs/architecture.md`](../docs/architecture.md) | Deployment diagram, server modules (hexagonal), phase state machine, MongoDB data model (ER), WebSocket protocol, sequence diagram of one round |
| [`docs/adr/`](../docs/adr/README.md) | 7 Architecture Decision Records: Nuxt 4, MongoDB, WebSocket + single instance, Render + Atlas hosting, anonymous tokens, stroke format, SCSS + PostCSS |

## Key decisions (short)
- **Game loop:** `lobby → drawing (60 s) → voting (20 s) → results (10 s) → … → finished`; after the host presses *Start*, it runs by itself.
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
| Check | Result |
|---|---|
| Every course guideline (1–8) maps to a concrete feature | ✅ spec §7 |
| Every journey has testable acceptance criteria | ✅ AC1.1 – AC6.2 |
| Presentation constraint (≈ 6 min, autonomous play, late joiners) | ✅ rules §3.8, J1, J6 |
| Spec approved by the author | ⏳ pending (gate before step 02) |

## Requirements progress
No code yet; spec §7 shows how each requirement will be covered.

## Next step
02 · Walking skeleton: Nuxt 4 project, linters, Docker MongoDB, `/api/health`, tests, CI.
