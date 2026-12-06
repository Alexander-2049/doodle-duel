# ADR-0008: Avatars with DiceBear + optional photo face

**Status:** Accepted (technical details verified during implementation) · 2026-12-06

## Context

Participants should have a personal avatar, optionally with their own photo instead of the face. The author prefers
reusing proven open-source solutions over drawing an avatar system from scratch.

## Decision

- Generate avatars with **DiceBear** (`@dicebear/core`, MIT) using the hand-drawn styles **Open Peeps** and **Notionists**
  (artwork licensed CC0 1.0). An avatar is stored as a small JSON config `{ style, seed, options }` and rendered to SVG
  on the client (and on the server for thumbnails if needed).
- **Photo face:** a photo is cropped on the client (circle crop), resized to 256×256 WebP and uploaded via REST
  (`POST /api/avatars/photo`). The server sniffs the type, enforces the size limit, re-encodes the image (strips EXIF/GPS)
  and stores it in the `avatarPhotos` collection (binary, ≤ 200 KB, so no GridFS needed).
  The client composes it as an SVG layer: the DiceBear face parts are disabled or masked, and the photo is clipped to the head shape under the hair layer.
- The exact face-removal technique per style (DiceBear options vs. SVG mask) is chosen and documented in the avatar step.

## Consequences

- Avatars look consistent with the sketchbook style; licences allow free use (attribution still given in README/about).
- Photos are personal data: consent, host hide, TTL deletion (see spec §4, §8).
- New dependency surface: DiceBear packages are pinned and reviewed like every dependency.
