<script setup lang="ts">
import type { AvatarConfig } from '#shared/schemas/avatar'
import type { DrawOp } from '#shared/schemas/drawing'
import type { ParticipantRole, PublicParticipant } from '#shared/schemas/room'

/** The participant's live view on a phone (lobby & phases). */
/** `initialMe` (from the REST room) renders the player's row before the WebSocket snapshot, also on the server. */
const props = defineProps<{ code: string; participantId: string; initialMe?: PublicParticipant }>()

const {
  status,
  participants,
  phase,
  drawings,
  duel,
  results,
  snapshotVersion,
  lastError,
  send,
  rtt,
  snapshot,
  settings,
  task,
  chain,
} = useRoomSocket(props.code, 'participant')
/** Telephone mode (ADR-0011): every player has their own task per step. */
const telephone = computed(() => settings.value?.mode === 'telephone')
const galleryPath = computed(() => (snapshot.value ? `/g/${snapshot.value.gameId}` : null))
const now = useServerNow()

const me = computed(
  () =>
    participants.value.find((p) => p.id === props.participantId) ??
    (participants.value.length === 0 ? props.initialMe : undefined),
)
const players = computed(() => participants.value.filter((p) => p.role === 'player' && p.connected).length)
const remaining = computed(() => (phase.value?.endsAt ? Math.max(0, phase.value.endsAt - now.value) : 0))

const { t, ordinal, prompt: localizedPrompt, errorText } = useI18n()
const roles = computed((): { value: ParticipantRole; label: string }[] => [
  { value: 'player', label: `✏️ ${t('roles.play')}` },
  { value: 'voter', label: `🗳️ ${t('roles.vote')}` },
  { value: 'spectator', label: `👀 ${t('roles.watch')}` },
])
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
const isDrawing = computed(
  () =>
    phase.value?.status === 'drawing' &&
    me.value?.role === 'player' &&
    (!telephone.value || task.value?.kind === 'draw'),
)
const drawPrompt = computed(() =>
  task.value?.kind === 'draw' ? localizedPrompt(task.value.prompt) : localizedPrompt(phase.value?.prompt),
)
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

// ---- Telephone ----
const guessTask = computed(() =>
  phase.value?.status === 'guessing' && task.value?.kind === 'guess' ? task.value : null,
)
const guessUp = computed(() => !!guessTask.value && remaining.value <= 0)
function onGuess(text: string) {
  if (guessTask.value) send({ t: 'guess', step: guessTask.value.step, text })
}
const isRevealing = computed(() => phase.value?.status === 'reveal' && !!chain.value)
function onLike(chainId: number, step: number) {
  send({ t: 'like', chain: chainId, step })
}

// ---- Results ----
const myRow = computed(() => results.value?.leaderboard.find((r) => r.participantId === props.participantId))
const rankChange = computed(() => {
  const r = myRow.value
  return r && r.prevRank !== null ? r.prevRank - r.rank : 0
})

const mood = computed(() => {
  if (!phase.value || phase.value.status === 'lobby') return 'happy' as const
  if (phase.value.status === 'drawing' || phase.value.status === 'guessing') return 'focused' as const
  if (myRow.value && (phase.value.status === 'results' || phase.value.status === 'finished')) {
    if (myRow.value.rank === 1) return 'ecstatic' as const
    if (myRow.value.delta > 0) return 'happy' as const
    return 'sad' as const
  }
  return 'neutral' as const
})

// Leaving during a running game (back button, browser back, a link) asks first; in the lobby and at the end it does not.
const leaveAnswer = shallowRef<((leave: boolean) => void) | null>(null)
const askingLeave = computed({
  get: () => leaveAnswer.value !== null,
  set: (open: boolean) => {
    if (!open) answerLeave(false)
  },
})
function answerLeave(leave: boolean) {
  leaveAnswer.value?.(leave)
  leaveAnswer.value = null
}
onBeforeRouteLeave(() => {
  const status = phase.value?.status
  if (!status || status === 'lobby' || status === 'finished' || me.value?.role === 'spectator') return true
  return new Promise<boolean>((resolve) => (leaveAnswer.value = resolve))
})
</script>

<template>
  <div class="phone-room">
    <header class="phone-room__top">
      <I18nT keypath="phone.room" tag="span" class="hand phone-room__code">
        <template #code
          ><span class="room-code">{{ code }}</span></template
        >
      </I18nT>
      <ConnectionBadge :status="status" :rtt="rtt" />
    </header>

    <div v-if="me && !isDrawing && !isVoting && !guessTask && !isRevealing" class="phone-room__me">
      <button
        type="button"
        class="phone-room__avatar"
        :aria-label="t('phone.editAvatar')"
        @click="openEditor"
      >
        <AvatarImage :avatar="me.avatar" :mood="mood" size="clamp(4rem, 14dvh, 8rem)" />
      </button>
      <p v-if="me.photoHidden" class="phone-room__hidden-note">
        {{ t('phone.photoHidden') }}
      </p>
      <p class="phone-room__name hand">{{ me.nickname }}</p>
      <RoleSticker :role="me.role" />
    </div>

    <Transition name="phase" mode="out-in">
      <section v-if="!phase || phase.status === 'lobby'" key="lobby" class="phone-room__panel">
        <h1 class="phone-room__headline">{{ t('phone.lobbyTitle') }}</h1>
        <I18nT keypath="phone.lobbyText" tag="p">
          <template #start
            ><strong>{{ t('phone.start') }}</strong></template
          >
        </I18nT>
        <p class="phone-room__waiting hand">
          {{ t('phone.playersReady', { n: players })
          }}<span class="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>
        </p>
      </section>

      <section
        v-else-if="phase.status === 'finished' && phase.round === 0"
        key="cancelled"
        class="phone-room__panel"
        data-testid="cancelled"
      >
        <h1 class="phone-room__headline">{{ t('phone.cancelledTitle') }}</h1>
        <p>{{ t('phone.cancelledText') }}</p>
        <NuxtLink to="/" class="hand">{{ t('room.backHome') }}</NuxtLink>
      </section>
      <section v-else-if="phase.status === 'finished'" key="finished" class="phone-room__panel">
        <h1 class="phone-room__headline">{{ t('phone.wrapTitle') }}</h1>
        <p v-if="myRow" class="phone-room__final hand" data-testid="my-final">
          <I18nT
            keypath="phone.finished"
            :params="{
              points: telephone ? t('tel.likes', { n: myRow.score }) : t('phone.points', { n: myRow.score }),
            }"
          >
            <template #place
              ><strong>{{ ordinal(myRow.rank) }}</strong></template
            >
          </I18nT>
          {{ myRow.score === 0 ? '' : myRow.rank === 1 ? '👑' : myRow.rank <= 3 ? '🏅' : '' }}
        </p>
        <p>{{ t('phone.thanks') }}</p>
        <NuxtLink
          v-if="galleryPath"
          :to="galleryPath"
          class="phone-room__gallery hand"
          data-testid="gallery-link"
        >
          🖼️ {{ t('final.gallery') }}
        </NuxtLink>
      </section>

      <section v-else-if="isVoting" :key="`vote-${phase.round}`" class="phone-room__voting">
        <div class="phone-room__brief">
          <p class="phone-room__round hand">
            {{ t('phone.roundVote', { round: phase.round, total: phase.totalRounds }) }}
          </p>
          <UiPencilTimer v-if="phase.durationMs" :remaining-ms="remaining" :total-ms="phase.durationMs" />
        </div>
        <DuelCard :duel="duel" :prompt="phase.prompt" @vote="onVote" />
      </section>

      <section
        v-else-if="phase.status === 'results'"
        :key="`results-${phase.round}`"
        class="phone-room__panel"
      >
        <p class="phone-room__round hand">
          {{ t('phone.roundResults', { round: phase.round, total: phase.totalRounds }) }}
        </p>
        <template v-if="myRow">
          <p class="phone-room__delta" :class="{ 'is-zero': myRow.delta === 0 }" data-testid="my-delta">
            {{ myRow.delta > 0 ? `+${myRow.delta}` : t('phone.noPoints') }}
          </p>
          <p class="phone-room__rank hand">
            <I18nT keypath="phone.youAre">
              <template #place
                ><strong>{{ ordinal(myRow.rank) }}</strong></template
              >
            </I18nT>
            <span v-if="rankChange > 0" class="phone-room__up">▲ {{ rankChange }}</span>
            <span v-else-if="rankChange < 0" class="phone-room__down">▼ {{ -rankChange }}</span>
          </p>
          <p class="phone-room__note">
            {{ myRow.delta > 0 ? t('phone.wonSome') : t('phone.nextIsYours') }}
          </p>
        </template>
        <p v-else class="phone-room__note">
          {{ results?.totalVotes ?? 0 }} votes this round. Look at the big screen for the winners!
        </p>
      </section>

      <section v-else-if="isDrawing" :key="`draw-${phase.round}`" class="phone-room__drawing">
        <div class="phone-room__brief">
          <p class="phone-room__round hand">
            {{
              telephone
                ? t('tel.stepDraw', { step: phase.round, total: phase.totalRounds })
                : t('phone.roundDraw', { round: phase.round, total: phase.totalRounds })
            }}
          </p>
          <h1 class="phone-room__prompt">{{ drawPrompt }}</h1>
          <UiPencilTimer v-if="phase.durationMs" :remaining-ms="remaining" :total-ms="phase.durationMs" />
        </div>
        <DrawCanvas ref="canvasRef" :initial="myStrokes" :disabled="timeUp" @op="onDraw" />
      </section>

      <section v-else-if="guessTask" :key="`guess-${phase.round}`" class="phone-room__drawing">
        <div class="phone-room__brief">
          <p class="phone-room__round hand">
            {{ t('tel.stepGuess', { step: phase.round, total: phase.totalRounds }) }}
          </p>
          <UiPencilTimer v-if="phase.durationMs" :remaining-ms="remaining" :total-ms="phase.durationMs" />
        </div>
        <GuessCard :task="guessTask" :disabled="guessUp" @guess="onGuess" />
      </section>

      <section v-else-if="isRevealing && chain" key="reveal" class="phone-room__drawing">
        <ChainStage
          :chain="chain"
          :participants="participants"
          :me-id="participantId"
          variant="phone"
          @like="onLike"
        />
      </section>

      <section v-else-if="telephone" :key="`${phase.status}-${phase.round}`" class="phone-room__panel">
        <p class="phone-room__round hand">
          {{ t('tel.step', { step: phase.round, total: phase.totalRounds }) }}
        </p>
        <h1 class="phone-room__headline">{{ t('tel.waitTitle') }}</h1>
        <UiPencilTimer v-if="phase.durationMs" :remaining-ms="remaining" :total-ms="phase.durationMs" />
        <p class="phone-room__note">{{ t('tel.waitText') }}</p>
      </section>

      <section v-else :key="`${phase.status}-${phase.round}`" class="phone-room__panel">
        <p class="phone-room__round hand">
          {{ t('phone.round', { round: phase.round, total: phase.totalRounds }) }}
        </p>
        <h1 class="phone-room__headline">{{ localizedPrompt(phase.prompt) }}</h1>
        <UiPencilTimer v-if="phase.durationMs" :remaining-ms="remaining" :total-ms="phase.durationMs" />
        <p v-if="phase.status === 'drawing'" class="phone-room__note">
          {{ t('phone.othersDrawing') }}
        </p>
        <p v-else-if="phase.status === 'voting'" class="phone-room__note">
          <I18nT keypath="phone.duelsOn">
            <template #vote
              ><strong>{{ t('roles.vote') }}</strong></template
            >
          </I18nT>
        </p>
      </section>
    </Transition>

    <fieldset v-if="me" class="phone-room__roles">
      <legend class="visually-hidden">{{ t('phone.switchRole') }}</legend>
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

    <p v-if="lastError" class="phone-room__error" role="alert">{{ errorText(lastError) }}</p>

    <UiSheet v-model:open="askingLeave" :title="t('phone.leaveTitle')">
      <p>{{ t('phone.leaveText') }}</p>
      <div class="phone-room__confirm">
        <UiButton @click="answerLeave(false)">{{ t('phone.leaveStay') }}</UiButton>
        <UiButton variant="ghost" data-testid="confirm-leave" @click="answerLeave(true)">{{
          t('phone.leaveGo')
        }}</UiButton>
      </div>
    </UiSheet>
    <UiSheet v-model:open="editing" :title="t('join.yourAvatar')">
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

.phone-room__gallery {
  align-self: center;
  font-size: 1.4rem;
  color: inherit;
}

.phone-room__confirm {
  display: flex;
  flex-wrap: wrap;
  gap: f.space(3);
  margin-top: f.space(4);
}
</style>
