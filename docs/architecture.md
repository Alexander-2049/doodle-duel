# Architecture

Status: **draft** · see ADRs in [`adr/`](adr/) for the reasoning behind each decision.

## 1. Deployment & communication

```mermaid
flowchart LR
  subgraph Clients
    P["📽️ Projector / host browser<br/>/r/{code}/screen"]
    M["📱 Phones<br/>/r/{code}"]
  end

  subgraph GH["GitHub"]
    R[(Repository)]
    CI["GitHub Actions<br/>lint · typecheck · tests · build"]
  end

  subgraph Render["Render (free web service)"]
    N["Nuxt 4 / Nitro (Node)<br/>SSR pages · REST /api/* · WebSocket /_ws"]
  end

  subgraph Atlas["MongoDB Atlas M0"]
    DB[(doodle-duel DB)]
  end

  P -- "HTTPS: SSR, REST" --> N
  M -- "HTTPS: SSR, REST" --> N
  P <-- "WSS: live state, strokes, HUD" --> N
  M <-- "WSS: strokes, votes, state" --> N
  N -- "TLS: MongoDB driver" --> DB
  R --> CI -- "deploy hook after green CI" --> N
```

- **HTTP (REST)** covers everything request/response shaped: create/join room, accounts, theme packs, gallery, stats, health.
- **WebSocket** covers everything live: phase changes, timer, participants, strokes, votes, HUD metrics.
- The server is the only writer to MongoDB; clients never talk to the database.

## 2. Server modules (hexagonal / ports & adapters)

```mermaid
flowchart TB
  subgraph Edge["Edge adapters"]
    API["server/api/*<br/>REST handlers (thin)"]
    WS["server/routes/_ws.ts<br/>WebSocket handler"]
  end
  subgraph App["Application"]
    RM["server/realtime/<br/>RoomManager · timers · HUD metrics"]
    SVC["services<br/>rooms · packs · auth · gallery"]
  end
  subgraph Domain["server/domain (pure, no I/O)"]
    FSM["phase state machine"]
    PAIR["duel pairing"]
    SCORE["scoring"]
    STROKE["stroke validation"]
  end
  subgraph Infra["Infrastructure adapters"]
    REPO["server/repositories/*<br/>MongoDB"]
  end
  SHARED["shared/schemas (Zod)<br/>REST + WS contracts"]

  API --> SVC
  WS --> RM
  RM --> Domain
  SVC --> Domain
  RM --> REPO
  SVC --> REPO
  API -. validates with .-> SHARED
  WS -. validates with .-> SHARED
```

- `server/domain` is pure TypeScript: no database, no clock, no randomness passed implicitly (time and RNG are injected).
  It is covered by fast unit and property-based tests.
- Repositories are tested against a real MongoDB (`mongod` started by mongodb-memory-server, no Docker needed).
- `shared/schemas` is the single source of truth for types used by both the Vue client and the server.

## 3. Game phase state machine

```mermaid
stateDiagram-v2
  [*] --> lobby
  lobby --> drawing: host Start (≥2 players)
  drawing --> voting: timer ends / host skip
  drawing --> results: <2 non-blank drawings
  voting --> results: timer ends / all duels voted / host skip
  results --> drawing: next round
  results --> finished: last round
  drawing --> finished: host End
  voting --> finished: host End
  results --> finished: host End
  lobby --> finished: host End
  finished --> [*]
  note right of drawing
    pause/resume freezes the
    remaining time of any phase
  end note
```

## 4. Data model (MongoDB)

```mermaid
erDiagram
  USERS ||--o{ THEME_PACKS : owns
  USERS |o--o{ ROOMS : "hosts (optional)"
  THEME_PACKS ||--o{ ROOMS : "used by"
  ROOMS ||--o{ ROUNDS : has
  ROUNDS ||--o{ DRAWINGS : has
  ROUNDS ||--o{ VOTES : has
  ROOMS ||--o{ AVATAR_PHOTOS : "participant photos"
  USERS |o--o| AVATAR_PHOTOS : "profile photo"

  USERS {
    ObjectId _id
    string email UK
    string passwordHash
    object avatar "style, seed, options, photoId"
    string name
    date createdAt
  }
  THEME_PACKS {
    ObjectId _id
    string ownerId "own packs only; built-in packs live in code"
    string name
    string[] prompts "ordered"
    date createdAt
    date updatedAt
  }
  ROOMS {
    ObjectId _id
    string code "unique among active"
    string hostTokenHash
    ObjectId ownerId "optional"
    object settings "mode, packId, drawSec, voteSec, guessSec, rounds"
    string[] prompts "copy of the pack's prompts at choice time"
    string status
    object[] participants "id, nickname, role, avatar(config, photoId), tokenHash, score, lastSeen"
    date expiresAt "TTL"
  }
  ROUNDS {
    ObjectId _id
    ObjectId roomId
    int n
    string prompt
    string phase
    date phaseEndsAt
  }
  DRAWINGS {
    ObjectId _id
    ObjectId roundId
    ObjectId roomId
    string participantId
    object[] strokes "color, width, points[[x,y,t]]"
    int wins
    bool hidden
  }
  VOTES {
    ObjectId _id
    ObjectId roundId
    string voterId
    string pairKey
    ObjectId winnerId
  }
  AVATAR_PHOTOS {
    ObjectId _id
    binary data "WebP 256x256, re-encoded by sharp, no metadata"
    string contentType
    int bytes
    date createdAt
    date expiresAt "TTL index, 30 days"
  }
```

Avatar photos are referenced from `participants[].avatar.photoId`. Hiding a photo is a flag on the participant
(`photoHidden`), not on the photo, so the host's decision is per room and the hidden id never leaves the server.

Theme packs: the built-in ones (Classic, Animals, Student life) are code in `shared/i18n/prompts.ts`, translated
into every language; own packs are documents in `theme_packs`, always queried with `ownerId`, so another account's
pack simply does not exist for you (404). A room **copies** the chosen pack's prompts, so editing or deleting a pack
never changes a game that already uses it.

Embedded vs referenced: participants are embedded in the room (bounded, always read together).
Drawings and votes are separate collections: they grow with players × rounds and are written frequently.
Unique index `(roundId, voterId, pairKey)` makes double voting impossible even under races.

## 5. Real-time protocol (WebSocket `/_ws`)

All messages are JSON `{ "t": "<type>", ... }`, validated with a Zod discriminated union on both sides.

| Direction | Type             | Purpose                                                                                                                |
| --------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| C→S       | `hello`          | authenticate with room code + participant/host token                                                                   |
| C→S       | `draw`           | drawing edit for a round: `add` (start/append a stroke, ≤ 64 points), `undo`, `clear`; sent every ~50 ms while drawing |
| C→S       | `vote`           | winner of an assigned duel                                                                                             |
| C→S       | `role`           | switch player / voter / spectator                                                                                      |
| C→S       | `moderate`       | host hides/shows a participant's photo face                                                                            |
| C→S       | `host`           | `start`, `pause`, `resume`, `skip`, `end`, `hide` (host only)                                                          |
| C→S       | `ping`           | latency measurement                                                                                                    |
| S→C       | `snapshot`       | full room state (on connect/reconnect), incl. the current round's drawings (all for the host, own for a player)        |
| S→C       | `phase`          | phase change with `endsAt`                                                                                             |
| S→C       | `participants`   | join/leave/role changes                                                                                                |
| S→C       | `draw`           | validated drawing edits relayed to host screens, batched every ~40 ms                                                  |
| S→C       | `duel`           | next duel for this voter                                                                                               |
| S→C       | `results`        | round winners + leaderboard                                                                                            |
| S→C       | `hud`            | metrics, once per second (screens only)                                                                                |
| S→C       | `pong` / `error` |                                                                                                                        |

## 6. One round, end to end

```mermaid
sequenceDiagram
  autonumber
  participant H as Host screen
  participant S as Nitro server
  participant DB as MongoDB
  participant A as Phone A
  participant B as Phone B
  S->>DB: insert round (prompt, phase=drawing)
  S-->>H: phase drawing, endsAt
  S-->>A: phase drawing, prompt
  S-->>B: phase drawing, prompt
  A->>S: stroke batches
  S-->>H: stroke (throttled)
  S->>DB: upsert drawing (buffered)
  Note over S: timer ends
  S-->>A: phase voting + duel (B vs C)
  S-->>B: phase voting + duel (A vs C)
  A->>S: vote winner
  S->>DB: insert vote (unique index)
  Note over S: timer ends
  S->>DB: aggregate wins → scores
  S-->>H: results + leaderboard
```
