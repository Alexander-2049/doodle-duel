# 14 · Game modes: the architecture and "telephone"

**Asked (device testing, 2026-12-07):** the code supported only one way to play, and other modes should be possible.
The first one: one player draws, the next guesses the drawing, the guess is passed to the next player to draw, and so on.
The author's choices:

- only draw ↔ guess for now (a pictures-only chain can come later on the same base);
- at the end, a reveal with likes and a podium of the most-liked players.

## 14a · Rules behind an interface (refactor, `50b8016`)

The duel rules lived inside `RoomManager`. They now sit behind a `GameMode` interface (**ADR-0011**,
`server/realtime/modes/mode.ts`). The two sides split like this:

- **`RoomManager` (shared by all modes):**
  - rooms, sockets, roles;
  - the mutation queue and persistence;
  - the phase timer, pause, skip and end;
  - the drawing board of the current round;
  - moderation and the HUD.
- **A mode (one instance per live room):**
  - which phase follows which (`start`, `advance`);
  - what each person receives (`phaseEntered`, `participantsChanged`, `afterChange`);
  - its part of a reconnect `snapshot`;
  - `restore` after a server restart;
  - its own messages (`vote`, `guess`, `like`).

The duel code moved **as is** into `modes/duel.ts`. The refactor commit changes no test. Unit, integration and all E2E tests
passed before any telephone code was written.

```mermaid
classDiagram
  class RoomManager {
    rooms, sockets, roles
    mutate() persist() broadcast()
    phase timer · pause · skip · end
    drawing board · moderation · HUD
  }
  class GameMode {
    <<interface>>
    start(state)
    advance(state, reason)
    phaseEntered() afterChange()
    snapshot(who) restore()
    vote() guess() like()
  }
  class DuelMode {
    duels · vote buffer · scoring
  }
  class TelephoneMode {
    tasks · guesses · reveal · likes
  }
  RoomManager --> GameMode : one per room
  GameMode <|.. DuelMode
  GameMode <|.. TelephoneMode
  DuelMode ..> duels_ts : domain
  TelephoneMode ..> telephone_ts : domain
```

## 14b · The telephone mode

**Rules** (pure, `server/domain/telephone.ts`):

- Every player gets a chain with a **secret prompt**.
- Odd steps draw (the text before), even steps guess (the drawing before).
- At step _k_ player _i_ works on chain _(i + k − 1) mod n_. There are _n_ steps (at most 10), so nobody sees a chain twice.
- A guess left empty passes on the last text; a blank drawing is shown as "nothing drawn".
- When everyone has guessed, the step ends at once.

**Server** (`modes/telephone.ts`):

- each player gets their own `task`;
- the projector sees who has answered (`submitted`), never the content;
- the reveal goes chain by chain, card by card (4 s prompt, 8 s drawing, 6 s guess, or the host's `N`);
- phones like cards: never their own, once each;
- the podium counts likes.
- The chains live in `RoomState.telephone` (saved with the room), and drawings stay in `drawings` with round = step.
  So a restart in the middle of a step brings back every task (tested).
- The gallery **does not show any telephone drawing before the game is over**: earlier it would reveal the chains.

**Protocol (Zod, `shared/schemas`):**

- client → server: `mode` (host, lobby), `guess`, `like`;
- server → client: `settings`, `task`, `submitted`, `chain`;
- statuses `guessing` and `reveal`; settings `mode` and `guessSec`.

**UI:**

- **Lobby:** mode picker in the host panel (two options and one line about the chosen one; Start stays in view at 4:3).
- **Phone:**
  - drawing your secret;
  - guessing the drawing you were handed (`GuessCard`; you can change your answer, the note line never moves);
  - the newest reveal card with ❤️.
- **Projector:**
  - "everyone draws their own secret" over the live anonymous wall;
  - guess progress (✓ per player);
  - the reveal wall with every card of the chain and authors (the game is over) (`ChainStage`);
  - the podium of likes.
- **Gallery:** the chains, with replay on click.
- Texts in EN, LV and RU.

**Fixes found on the way:**

- **Stale drawings after a reconnect:** drawings from a reconnect snapshot stayed in memory into the next round, so the
  canvas could start with old strokes. Now they are cleared when the round changes. The same bug was latent in duel mode.
- **Replay restarting:** every like re-sends the chain, which restarted the newest card's replay. Strokes are now kept per
  card, so the replay plays once.
- **Reveal too fast:** 4 s cards were too short to like from a phone; the times went up.
- **Two layouts overflowed:** the mode picker pushed Start off a 4:3 screen, and the guess card cut off Send on the
  smallest phone. Both were found by screenshots and the new fit test.

## Tests

- `tests/unit/telephone.test.ts` (7 tests, fast-check):
  - **properties:** every step is a permutation; nobody works on a chain twice; every chain has exactly one entry
    per step by the right author;
  - guess cleaning and rules;
  - blank drawings;
  - reveal order;
  - likes: only for cards already shown, never your own, once each.
- `tests/integration/telephone.test.ts` (real mongod) plays a whole game:
  - the mode cannot change after start;
  - three different secret prompts;
  - the drawing to guess and a blank one;
  - guesses can be changed;
  - **a server restart in the middle of a step brings back the task**;
  - the last guess ends the step early;
  - the next drawer gets the right guess;
  - reveal and likes;
  - the podium.
- `tests/e2e/telephone.spec.ts` plays the whole game in browsers (host and 3 phones):
  - the projector never shows a secret prompt;
  - guess progress;
  - each drawer gets one of the guesses;
  - own entry vs. a like;
  - the podium "1. Anna: 1 like";
  - the gallery shows three chains with every guess.
- `tests/e2e/fit.spec.ts` has a new telephone test:
  - guess and reveal on 4 phone sizes;
  - the lobby (Start visible) and the full reveal wall on 4:3, 16:9, 21:9 and portrait, without scrolling.
- Duel tests are unchanged.
- `npm run check`: 109 unit and integration tests. E2E: 42/42 passed three runs in a row before the new fit test; 43/43 with it.

| Lobby: the host picks the mode        | Phone: your own secret prompt             | Phone: guess the drawing you were handed |
| ------------------------------------- | ----------------------------------------- | ---------------------------------------- |
| ![](assets/14-01-host-lobby-mode.png) | ![](assets/14-02-phone-secret-prompt.png) | ![](assets/14-03-phone-guess.png)        |

| Projector: who has answered               | Reveal: the chain card by card, with likes | Phone: ❤️ for someone else's card |
| ----------------------------------------- | ------------------------------------------ | --------------------------------- |
| ![](assets/14-04-host-guess-progress.png) | ![](assets/14-05-host-reveal.png)          | ![](assets/14-06-phone-like.png)  |

| Podium of likes                         | Gallery: the chains                  |
| --------------------------------------- | ------------------------------------ |
| ![](assets/14-07-host-podium-likes.png) | ![](assets/14-08-gallery-chains.png) |
