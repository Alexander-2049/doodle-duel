# ADR-0003: WebSocket with authoritative in-memory room state on a single instance

**Status:** Accepted · 2026-12-06

## Context

Phones send many small stroke updates; the projector must see them with low latency; timers must be consistent for everyone.

## Decision

- One WebSocket endpoint `/_ws` (Nitro/crossws). Peers subscribe to a room topic (pub/sub).
- A `RoomManager` keeps each active room's state **in memory** and is the single authority for phases and timers
  (server time). Every phase transition, drawing and vote is persisted to MongoDB, so state can be rebuilt after a restart.
- Strokes relayed to screens are throttled/batched; DB writes for strokes are buffered per drawing.
- **Single instance** only.

## Consequences

- Simple and fast; no message broker needed.
- Horizontal scaling would need a shared pub/sub (e.g. Redis or MongoDB change streams) and room affinity. That is out of scope and documented as a limitation.
- A deploy/restart drops sockets: clients auto-reconnect and receive a `snapshot`.
