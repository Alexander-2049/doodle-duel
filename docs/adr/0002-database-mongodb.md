# ADR-0002: MongoDB as the database

**Status:** Accepted · 2026-12-06

## Context

NoSQL gives bonus points in the course. The data is document-shaped: a room with embedded participants and settings,
drawings with nested arrays of strokes and points, theme packs with prompt lists.

## Decision

Use **MongoDB**: a real `mongod` started by **mongodb-memory-server** (single-node replica set) locally and in tests, **Atlas M0** in production. Access it through the
official Node driver behind repository interfaces (`server/repositories`). Schemas are enforced at the application edge
with Zod, plus MongoDB indexes (unique, TTL).

## Consequences

- Strokes are stored as-is (no join tables); one drawing = one document.
- Uniqueness rules (one vote per voter per duel, active room codes) live in **unique indexes**, not just code.
- No relational joins: gallery/stats use the aggregation pipeline.
- Atlas M0 limits (512 MB, shared CPU) are enough for a course project; writes are buffered/batched for strokes.

## Update 2026-12-06: no Docker

Docker Desktop needs hardware virtualisation enabled in BIOS on the author's machine, so Docker is **not** required:

- **Tests (local + CI):** `mongodb-memory-server` downloads the official `mongod` binary once (cached) and starts a real single-node
  replica set per test run. These are real integration tests, not mocks.
- **Local development:** `npm run db` starts the same binary as a background process with a persistent data directory (`.data/mongo`).
  The fallback is a free Atlas cluster for development (a separate one from production).
- **GUI:** MongoDB Compass (optional) or the Atlas Data Explorer.
