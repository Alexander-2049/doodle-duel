# ADR-0004: Free hosting on Render + MongoDB Atlas + GitHub Actions

**Status:** Accepted · 2026-12-06

## Context

The app must be publicly reachable for the presentation, at no cost, with WebSocket support.
Serverless platforms (Vercel, Netlify) do not keep WebSocket connections open.

## Decision

- **Render Free Web Service** runs the Nuxt Node server (`node .output/server/index.mjs`), HTTPS/WSS terminated by Render.
- **MongoDB Atlas M0** (free cluster) is the production database; connection string in Render environment variables.
- **GitHub Actions** runs CI on every push/PR; Render auto-deploys `main` only after checks pass.

## Consequences

- Render free instances sleep after ~15 min idle (cold start ≈ 1 min): the presentation runbook includes waking the app beforehand.
- Free instance resources are small: capacity is verified with the bot load script (target ≥ 40 participants).
- Secrets never live in the repository; `.env.example` documents the variables.
