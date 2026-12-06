# ADR-0005: Anonymous token-based identity, optional accounts

**Status:** Accepted · 2026-12-06

## Context

Joining must take seconds (nickname only). Anyone may create a room. Some features (saved theme packs, history) need a persistent identity.

## Decision

- Creating a room returns a random **host token**; joining returns a random **participant token**. Tokens are 256-bit random values,
  stored **hashed** (SHA-256) in MongoDB, kept by the browser in an httpOnly, SameSite=Lax cookie scoped to the room, and presented
  in the WebSocket `hello`.
- Optional **accounts** (email + password, hashed with scrypt/argon2) use sealed session cookies (`nuxt-auth-utils`).
  A logged-in user who creates a room becomes its `ownerId`.

## Consequences

- No personal data is required to play (GDPR minimisation).
- Losing the cookie means losing the seat; the user can simply re-join with a new nickname.
- Host-only actions are checked server-side against the host token.
