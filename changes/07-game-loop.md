# 07 · Game loop: duels, scoring, leaderboard, rare events

**Date:** 2026-12-06

## Goal

Turn the drawing round from step 06 into a full game that runs without anybody touching the server
(spec J3–J5, J7.1):

- server timers move the phases: drawing → voting → results → next round → … → finished;
- every phone that can vote gets **duels** of two anonymous drawings, never its own;
- each won duel gives **100 points**; the projector shows the best drawings and an animated leaderboard;
- rare events get their own choreography (the crown transfer, stamps, stickers);
- the host can pause, resume, skip a phase or end the game.

## Phase machine

```mermaid
stateDiagram-v2
  [*] --> lobby
  lobby --> drawing: host "Start!" (≥ 2 players online)
  drawing --> voting: timer / host "next"<br/>≥ 2 non-blank drawings
  drawing --> results: < 2 drawings ("no contest")
  voting --> results: timer / host "next" /<br/>everyone has judged everything (+1.5 s)
  results --> drawing: timer / "next"<br/>(round < rounds)
  results --> finished: last round
  drawing --> finished: host "end game"
  voting --> finished: host "end game"
  results --> finished: host "end game"
  note right of drawing: pause keeps the remaining time<br/>(pausedRemainingMs), resume re-arms the timer
```

One timer per room (`armPhaseTimer`) is re-armed after every phase or pause change. `advance(code, from, round, reason)`
only acts if the room is still in `from` of `round`, so a timer and a "next" click can race safely. In tests the
scheduler is injected and fired by hand.

## One duel, end to end

```mermaid
sequenceDiagram
  participant V as Voter phone
  participant S as RoomManager
  participant DB as MongoDB
  participant H as Projector
  S->>V: duel {pairKey, left, right} (opaque drawing ids + strokes)
  V->>S: vote {pairKey, pick}
  S->>S: castVote (only the current duel, only one of its two drawings)
  S->>V: reveal {authors}  +  next duel
  S-->>H: votes {votes, voters} (throttled 150 ms)
  S-->>DB: votes.insertMany (batched, 500 ms / 50 votes)
  Note over S: voting ends → tally → scoreRound
  S->>DB: drawings.setWins (after the board is flushed)
  S->>H: results {leaderboard, top, events}
  S->>V: results
```

- **Opaque drawing ids:** `sha256(hostTokenHash:createdAt:round:participantId)`, 12 chars. A voter cannot learn the author
  before voting, and the id is stable, so votes can be restored after a restart.
- **Fair coverage:** the next duel is the pair shown the fewest times so far (ties broken randomly), excluding pairs
  with the voter's own drawing and pairs they already judged.
- **Restart:** a room loaded during voting rebuilds its duels from the saved drawings and replays the saved votes, so
  nobody gets the same pair twice and the counter continues.

## Rare events

| Event (spec §5)    | Detected when                                         | On the projector                                                                                                           |
| ------------------ | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `leader_dethroned` | the single leader before the round is not #1 any more | the crown slips off, flies along an arc (GSAP timeline) and lands on the new leader; the old leader's avatar looks shocked |
| `tie_for_first`    | two or more share rank 1                              | both rows wear a crown and get a "tie!" stamp                                                                              |
| `comeback`         | climbed 3 or more places                              | speed lines and a "COMEBACK!" stamp on the row                                                                             |
| `flawless`         | ≥ 2 wins, 0 losses                                    | a gold star sticker slaps onto the drawing                                                                                 |
| `unanimous`        | a duel with ≥ 3 votes, all for one side               | a "100%" rubber stamp on the drawing                                                                                       |
| `just_in_time`     | last stroke ≤ 2 s before the **timer** ran out        | a red "just in time!" scribble                                                                                             |
| `no_contest`       | fewer than 2 drawings                                 | a note instead of the podium                                                                                               |

Each event also gets a caption under the leaderboard, shown one after another. With `prefers-reduced-motion`
the leaderboard settles at once, replays are drawn instantly and there is no confetti.

## What was added

| Area      | File                                                                                                              | What                                                                                                                                                                                                                |
| --------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract  | `shared/schemas/game.ts`, `shared/schemas/ws.ts`                                                                  | Duel, reveal, leaderboard row, round results, rare events; WS `vote`, `duel`, `reveal`, `votes`, `results`; host `pause/resume/skip`; snapshot `duel/votes/results`                                                 |
| Domain    | `server/domain/duels.ts`                                                                                          | `createDuels`, `assignNext`, `castVote`, `tally`, `restoreVotes`, `hasMoreFor`                                                                                                                                      |
|           | `server/domain/scoring.ts`                                                                                        | `rank` (shared places), `scoreRound` (points, leaderboard with previous ranks, top 3, rare events)                                                                                                                  |
|           | `server/domain/room.ts`                                                                                           | `afterDrawing`, `enterVoting`, `enterResults`, `enterNextRound`, `isLastRound`, `pauseGame`, `resumeGame`                                                                                                           |
| Realtime  | `server/realtime/room-manager.ts`                                                                                 | phase timers, `advance`, duel hand-out, votes, early end, vote progress, final results broadcast, restore after restart                                                                                             |
| Storage   | `server/repositories/votes.ts`, `drawings.ts`                                                                     | `votes` collection (unique voter + duel per round, TTL), `insertMany` ignoring duplicates; `drawings.setWins`                                                                                                       |
| Phone     | `DuelCard.vue`, `PhoneRoom.vue`                                                                                   | Tap the better drawing → "my pick" stamp → authors revealed → next duel slides in; round points, place and ▲/▼; final place                                                                                         |
| Projector | `VotingStage.vue`, `ResultsStage.vue`, `Leaderboard.vue`, `FinalStage.vue`, `DrawingReplay.vue`, `HostScreen.vue` | anonymous voting wall with a ballot counter; podium with stroke-by-stroke replay; FLIP leaderboard with count-up and the crown flight; final podium with paper-scrap confetti; pause overlay; controls and P/N keys |
| Client    | `useRoomSocket.ts`, `useReducedMotion.ts`                                                                         | duel/reveal/votes/results state; reduced-motion flag for script animations                                                                                                                                          |

New dependencies: **GSAP 3.15** (timelines for the crown flight and score count-up; free "Standard no-charge" licence)
and **canvas-confetti 1.9** (ISC). Both are maintained and listed in the README.

## Screenshots

Production build; a scripted game with 4 players and 4 voters (voters pick drawings by ink colour, so the outcome is
deterministic): round 1 Anna wins 3–0, round 2 Max wins 6–0 and takes the crown.

| Phone: a duel                        | Phone: after the vote (authors revealed)      |
| ------------------------------------ | --------------------------------------------- |
| ![duel](assets/07-01-phone-duel.png) | ![reveal](assets/07-02-phone-duel-reveal.png) |

Projector while phones vote (anonymous drawings, live ballot counter):

![voting](assets/07-03-host-voting-4x3.png)

Round 1 results: a flawless, unanimous win, with a star sticker, a "100%" stamp and captions:

![results round 1](assets/07-04-host-results-round1.png)

The crown transfer in round 2, frame by frame (0.4 s apart): the crown slips off Anna, flies up in an arc and lands on Max:

![crown flight](assets/07-06-host-crown-flight.png)

![results round 2](assets/07-07-host-results-dethroned.png)

Same results on 16:9 and on a portrait screen:

![16:9](assets/07-08-host-results-16x9.png)

<img src="assets/07-09-host-results-portrait.png" alt="portrait" width="360">

| Phone: round results                       | Phone: final place                     |
| ------------------------------------------ | -------------------------------------- |
| ![results](assets/07-05-phone-results.png) | ![final](assets/07-12-phone-final.png) |

Pause (timer frozen, stage dimmed) and the final podium with confetti:

![paused](assets/07-10-host-paused.png)

![final podium](assets/07-11-host-final-podium.png)

## Problems found and fixed during verification

| Problem                                                                                                       | Fix                                                                                                           |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Drawing wins were 0 in MongoDB: `setWins` ran before the board had saved the drawings                         | flush the board first, then `setWins` (integration test checks the sum of wins)                               |
| Vote progress never reached the host when voting ended quickly (trailing-only throttle)                       | leading + trailing throttle                                                                                   |
| The last voter's reveal was cut off when everyone had voted                                                   | early end waits 1.5 s (`earlyEndDelayMs`, 0 in tests)                                                         |
| After "end game" mid-round the final screen had no standings                                                  | the last results are broadcast on `finished` too                                                              |
| "just in time!" fired when the host pressed "next" right after a stroke                                       | only counted when the **timer** ended the drawing phase                                                       |
| Spectators received `duel: null` messages                                                                     | duels go only to players and voters                                                                           |
| The crown flew off the top of the screen when the new leader was in row 1                                     | the arc peak is clamped to the viewport                                                                       |
| Portrait results stayed side by side: `@container` on the container element itself never matches              | the grid moved into an inner element                                                                          |
| The podium drawing was small on 4:3, and the "100%" stamp tiny on 16:9                                        | event captions moved under the leaderboard; podium sized by entry count; stickers sized in `cqi` of the paper |
| The voting wall showed "vs" between fixed pairs, but every phone gets its own random pairs                    | no pairs on the projector: an anonymous, shuffled wall sized with `useFitGrid`                                |
| Revealed names on the phone were grey (inherited disabled-button colour); 🏅 for 0 points on the final screen | explicit text colour; medals only with points                                                                 |

## Tests

| Suite                                 | What is covered                                                                                                                                                                                                                                                                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tests/unit/duels.test.ts`            | all pairs; no own drawing and no repeats; pending duel kept; vote validation; tally; restore; **property test**: random voters never see their own drawing or a pair twice, coverage stays balanced                                                                                                                      |
| `tests/unit/scoring.test.ts`          | shared ranks; 100 points per win; voters not ranked; top 3 order; tie, flawless, dethroned, comeback, unanimous; a first win is not "dethroned"; no contest; just in time                                                                                                                                                |
| `tests/unit/room.test.ts`             | phase transitions with fresh timers, pause/resume keeps the remaining time, end clears pause                                                                                                                                                                                                                             |
| `tests/integration/game-loop.test.ts` | real `mongod`, manual timers: full game of 2 rounds (duels for players and voters only, own drawing excluded, early end, 6 votes = 600 points, votes and wins in MongoDB, pause stops the timer, no-contest round, finished); vote rejections and role switch; **restart during voting** restores timer, duels and votes |
| `tests/e2e/game-loop.spec.ts`         | host + 2 players + 1 voter in separate browsers: pause/resume, "N" key, duel and reveal, results without waiting, leaderboard, +100 on the winner's phone, next round, end game, final podium and "1st", no page errors                                                                                                  |

```text
npm test          → Test Files 14 passed, Tests 66 passed
npm run test:e2e  → 25 passed, 7 skipped (multi-device scenarios run once)
npm run lint, npm run typecheck → clean
```

## Requirements progress

- **1 Dynamic web application:** a complete multiplayer game now runs end to end (ticked).
- **3 Dynamic elements:** #3 synced phase timer with pause, #4 duel voting, #5 animated leaderboard and podium are done.
- **6 NoSQL:** `votes` collection with a compound unique index, unordered bulk inserts, `bulkWrite` wins.
- **8 Best practices:** pure, property-tested domain; idempotent phase transitions; batched writes; restart recovery;
  reduced-motion support; anonymous voting.

## Next step

08 · Tech HUD and bots: live metrics on the projector (online, WS msg/s, Mongo writes/s, latency) and
`scripts/bots.ts` that joins 30–40 bots which draw and vote, as a load test and a demo safety net.
