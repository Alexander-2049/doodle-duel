# ADR-0008: Avatars with DiceBear + optional photo face

**Status:** Accepted · 2026-12-06 · revised in step 05 (implementation details below)

## Context

Participants should have a personal avatar, optionally with their own photo instead of the face. The author prefers
reusing proven open-source solutions over drawing an avatar system from scratch.

## Decision

- Generate avatars with **DiceBear** (`@dicebear/core`, MIT) using the hand-drawn style **Open Peeps**
  (artwork licensed CC0 1.0). _Notionists was dropped:_ one style keeps the room visually consistent, and Open Peeps has
  30 face variants that the game uses as moods. An avatar is stored as a small JSON config `{ style, seed, options }` and rendered to SVG
  on the client (and on the server for thumbnails if needed).
- **Photo face:** a photo is cropped on the client (circle crop), resized to 256×256 WebP and uploaded via REST
  (`POST /api/avatars/photos`). The server sniffs the type, enforces the size limit, re-encodes the image (strips EXIF/GPS)
  and stores it in the `avatarPhotos` collection (binary, a few KB, so no GridFS needed).
  The client composes it as an SVG layer: the DiceBear face parts are disabled or masked, and the photo is clipped to the head shape under the hair layer.
- The exact face-removal technique per style (DiceBear options vs. SVG mask) is chosen and documented in the avatar step.

## Implementation (step 05)

- **Packages:** `@dicebear/core` + `@dicebear/open-peeps` pinned to **9.4.x** (core 11 is incompatible with the v9 styles),
  **sharp** 0.35 (Apache-2.0, prebuilt binaries for Windows and Linux) for server-side re-encoding.
- **Face removal:** Open Peeps has no truly empty face (`blank` still draws eyes and a mouth), so the SVG's face group
  `<g transform="translate(315 248)">` is emptied and the photo is drawn there as an `<image>` clipped to an ellipse
  `cx 440, cy 378, rx 110, ry 122` (measured on all 48 head shapes). Facial hair and accessories come later in the SVG,
  so beards and glasses stay drawn on top of the photo. A unit test checks this for every head shape.
- **Upload:** the client crops a 512×512 image (pan/zoom inside the same oval) and sends multipart `photo` + `consent=true`,
  limit 1 MB. The server: format from the bytes (`sharp().metadata()`), `limitInputPixels` 40 MP, EXIF auto-rotate, 256×256
  `cover` with attention-based cropping, WebP q82, all metadata dropped. `GET` serves it `immutable` with
  `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'`.
- **Moderation:** the host toggles `photoHidden` on a participant; `toPublicParticipant` replaces `photoId` with `null`
  for everybody, so a hidden photo cannot be fetched from the client state. A newly uploaded photo resets the flag.
- **Retention:** TTL index on `expiresAt` (30 days), the same lifetime as rooms.

## Consequences

- Avatars look consistent with the sketchbook style; licences allow free use (attribution still given in README/about).
- Photos are personal data: consent, host hide, TTL deletion (see spec §4, §8).
- New dependency surface: DiceBear packages are pinned and reviewed like every dependency.
