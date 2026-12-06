# Doodle Duel: Product Specification

Status: **draft, awaiting approval** · Version 0.2 · 2026-12-06 (0.2: avatars, look & feel, rare events, screen formats)

## 1. Problem & goal

At a lecture or a party, one shared screen (projector/TV) is watched by many people who each have a phone.
Doodle Duel turns that setup into a self-running drawing game: people join in seconds, draw on a theme,
vote for the better drawing in duels, and watch the results on the big screen. **No one has to explain
rules or press buttons between rounds.**

Primary use case: the author's **7-minute course presentation**. About 6 minutes of it is live play:
the audience plays on its own while the author explains the architecture, pointing at the live **tech HUD**.

## 2. Roles

| Role                          | Who                                          | Can                                                                                                                                                  |
| ----------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Host**                      | whoever created the room (no account needed) | sees the projector screen; starts, pauses, skips a phase, ends the game; hides an inappropriate drawing; also chooses own participation mode (below) |
| **Player**                    | a participant                                | draws during _drawing_ and votes during _voting_                                                                                                     |
| **Voter**                     | a participant                                | only votes in duels                                                                                                                                  |
| **Spectator**                 | a participant                                | only watches the shared state on their device                                                                                                        |
| **Account user** _(optional)_ | anyone who registers                         | saves own theme packs, sees history of the games they hosted                                                                                         |

Every participant, the host included, can switch between **player / voter / spectator** at any time.
A change takes effect from the next phase where it matters: a new player starts drawing in the next drawing phase.

## 3. Game rules

1. Phases: `lobby → drawing → voting → results → drawing → … → finished`.
2. The host presses **Start** in the lobby. Start requires ≥ 2 players (or ≥ 1 player + bots in dev/demo).
3. **Drawing** (default 60 s): every player gets the round's theme and draws on a canvas.
4. **Voting** (default 20 s): every player and voter receives a sequence of duels: two drawings side by side,
   tap the better one. A participant never gets a duel that contains their own drawing. The same duel is
   never shown to the same participant twice.
5. **Results** (default 10 s): the projector shows the round's winners and the animated leaderboard.
6. **Scoring:** each duel won = **100 points** to the drawing's author. Blank drawings (no strokes) are excluded from duels.
   If a round has fewer than 2 non-blank drawings, voting is skipped.
7. After the configured number of rounds (default 5), or when the host ends the game, it moves to **finished**
   and shows the podium.
8. **Late join:** joining during _drawing_ lets you draw immediately; joining during _voting/results_ means
   you vote now and draw from the next round.
9. Phase timers are server-authoritative; clients only display them.

## 4. Avatars

Every participant has an **avatar** shown in the lobby, on the live wall, in duels (after voting), on the leaderboard and podium.

- **Generator:** the open-source library [DiceBear](https://www.dicebear.com) (MIT), hand-drawn style **Open Peeps**
  (CC0 artwork by Pablo Stanley), which fits the sketchbook look. The game sets the **face** (mood) itself: happy in the lobby,
  focused while drawing, sleepy when offline. The avatar is a small JSON config (style + options + seed), and the SVG is rendered from it.
- **Editor:** hair, accessories, colours, background, “🎲 random”, live preview with a little idle animation (blink/bob).
- **Photo as face (optional):** the user uploads a photo, crops it to the face (circle) and it replaces the avatar's face, while the hair and body stay.
  The client uploads a 512×512 crop (≤ 1 MB). The server detects the type from the bytes, re-encodes it to a 256×256 WebP
  (which strips EXIF/GPS) and stores it in MongoDB (≈ 5–15 KB per photo).
- **Persistence:** anonymous users keep the avatar in the browser (localStorage) and send it on join; account users store it in their profile.
- **Privacy & moderation:** uploading needs an explicit consent tick; the host can hide any participant's photo (falls back to the drawn face);
  photos of anonymous participants are deleted with the room (TTL).

## 5. Look & feel

- **Style: “sketchbook”.** Grid/dotted paper with subtle grain, hand-drawn (rough.js) borders and buttons, marker/handwriting display font,
  drawings “taped” onto the wall, stickers and doodles in the margins, the timer as a pencil that wears down.
- **Attention to detail** (things to discover): avatars blink and react (cheer when winning a duel, sulk when losing),
  the pencil leaves a trail when the timer runs, paper corners curl on hover, a different doodle in the margin each round,
  the cursor turns into a pencil on canvases, the confetti is made of paper scraps.
- **Rare-event animations**, each with its own choreography, not just a reorder:
  | Event                                      | Animation (idea)                                                                                                       |
  | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
  | Leader dethroned                           | the crown slips off the old leader, flies along an arc and lands on the new one; the old leader's avatar looks shocked |
  | Big comeback (+3 places or more)           | the row shoots up with a speed-line trail and a “COMEBACK!” stamp                                                      |
  | Flawless round (won every duel)            | a gold star sticker slaps onto the drawing                                                                             |
  | Tie for first place                        | both rows shake hands / split crown                                                                                    |
  | Unanimous duel                             | “100%” rubber stamp on the drawing                                                                                     |
  | Last-second stroke                         | “just in time!” scribble near the drawing                                                                              |
  | Participant milestones (10th, 25th joiner) | small paper-plane flyby in the lobby                                                                                   |
  | First join / first stroke of the game      | a short “and we're live” scribble                                                                                      |
- **Sound (optional, off by default on phones):** soft pencil, paper and stamp sounds on the host screen, with a mute toggle.
- **Motion:** state changes are always animated (Vue transitions, FLIP lists, GSAP timelines for choreographed events); `prefers-reduced-motion` reduces them to fades.
- **Authorship:** the footer/about shows “Made by **Aleksandrs Ahiļčenoks**”, and the same name goes into `<meta name="author">`.

## 6. Screen formats

The **host screen** must look composed on any display: **4:3 (primary, for the presentation)**, 16:10, 16:9, 21:9 and portrait,
from 1024×768 up to 4K. The layout is chosen by aspect ratio (`@media (aspect-ratio)` + container queries), and sizes scale fluidly (`clamp()`, `vmin`):

- 4:3 / 16:10: wall of drawings on top, leaderboard + HUD in a bottom strip;
- 16:9 / 21:9: wall on the left, leaderboard + HUD in a side column;
- portrait: stacked.
  **Phones:** 360–430 px wide portrait (landscape supported for drawing). Verified with screenshots at all these viewports.

## 7. Key user journeys & acceptance criteria

### J1. Host a game on the projector

- AC1.1 From the home page, “Create game” opens a room in ≤ 2 clicks, without registration.
- AC1.2 The host screen shows the room code, a QR code with the join link, and a live list of participants that animates in as they join.
- AC1.3 “Start” is disabled until the start condition holds; after Start, rounds advance automatically with no host action.
- AC1.4 The host can pause/resume, skip the current phase, end the game, and hide any drawing; hidden drawings disappear from all screens.
- AC1.5 Reloading the host page restores the host session (host token in an httpOnly cookie).

### J2. Join and play from a phone

- AC2.1 Scanning the QR opens `/r/{code}`; entering a nickname and choosing a role is the only required step (≤ 10 s).
  A random avatar is pre-generated; customising it is optional, and a saved avatar is reused automatically.
- AC2.1a The avatar editor previews changes instantly; an uploaded photo can be cropped and appears as the avatar's face on all screens.
- AC2.2 The canvas works with touch (Pointer Events): colour palette, brush size, eraser, undo, clear; the page does not scroll while drawing.
- AC2.3 Strokes appear on the projector's live wall within **≤ 300 ms** (p95, normal Wi‑Fi/4G).
- AC2.4 Duel voting is a single tap per duel, followed immediately by the next duel.
- AC2.5 After a temporary disconnect (screen lock, network switch) the phone reconnects and restores its state and drawing.

### J3. Vote or watch only

- AC3.1 A voter gets duels but no canvas; a spectator sees the current phase, timer and results.
- AC3.2 Switching role is possible from the participant screen at any time.

### J4. Gallery & history

- AC4.1 After a game, everyone with the link can open the gallery: drawings grouped by round, with stroke-by-stroke replay animation, filter by round/author.
- AC4.2 An account user sees the list of games they hosted with basic stats.

### J5. Optional account & theme packs

- AC5.1 Register/login/logout with email + password; validation errors are shown inline.
- AC5.2 An account user can create, edit (add/remove/reorder prompts), and delete theme packs, and choose one when creating a game.
- AC5.3 Without an account, built-in theme packs are available.

### J6. Tech HUD (presentation support)

- AC6.1 The projector shows, updated every second: participants online, WebSocket messages/s (in/out), MongoDB writes/s, average client round-trip latency, current phase.
- AC6.2 The HUD can be toggled with a key (`H`).

### J7. Rare events & screen formats

- AC7.1 When the leader changes, the “crown transfer” choreography plays on the host screen; the other events from §5 have their own animations.
- AC7.2 The host screen has no overflow or clipped text at 1024×768, 1440×900, 1920×1080, 2560×1080 and 1080×1920.

## 8. Non-functional requirements

- **Capacity:** one room with **≥ 40 concurrent participants** on the free hosting tier without visible lag (verified with bots).
- **Devices:** current mobile Chrome and Safari (iOS), desktop Chrome/Edge/Firefox for the projector; projector layout optimised for 16:9.
- **Motion:** all state changes are animated (transitions, FLIP lists, counters). `prefers-reduced-motion` is respected.
- **Accessibility:** keyboard-operable host controls, sufficient contrast, labelled controls (axe: no serious/critical violations).
- **Security:** input validated server-side (Zod); rate limits on REST and WS messages; tokens stored hashed; secrets only in environment variables; security headers.
- **Privacy/GDPR:** no personal data needed to play (nickname only). Avatar photos are optional, need consent and are stripped of metadata. Account emails are stored only for optional accounts. Rooms, drawings and avatar photos of anonymous games are deleted after 30 days (TTL index).

## 9. Non-goals (for this project)

- Text chat, friends, social features.
- Multiple server instances / horizontal scaling (documented limitation, see ADR-0003).
- Native mobile apps, offline mode.
- Image uploads other than avatar photos; drawings are vector strokes only.
- Automatic content moderation (only manual hiding by the host).

## 10. Course requirement mapping

| Requirement                        | Covered by                                                                                                                                                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dynamic web application, framework | Nuxt 4 (Vue 3 SSR + Nitro server)                                                                                                                                                                                                    |
| ≥ 5 dynamic elements               | canvas, live wall, synced timer, duel voting, animated leaderboard with rare-event choreography, tech HUD, QR + live online counter, avatar editor with photo cropping, gallery replay, theme-pack editor, theme toggle, role switch |
| Reuse of open-source solutions     | DiceBear avatars, rough.js, GSAP, canvas-confetti, QR generator, image cropper (licences listed in README)                                                                                                                           |
| SASS, pre/postprocessors           | SCSS modules (tokens, mixins, functions) + PostCSS (autoprefixer, preset-env, cssnano)                                                                                                                                               |
| Database, NoSQL bonus              | MongoDB                                                                                                                                                                                                                              |
| RESTful API                        | `/api/rooms`, `/api/theme-packs`, `/api/auth`, `/api/drawings`, `/api/stats`, `/api/health`, with an OpenAPI description                                                                                                             |
| Best practices                     | typed contracts, validation, tests (unit/property/integration/E2E), CI, security headers, a11y, ADRs                                                                                                                                 |
