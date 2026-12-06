# 09 · Phone screens that fit, and the LAN address on the projector

**Date:** 2026-12-06

## Goal (author's feedback after testing on a real phone)

1. Shortcuts work with the **keyboard and the mouse**. Done in step 08: every shortcut has a button, and keys
   match the physical key, so they work with any layout.
2. Phone screens are built for phones. The appearing and disappearing **address bar on Android and iOS** must
   not cause scrolling. More generally, no screen should scroll unnecessarily at normal sizes. The reported bug:
   in the avatar editor the sheet itself scrolled by a few pixels, down to the "Looks good!" button.
3. On a local network the projector must show an address the phones can open (the LAN IP, not `localhost`),
   or the real domain name when there is one.

## 1 · Phone shell: one screen high, the content gives way

```mermaid
flowchart TB
  subgraph Shell["layouts/app.vue · height: 100dvh"]
    H[header: logo + theme · fixed height]
    subgraph Main["main · flex: 1, min-height: 0"]
      P["page: flex column<br/>(home / join / room)"]
      P --> F["flexible part<br/>canvas stage · option grid"]
    end
    C[footer: one-line credit]
  end
```

- **`100dvh`** (dynamic viewport height) follows the address bar: when the bar slides in or out, the shell
  resizes instead of the document getting taller than the visible area. `100vh` is kept as a fallback for old
  browsers.
- The home page and the room page use the new `app` layout. Content pages (styleguide) keep the normal
  scrolling layout.
- Heights scale with the screen: gaps `clamp(…, 2dvh, …)`, avatar `clamp(4.5rem, 15dvh, 7.5rem)`, hero title
  `min(…, 5.2dvh)`. Very short screens drop secondary text first: the input hint, the home pitch and the server
  status.
- **Drawing:** the canvas sits in a `container-type: size` stage that takes whatever height the prompt, timer,
  tools and role switch leave. The paper is `min(100cqw, 100cqh)`, the largest square that fits. The tool
  buttons shrink to 36 px only on the narrowest phones, so all seven fit in one row, and the swatches can shrink
  so that ten fit on a 320 px screen.
- The phase section never shrinks below its content (`flex: 1 0 auto`). Before this, on a 375×553 screen the
  role switch was drawn **over** the toolbar: nothing scrolled, but buttons overlapped. The canvas gives way
  instead.

## 2 · Avatar sheet: only the option grid scrolls

Before: the sheet had `max-height: 92dvh; overflow: auto`, and the editor grid had its own `max-height: 38dvh`
scroll. The two scrolls were nested, so on a phone the sheet could move by a few pixels and hide "Looks good!".

Now the open sheet is a flex column with `overflow: hidden`. Inside the editor, the preview, tabs and button keep
their size, and **only the option panel** (`flex: 1; min-height: 0; overflow-y: auto`) scrolls. It has 4 px of
inner padding, so focus rings and the hover tilt never create a sideways scroll. The tabs shrink instead of
scrolling sideways.

## 3 · Join address: domain, or LAN IP instead of localhost

`GET /api/join-origin` → `{ "origin": "…" }`, used for the text and the QR on the host screen:

| Host screen opened at                       | Shown to phones                                     |
| ------------------------------------------- | --------------------------------------------------- |
| `NUXT_SITE_URL` set (deployment)            | that URL                                            |
| a real host name, e.g. `doodle.example.org` | the same origin (respects `X-Forwarded-Host/Proto`) |
| `localhost` / `127.0.0.1` / `::1`           | `http://<LAN IPv4>:<same port>`                     |

`pickLanAddress` ranks network adapters. It prefers private ranges (192.168 → 10 → 172.16–31) and physical
adapters over virtual ones (WSL, Hyper-V, VirtualBox, VMware, Docker, VPNs). It skips loopback and link-local
(169.254) addresses.

```text
$ curl localhost:3100/api/join-origin
{"origin":"http://192.168.0.100:3100"}
$ curl -H "Host: doodle.example.org" localhost:3100/api/join-origin
{"origin":"http://doodle.example.org"}
```

![host with LAN address](assets/09-01-host-lan-address.png)

## Screenshots

Two phones: 390×664 (iPhone 13 with both Safari bars shown) and 375×553 (iPhone SE with the bars shown, the
worst case). Every screen fits without scrolling.

| Home                                     | Join                                     | Avatar sheet                                     | Drawing                                     |
| ---------------------------------------- | ---------------------------------------- | ------------------------------------------------ | ------------------------------------------- |
| ![](assets/09-02-phone-home-390x664.png) | ![](assets/09-04-phone-join-390x664.png) | ![](assets/09-06-phone-avatar-sheet-390x664.png) | ![](assets/09-08-phone-drawing-390x664.png) |
| ![](assets/09-03-phone-home-375x553.png) | ![](assets/09-05-phone-join-375x553.png) | ![](assets/09-07-phone-avatar-sheet-375x553.png) | ![](assets/09-09-phone-drawing-375x553.png) |

## Audit

A script scanned every screen (home, join, sheet tabs, lobby, drawing, voting, results, final) at 4 phone sizes
and 4 host sizes. It reports the document scroll and every `overflow: auto` box with more content than room.

| Screen          | Before (worst)                      | After                        |
| --------------- | ----------------------------------- | ---------------------------- |
| home            | document +612 px                    | fits                         |
| join            | document +225 px                    | fits                         |
| avatar sheet    | sheet +324 px, tabs sideways +37 px | only the option grid scrolls |
| lobby           | document +111 px                    | fits                         |
| drawing         | document +183 px                    | fits (canvas resizes)        |
| results / final | document +108 px                    | fits                         |
| host screens    | fit at 4:3, 16:9, 21:9, portrait    | unchanged                    |

## Tests

| Suite                            | What is covered                                                                                                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/e2e/fit.spec.ts`          | home at 4 phone and 2 desktop sizes; join, every avatar-sheet tab ("Looks good!" fully on screen), lobby and drawing (whole toolbar on screen) at 4 phone sizes: nothing scrolls, nothing is clipped sideways |
| `tests/unit/join-origin.test.ts` | LAN adapter ranking: physical before virtual, private ranges order, no loopback or link-local                                                                                                                 |
| `playwright.config.ts`           | the E2E server lifts the per-IP join limit, since every test browser shares one IP                                                                                                                            |

```text
npm test          → 71 passed
npm run test:e2e  → 27 passed, 9 skipped
```

## Requirements progress

- **2 Framework / 4 SASS & PostCSS:** container queries (`cqw`/`cqh`), dynamic viewport units and `clamp()`
  sizing; postcss-preset-env handles the fallbacks.
- **8 Best practices:** mobile-first layout tested at real visible-viewport sizes, regression tests for
  scroll and overlap, zero-config LAN play.

## Next step

10 · Languages: English, Latvian and Russian. Flags to switch when joining (and on the home page); the browser
language is the default; prompts are shown in the player's language.
