<script setup lang="ts">
import type { AvatarConfig } from '#shared/schemas/avatar'
import type { DrawOp } from '#shared/schemas/drawing'
import type { ParticipantRole } from '#shared/schemas/room'

/** The participant's live view on a phone (lobby & phases). */
const props = defineProps<{ code: string; participantId: string }>()

const {
  status,
  participants,
  phase,
  drawings,
  duel,
  reveal,
  results,
  snapshotVersion,
  lastError,
  send,
  rtt,
} = useRoomSocket(props.code, 'participant')
const now = useServerNow()

const me = computed(() => participants.value.find((p) => p.id === props.participantId))
const players = computed(() => participants.value.filter((p) => p.role === 'player' && p.connected).length)
const remaining = computed(() => (phase.value?.endsAt ? Math.max(0, phase.value.endsAt - now.value) : 0))

const roles: { value: ParticipantRole; label: string }[] = [
  { value: 'player', label: '✏️ play' },
  { value: 'voter', label: '🗳️ vote' },
  { value: 'spectator', label: '👀 watch' },
]
function changeRole(role: ParticipantRole) {
  if (me.value?.role !== role) send({ t: 'role', role })
}

// Avatar changes go through REST (PATCH /me); the WebSocket broadcast updates every screen.
const { save } = useProfile()
const editing = ref(false)
const draft = ref<AvatarConfig | null>(null)
function openEditor() {
  if (!me.value) return
  draft.value = { ...me.value.avatar }
  editing.value = true
}
async function saveAvatar() {
  editing.value = false
  if (!draft.value) return
  try {
    await $fetch(`/api/rooms/${props.code}/me`, { method: 'PATCH', body: { avatar: draft.value } })
    save({ avatar: draft.value })
  } catch {
    // The socket keeps showing the old avatar; nothing else to do.
  }
}

// ---- Drawing ----
const isDrawing = computed(() => phase.value?.status === 'drawing' && me.value?.role === 'player')
const myStrokes = computed(
  () => drawings.value.find((d) => d.participantId === props.participantId)?.strokes ?? [],
)
const timeUp = computed(() => isDrawing.value && remaining.value <= 0)
const canvasRef = ref<{ reset: (strokes: typeof myStrokes.value) => void } | null>(null)
watch(snapshotVersion, () => canvasRef.value?.reset(myStrokes.value)) // reconnect: server copy wins
function onDraw(op: DrawOp) {
  if (phase.value) send({ t: 'draw', round: phase.value.round, op })
}

// ---- Voting ----
const isVoting = computed(
  () => phase.value?.status === 'voting' && (me.value?.role === 'player' || me.value?.role === 'voter'),
)
function onVote(pairKey: string, pick: string) {
  send({ t: 'vote', pairKey, pick })
}

// ---- Results ----
const myRow = computed(() => results.value?.leaderboard.find((r) => r.participantId === props.participantId))
const rankChange = computed(() => {
  const r = myRow.value
  return r && r.prevRank !== null ? r.prevRank - r.rank : 0
})
const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

const mood = computed(() => {
  if (!phase.value || phase.value.status === 'lobby') return 'happy' as const
  if (phase.value.status === 'drawing') return 'focused' as const
  if (myRow.value && (phase.value.status === 'results' || phase.value.status === 'finished')) {
    if (myRow.value.rank === 1) return 'ecstatic' as const
    if (myRow.value.delta > 0) return 'happy' as const
    return 'sad' as const
  }
  return 'neutral' as const
})
</script>

<template>
  <div class="phone-room">
    <header class="phone-room__top">
      <span class="hand phone-room__code">room {{ code }}</span>
      <ConnectionBadge :status="status" :rtt="rtt" />
    </header>

    <div v-if="me && !isDrawing && !isVoting" class="phone-room__me">
      <button type="button" class="phone-room__avatar" aria-label="Edit your avatar" @click="openEditor">
        <AvatarImage :avatar="me.avatar" :mood="mood" size="clamp(4rem, 14dvh, 8rem)" />
      </button>
      <p v-if="me.photoHidden" class="phone-room__hidden-note">
        The host hid your photo, everyone sees the drawn face.
      </p>
      <p class="phone-room__name hand">{{ me.nickname }}</p>
      <RoleSticker :role="me.role" />
    </div>

    <Transition name="phase" mode="out-in">
      <section v-if="!phase || phase.status === 'lobby'" key="lobby" class="phone-room__panel">
        <h1 class="phone-room__headline">You're in! 🎉</h1>
        <p>Look at the big screen. The game starts when the host presses <strong>Start</strong>.</p>
        <p class="phone-room__waiting hand">
          {{ players }} {{ players === 1 ? 'player' : 'players' }} ready<span class="dots" aria-hidden="true"
            ><i>.</i><i>.</i><i>.</i></span
          >
        </p>
      </section>

      <section v-else-if="phase.status === 'finished'" key="finished" class="phone-room__panel">
        <h1 class="phone-room__headline">That's a wrap! 🏁</h1>
        <p v-if="myRow" class="phone-room__final hand" data-testid="my-final">
          You finished <strong>{{ ordinal(myRow.rank) }}</strong> with {{ myRow.score }} points
          {{ myRow.score === 0 ? '' : myRow.rank === 1 ? '👑' : myRow.rank <= 3 ? '🏅' : '' }}
        </p>
        <p>Thanks for playing. Check the big screen for the final podium.</p>
      </section>

      <section v-else-if="isVoting" :key="`vote-${phase.round}`" class="phone-room__voting">
        <div class="phone-room__brief">
          <p class="phone-room__round hand">round {{ phase.round }} / {{ phase.totalRounds }} · vote</p>
          <UiPencilTimer v-if="phase.durationMs" :remaining-ms="remaining" :total-ms="phase.durationMs" />
        </div>
        <DuelCard
          :duel="duel"
          :reveal="reveal"
          :participants="participants"
          :prompt="phase.prompt"
          @vote="onVote"
        />
      </section>

      <section
        v-else-if="phase.status === 'results'"
        :key="`results-${phase.round}`"
        class="phone-room__panel"
      >
        <p class="phone-room__round hand">round {{ phase.round }} / {{ phase.totalRounds }} · results</p>
        <template v-if="myRow">
          <p class="phone-room__delta" :class="{ 'is-zero': myRow.delta === 0 }" data-testid="my-delta">
            {{ myRow.delta > 0 ? `+${myRow.delta}` : 'no points' }}
          </p>
          <p class="phone-room__rank hand">
            you're <strong>{{ ordinal(myRow.rank) }}</strong>
            <span v-if="rankChange > 0" class="phone-room__up">▲ {{ rankChange }}</span>
            <span v-else-if="rankChange < 0" class="phone-room__down">▼ {{ -rankChange }}</span>
          </p>
          <p class="phone-room__note">
            {{ myRow.delta > 0 ? 'Your drawing won some duels!' : 'Next round is yours, keep going!' }}
          </p>
        </template>
        <p v-else class="phone-room__note">
          {{ results?.totalVotes ?? 0 }} votes this round. Look at the big screen for the winners!
        </p>
      </section>

      <section v-else-if="isDrawing" :key="`draw-${phase.round}`" class="phone-room__drawing">
        <div class="phone-room__brief">
          <p class="phone-room__round hand">round {{ phase.round }} / {{ phase.totalRounds }} · draw:</p>
          <h1 class="phone-room__prompt">{{ phase.prompt }}</h1>
          <UiPencilTimer v-if="phase.durationMs" :remaining-ms="remaining" :total-ms="phase.durationMs" />
        </div>
        <DrawCanvas ref="canvasRef" :initial="myStrokes" :disabled="timeUp" @op="onDraw" />
      </section>

      <section v-else :key="`${phase.status}-${phase.round}`" class="phone-room__panel">
        <p class="phone-room__round hand">round {{ phase.round }} / {{ phase.totalRounds }}</p>
        <h1 class="phone-room__headline">{{ phase.prompt }}</h1>
        <UiPencilTimer v-if="phase.durationMs" :remaining-ms="remaining" :total-ms="phase.durationMs" />
        <p v-if="phase.status === 'drawing'" class="phone-room__note">
          Players are drawing right now. Watch the big screen, the duels start soon!
        </p>
        <p v-else-if="phase.status === 'voting'" class="phone-room__note">
          Duels are on! Switch to <strong>vote</strong> to judge them too.
        </p>
      </section>
    </Transition>

    <fieldset v-if="me" class="phone-room__roles">
      <legend class="visually-hidden">Switch role</legend>
      <button
        v-for="r in roles"
        :key="r.value"
        type="button"
        class="phone-room__role"
        :class="{ 'is-active': me.role === r.value }"
        :aria-pressed="me.role === r.value"
        @click="changeRole(r.value)"
      >
        {{ r.label }}
      </button>
    </fieldset>

    <p v-if="lastError" class="phone-room__error" role="alert">{{ lastError.message }}</p>

    <UiSheet v-model:open="editing" title="Your avatar">
      <AvatarEditor v-if="draft" v-model="draft" @done="saveAvatar" />
    </UiSheet>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.phone-room {
  // Fills the phone shell: header, the current phase (takes the rest) and the role switch at the bottom.
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: clamp(f.space(2), 2dvh, f.space(5));
  width: 100%;
  max-width: 28rem;
  min-height: 0;
  margin-inline: auto;

  // The phase takes the free height but never shrinks below its content (that would overlap the role switch);
  // the canvas inside is what gives way.
  > section {
    flex: 1 0 auto;
  }

  &__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  &__code {
    font-size: f.font-size('lg');
  }

  &__me {
    display: grid;
    gap: f.space(1);
    justify-items: center;
  }

  &__avatar {
    padding: 0;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 50%;

    &:focus-visible {
      outline: 3px dashed f.c('focus');
      outline-offset: 4px;
    }
  }

  &__hidden-note {
    margin: 0;
    font-size: f.font-size('sm');
    color: f.c('text-muted');
  }

  &__name {
    margin: 0;
    font-size: f.font-size('xl');
  }

  &__panel {
    text-align: center;
  }

  &__drawing,
  &__voting {
    display: flex;
    flex-direction: column;
    gap: clamp(f.space(1), 1.5dvh, f.space(4));
  }

  &__delta {
    margin: f.space(2) 0 0;
    font-family: var(--font-hand);
    font-size: f.font-size('3xl');
    line-height: 1;
    color: var(--marker-green);
    animation: delta-pop f.duration('epic') f.ease('bounce');

    &.is-zero {
      font-size: f.font-size('2xl');
      color: f.c('text-muted');
    }
  }

  &__rank,
  &__final {
    margin: f.space(2) 0;
    font-size: f.font-size('xl');
  }

  &__up {
    color: var(--marker-green);
  }

  &__down {
    color: var(--marker-red);
  }

  &__brief {
    display: grid;
    gap: f.space(1);
    text-align: center;
  }

  &__prompt {
    margin: 0;
    font-size: f.font-size('xl');
    line-height: 1.1;
  }

  &__headline {
    margin: 0 0 f.space(3);
    font-size: f.font-size('2xl');
  }

  &__round {
    margin: 0;
    font-size: f.font-size('lg');
    color: f.c('text-muted');
  }

  &__waiting {
    font-size: f.font-size('xl');
  }

  &__note {
    margin-top: f.space(4);
    font-size: f.font-size('sm');
    color: f.c('text-muted');
  }

  &__roles {
    display: flex;
    gap: f.space(2);
    justify-content: center;
    padding: 0;
    margin: 0;
    border: 0;
  }

  &__role {
    min-height: clamp(2.25rem, 6dvh, 2.75rem);
    padding: 0 f.space(3);
    font: inherit;
    color: f.c('text');
    cursor: pointer;
    background: f.c('surface');
    border: 2px dashed f.c('line');
    border-radius: f.radius('blob');
    transition: transform f.duration('fast') f.ease('bounce');

    &.is-active {
      color: #22252b;
      background: var(--marker-yellow);
      border-style: solid;
      transform: rotate(-2deg);
    }
  }

  &__error {
    color: f.c('accent');
    text-align: center;
  }
}

.dots i {
  font-style: normal;
  animation: dot 1.4s infinite;

  &:nth-child(2) {
    animation-delay: 0.2s;
  }

  &:nth-child(3) {
    animation-delay: 0.4s;
  }
}

@keyframes delta-pop {
  0% {
    opacity: 0;
    transform: scale(0.2) rotate(-20deg);
  }

  60% {
    opacity: 1;
    transform: scale(1.2) rotate(4deg);
  }
}

@keyframes dot {
  0%,
  60%,
  100% {
    opacity: 0.2;
  }

  30% {
    opacity: 1;
  }
}

.phase-enter-active,
.phase-leave-active {
  transition:
    opacity f.duration('base') f.ease('standard'),
    transform f.duration('base') f.ease('emphasized');
}

.phase-enter-from {
  opacity: 0;
  transform: translateY(1rem) rotate(2deg);
}

.phase-leave-to {
  opacity: 0;
  transform: translateY(-1rem) rotate(-2deg);
}
</style>
