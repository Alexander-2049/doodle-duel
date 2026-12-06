# 05 · Avatar editor and photo face

**Date:** 2026-12-06

## Goal

Spec §4 and AC2.1a: everyone can personalise the DiceBear Open Peeps avatar (hair, glasses, beard, colours) with an
instant preview. Anyone can also upload a photo that **replaces the avatar's face** on all screens, while hair, glasses
and beard stay drawn on top. Photos are personal data, so the step also covers consent, server-side re-encoding without
EXIF/GPS, moderation by the host, and automatic deletion.

## How the photo becomes a face

Open Peeps has no truly empty face: even `face: blank` draws eyes and a mouth. Instead of masking, the renderer
post-processes the SVG produced by DiceBear:

```mermaid
flowchart LR
  A[DiceBear createAvatar<br/>Open Peeps, config + mood] --> B{photoId?}
  B -- no --> S[SVG with a mood face]
  B -- yes --> C["empty the face group<br/>&lt;g transform=translate(315 248)&gt;"]
  C --> D["&lt;image href=/api/avatars/photos/ID&gt;<br/>clip-path: ellipse cx 440 cy 378 rx 110 ry 122"]
  D --> E["facial hair + accessories<br/>are later in the SVG → drawn on top"]
  E --> S2[SVG with a photo face]
```

The ellipse was measured on the real artwork: the face group was removed and a red ellipse was overlaid on different
head shapes (short hair, long hair, afro, bun with glasses, pompadour with a beard, hat). A unit test renders
**all 48 head shapes** with a photo and checks that the face group is empty, the photo is present, and the
glasses/beard groups come after it.

## Upload pipeline

```mermaid
sequenceDiagram
  autonumber
  participant P as Phone
  participant API as POST /api/avatars/photos
  participant SH as sharp
  participant DB as MongoDB avatarPhotos

  P->>P: pick photo → pan/zoom inside the face oval → canvas 512×512 (WebP or PNG)
  P->>API: multipart: photo + consent=true
  API->>API: rate limit 10 / 10 min, Content-Length ≤ 1 MB, consent required
  API->>SH: metadata(): real format from the bytes (JPEG/PNG/WebP/HEIC/AVIF/GIF)
  SH-->>API: 415 if not an image
  API->>SH: rotate (EXIF orientation) → 256×256 cover, attention crop → WebP q82, no metadata
  API->>DB: insert {data: Binary, bytes, expiresAt: +30 days (TTL)}
  API-->>P: 201 {photoId, url} + Location
  P->>P: avatar.photoId = id (the preview shows the photo face)
  P->>API: POST /rooms/{code}/join or PATCH /rooms/{code}/me {avatar}
  Note over API: assertPhotoExists: an avatar can only reference a stored photo (422 otherwise)
```

## What was added

| Area       | File                                                     | What                                                                                                                                                                                                                           |
| ---------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Media      | `server/media/avatar-photo.ts`                           | `normalizeAvatarPhoto`: sharp with a pixel limit, auto-rotate, 256×256 WebP, metadata dropped. `InvalidPhotoError` for non-images.                                                                                             |
| Repository | `server/repositories/avatar-photos.ts`                   | `avatarPhotos` collection (Binary), TTL index `expiresAt`, `insert` / `find` / `exists`.                                                                                                                                       |
| REST       | `server/api/avatars/photos/index.post.ts`, `[id].get.ts` | Upload (201 + `Location`; 400 without consent, 413 too large, 415 not an image, 429) and download (`immutable` cache, `nosniff`, `CSP default-src 'none'`).                                                                    |
|            | `server/api/rooms/[code]/me.patch.ts`                    | **PATCH** the participant's avatar after joining; the RoomManager broadcasts it to all screens.                                                                                                                                |
| Domain     | `server/domain/room.ts`                                  | `setAvatar` (a new photo resets the hide flag), `setPhotoHidden`; `toPublicParticipant` sends `photoId: null` when hidden, plus `hasPhoto` / `photoHidden` for the host UI.                                                    |
| WebSocket  | `shared/schemas/ws.ts`, `server/routes/_ws.ts`           | New client message `moderate {participantId, hidePhoto}`, host only.                                                                                                                                                           |
| UI         | `UiSheet.vue`                                            | Modal bottom sheet on the native `<dialog>` (focus trap, Esc, inert background for free), slides up on phones, card on wider screens.                                                                                          |
|            | `AvatarEditor.vue`                                       | Tabs (ARIA `tablist`, arrow keys): 48 hair thumbnails, glasses & co, beard & moustache, skin/clothes/background swatches, photo. The preview pops on every change and cycles moods (happy → LOL → shocked → focused → cheeky). |
|            | `PhotoCropper.vue`                                       | Pointer-drag to pan, wheel/slider to zoom, arrow buttons for keyboard users, the same oval as the face slot, consent checkbox, upload.                                                                                         |
|            | `JoinForm.vue`, `PhoneRoom.vue`                          | Tap the avatar (or “customise”) to open the editor before joining or later in the lobby (PATCH).                                                                                                                               |
|            | `LobbyCard.vue`, `HostScreen.vue`                        | 📷 / 🙈 button on cards with a photo: the host hides/shows it live. The phone explains: “The host hid your photo”.                                                                                                             |
| SCSS       | `_mixins.scss`                                           | `up()`/`down()` now `@error` on an unknown breakpoint. A typo (`'md'`) used to produce an empty media query that only failed later in the CSS minifier.                                                                        |

## Screenshots

Phone (Pixel 7), production build. The photo is a **synthetic test image** generated in the script (no real person).

| Hair (48 options)                     | Extras: sunglasses                        | Colours                                     |
| ------------------------------------- | ----------------------------------------- | ------------------------------------------- |
| ![hair](assets/05-01-editor-hair.png) | ![extras](assets/05-02-editor-extras.png) | ![colours](assets/05-03-editor-colours.png) |

| Photo: pan/zoom in the face oval + consent | Result: photo face, sunglasses drawn on top           |
| ------------------------------------------ | ----------------------------------------------------- |
| ![cropper](assets/05-04-photo-cropper.png) | ![photo preview](assets/05-05-photo-face-preview.png) |

On the projector, “Selfie” has the photo face. The faint 📷 in the corner of the card is the host's moderation button:

![host with photo face](assets/05-06-host-photo-face.png)

After the host pressed it, everybody sees the drawn face again (the button turned into 🙈), and the phone shows why:

| Host card after hiding                                  | Phone                                              |
| ------------------------------------------------------- | -------------------------------------------------- |
| ![hidden card](assets/05-07-host-photo-hidden-card.png) | ![phone note](assets/05-08-phone-photo-hidden.png) |

## Problems found and fixed during verification

| Problem                                                                                                              | Fix                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Production build failed: `[lightningcss minify] Invalid media query`, caused by `m.up('md')` with no such breakpoint | Fixed the call to `'tablet'`; the mixins now raise a Sass `@error` with the list of valid breakpoints    |
| In the photo tab the crop frame was cut off: the panel had a fixed height meant for the thumbnail grids              | The height limit only applies when the panel contains a grid (`:has()`); the sheet itself scrolls        |
| The cropper oval did not match the visible part of the photo in the avatar                                           | The visible area of a square photo in the 220×244 slot is 90 % × 100 %, so the oval is now `inset: 0 5%` |
| Lobby avatars were small on the 4:3 projector                                                                        | Size `clamp(3.5rem, 11cqi, 8rem)` (container query units)                                                |

## Tests

| Suite                                     | What is covered                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/avatar-photo.test.ts`         | A JPEG with EXIF (`Make: SecretPhone`, a GPS note) and orientation 6 → a 256×256 WebP **without EXIF/ICC**, the string is gone from the bytes, < 20 KB. PNG/WebP accepted. SVG with `onload` and an EXE header rejected.                                                                                                                                                                                    |
| `tests/unit/avatar-render.test.ts`        | Every mood gives a different face. The photo face works for **all 48 head shapes**, beard/glasses stay on top. The photo does not depend on the mood.                                                                                                                                                                                                                                                       |
| `tests/unit/room.test.ts`                 | A hidden photo never appears in the public view; a new photo resets the flag; editing an unknown participant changes nothing.                                                                                                                                                                                                                                                                               |
| `tests/integration/avatar-photos.test.ts` | Real `mongod`: binary round-trip, `expiresAt` = +30 days, TTL index, unknown/malformed ids.                                                                                                                                                                                                                                                                                                                 |
| `tests/e2e/avatars.spec.ts`               | Phone: editor → afro → upload the photo (consent first) → the stored file is WebP without EXIF → join; the projector shows the photo face; host hides → it disappears and the phone is told → show again; `PATCH /me` updates the projector live. REST rules: 400 without consent, 415 for a fake PNG, 201 + `Location`, 404/400 for unknown or invalid ids, 422 for an avatar pointing at a missing photo. |

```text
npm test          → Test Files 9 passed, Tests 37 passed
npm run test:e2e  → 23 passed, 5 skipped (multi-device scenarios run once)
npm run lint, npm run typecheck → clean
```

## Requirements progress

- **3 Dynamic elements:** the avatar editor with a live, animated preview and the photo cropper (drag, zoom) are new
  dynamic elements. Together with the QR/live lobby, the role switch and the theme, this makes 5 so far. ✅
- **7 RESTful API:** new resources `/api/avatars/photos` (POST/GET) and `PATCH /api/rooms/{code}/me`, with 201, 400, 413,
  415, 422 and 429 responses.
- **8 Best practices:** privacy by design: explicit consent, metadata stripped on the server, retention limit, moderation.

## Next step

06 · Drawing: the phone canvas (Pointer Events, palette, brush, eraser, undo), stroke batches over WebSocket with
validation and limits, and a live wall on the projector.
