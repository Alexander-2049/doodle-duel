# ADR-0011: Pluggable game modes

**Status:** Accepted · 2026-12-07

## Context

The first version had one set of rules, "duel": everybody draws the same prompt, voters judge anonymous pairs. Device testing
asked for other ways to play, starting with **telephone** (draw → guess → draw … along a chain of players) and later a
pictures-only chain. The duel rules were spread through `RoomManager` (phase transitions, duels, vote buffering, scoring), so a
second mode would have meant `if (mode === …)` in every method.

## Decision

Split the realtime layer into what all modes share and what a mode decides.

- **`RoomManager` (shared):** rooms, sockets, participants and roles, the mutation queue + persistence, the phase timer,
  pause/resume/skip/end, the drawing board of the current round, drawing moderation, the tech HUD.
- **`GameMode` (`server/realtime/modes/mode.ts`), one instance per live room:**
  - `start`, `advance(state, reason)`: which phase follows which;
  - `phaseEntered`, `participantsChanged`: what each participant is sent (a duel, a task);
  - `snapshot(who)`: its part of a (re)connect snapshot;
  - `restore`: rebuilds in-memory state after a restart;
  - `drawingHidden`, `flush`, `dispose`;
  - optional message handlers: `vote`, `guess`, `like`.
- A mode talks back only through a small `ModeHost`: clock, RNG, repositories, broadcast/send, advance.
- Pure rules stay in `server/domain/` per mode (`duels.ts` + `scoring.ts` for duel, `telephone.ts` for telephone),
  unit- and property-tested without I/O.
- What must survive a restart lives in `RoomState` (persisted whole, ADR-0002). The mode's own fields are caches.
- `settings.mode` picks the mode in the lobby; it cannot change once the game started.

The duel code was **moved, not rewritten**: the refactor commit changes no test, and all unit, integration and E2E tests pass
before any telephone code is added.

## Consequences

- A new mode is a new class + a domain module + its UI phases; the manager and the transport do not change.
- Statuses are shared (`drawing`, `voting`, `results`, …); a mode may add its own (`guessing`, `reveal`), so clients switch on
  `settings.mode` + `phase.status`.
- One instance per room keeps mode state next to the room. A second server instance would still need sticky rooms (ADR-0003).
