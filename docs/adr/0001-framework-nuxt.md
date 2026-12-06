# ADR-0001: Nuxt 4 as the full-stack framework

**Status:** Accepted · 2026-12-06

## Context

The course requires a framework, a REST API and a dynamic UI. The game needs server-side rendering for fast first load
on phones, a REST API, and a WebSocket server, ideally in one deployable unit on a free host.
The author has not used Vue/Nuxt before (learning goal), but knows TypeScript.

## Decision

Use **Nuxt 4** (Vue 3 + Vite) with its **Nitro** server engine for SSR pages, REST endpoints (`server/api`) and
WebSocket (`server/routes/_ws.ts`, crossws). TypeScript in `strict` mode with `noUncheckedIndexedAccess`.
Validation and shared contracts with **Zod** in `shared/`.

## Consequences

- One language and one type system end to end; one process to deploy.
- Nitro WebSocket support needs a long-running Node server (not serverless); see ADR-0003/0004.
- Alternatives considered: Django + DRF (weaker typing, separate WS stack with Channels), SvelteKit (WS less integrated),
  FastAPI + Vue SPA (two languages, two deployables).
