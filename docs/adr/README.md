# Architecture Decision Records

Short records of decisions that are expensive to change. Format: Context → Decision → Consequences.

| #                                                  | Decision                                                                                | Status   |
| -------------------------------------------------- | --------------------------------------------------------------------------------------- | -------- |
| [0001](0001-framework-nuxt.md)                     | Nuxt 4 (Vue 3 + Nitro), TypeScript strict, as a full-stack framework                    | Accepted |
| [0002](0002-database-mongodb.md)                   | MongoDB as the database                                                                 | Accepted |
| [0003](0003-realtime-websocket-single-instance.md) | WebSocket on Nitro, authoritative in-memory room state, single instance                 | Accepted |
| [0004](0004-hosting-render-atlas.md)               | Free hosting: Render + MongoDB Atlas M0 + GitHub Actions                                | Accepted |
| [0005](0005-identity-anonymous-tokens.md)          | Anonymous token-based identity, optional accounts                                       | Accepted |
| [0006](0006-stroke-format.md)                      | Drawings as normalised vector strokes                                                   | Accepted |
| [0007](0007-styling-scss-postcss.md)               | SCSS design tokens + PostCSS pipeline, no CSS framework                                 | Accepted |
| [0008](0008-avatars-dicebear-photo-face.md)        | Avatars with DiceBear Open Peeps + optional photo face (sharp re-encoding)              | Accepted |
| [0009](0009-look-and-motion.md)                    | Sketchbook look, GSAP choreography for rare events, layouts for any host aspect ratio   | Accepted |
| [0010](0010-i18n-own-typed-dictionaries.md)        | EN/LV/RU interface with own typed dictionaries, per-device language, translated prompts | Accepted |
| [0011](0011-pluggable-game-modes.md)               | Pluggable game modes: shared RoomManager, rules in a GameMode per room                  | Accepted |
| [0012](0012-security-headers-csp.md)               | Security headers on every response, nonce-based CSP without `unsafe-eval`               | Accepted |
