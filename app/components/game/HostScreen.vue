<script setup lang="ts">
import type { ThemePackSummary } from '#shared/schemas/theme-pack'
/** The projector screen: lobby with live participants, QR, start button; later the game itself. */
const { t, prompt: localizedPrompt, packLabel, errorText } = useI18n()
/** `initialStatus` (from the REST room, also on the server) picks the first frame before the WebSocket snapshot. */
const props = defineProps<{ code: string; initialStatus?: string }>()

const socket = useRoomSocket(props.code, 'host')
const { status, participants, phase, votes, results, hud, lastError, send, rtt, settings, chain, submitted } =
  socket
/** Game mode (ADR-0011), chosen in the lobby. */
const mode = computed(() => settings.value?.mode ?? 'duel')
const telephone = computed(() => mode.value === 'telephone')
function setMode(m: 'duel' | 'telephone') {
  if (m !== mode.value) send({ t: 'mode', mode: m })
}
// Theme packs (spec J5): built-in for everyone, own packs when the host is signed in. Fetched with the page,
// so the picker is complete in the first frame.
const { data: packs } = await useFetch<ThemePackSummary[]>('/api/theme-packs', { default: () => [] })
const packId = computed(() => settings.value?.packId ?? 'classic')
const packName = (p: ThemePackSummary) => (p.builtIn ? packLabel(p.id, p.name) : p.name)
function setPack(id: string) {
  if (id !== packId.value) send({ t: 'pack', packId: id })
}

/** Telephone guess step: the players and whether their guess is in. */
const guessers = computed(() =>
  [...participants.value]
    .filter((p) => p.role === 'player')
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({ p, done: submitted.value.includes(p.id) })),
)

// Tech HUD, toggled with H (remembered on this screen). A cookie, not localStorage: the server renders the same
// first frame, so the HUD never pops in or out after hydration.
const hudCookie = useCookie<'on' | 'off'>('dd-hud', {
  default: () => 'on',
  maxAge: 60 * 60 * 24 * 365,
  sameSite: 'lax',
})
const showHud = computed({
  get: () => hudCookie.value !== 'off',
  set: (v: boolean) => (hudCookie.value = v ? 'on' : 'off'),
})
/** Results that arrived live are animated; results from a snapshot (reload) are shown at once. */
const resultsLive = ref(false)
socket.onMessage((msg) => {
  if (msg.t === 'results') resultsLive.value = true
  if (msg.t === 'snapshot') resultsLive.value = false
})
const { byPlayer } = useLiveDrawings(socket)

// Moderation: the host hides a drawing; every host screen learns it from `phase.hidden`.
const gameId = computed(() => socket.snapshot.value?.gameId)
const moderation = useModeration(gameId)
const hiddenNow = computed(() => new Set(phase.value?.hidden ?? []))
const busyNow = computed(
  () =>
    new Set(
      [...moderation.busy.value]
        .filter((k) => k.startsWith(`${phase.value?.round}:`))
        .map((k) => k.slice(k.indexOf(':') + 1)),
    ),
)
function moderate(participantId: string, hide: boolean) {
  if (phase.value) void moderation.setHidden(phase.value.round, participantId, hide)
}
const galleryUrl = computed(() => (gameId.value ? `${origin.value}/g/${gameId.value}` : null))
/** A drawing hidden during the results is taken off the podium too. */
const shownResults = computed(() =>
  results.value
    ? { ...results.value, top: results.value.top.filter((w) => !hiddenNow.value.has(w.participantId)) }
    : null,
)
/** Everyone who is a player now, or already drew something this round (then switched role). */
const drawers = computed(() =>
  [...participants.value]
    .filter((p) => p.role === 'player' || (byPlayer.get(p.id)?.strokes.length ?? 0) > 0)
    .sort((a, b) => a.joinedAt - b.joinedAt),
)
/** The wall in a shuffled order, new every round but stable within it: tile positions do not tell who drew what. */
const wallPlayers = computed(() => {
  const round = phase.value?.round ?? 0
  return [...drawers.value].sort((a, b) => hashString(`${round}:${a.id}`) - hashString(`${round}:${b.id}`))
})
const now = useServerNow()
// Phones cannot open "localhost": the server tells which address to show (domain, or the LAN IP).
const { data: joinOriginData } = useFetch<{ origin: string }>('/api/join-origin', { server: false })
const requestOrigin = useRequestURL().origin
const origin = computed(() => joinOriginData.value?.origin ?? requestOrigin)
const joinUrl = computed(() => `${origin.value}/r/${props.code}`)
const prettyUrl = computed(() => joinUrl.value.replace(/^https?:\/\//, ''))

const byJoin = computed(() => [...participants.value].sort((a, b) => a.joinedAt - b.joinedAt))
const online = computed(() => participants.value.filter((p) => p.connected))
const counts = computed(() => ({
  player: online.value.filter((p) => p.role === 'player').length,
  voter: online.value.filter((p) => p.role === 'voter').length,
  spectator: online.value.filter((p) => p.role === 'spectator').length,
}))
const canStart = computed(() => counts.value.player >= 2)
const inLobby = computed(() =>
  phase.value ? phase.value.status === 'lobby' : (props.initialStatus ?? 'lobby') === 'lobby',
)
const remaining = computed(() => {
  if (phase.value?.paused) return phase.value.pausedRemainingMs ?? 0
  return phase.value?.endsAt ? Math.max(0, phase.value.endsAt - now.value) : 0
})
const running = computed(
  () => !!phase.value && ['drawing', 'voting', 'results', 'guessing', 'reveal'].includes(phase.value.status),
)

// Milestones: a paper plane flies by when the 10th, 25th, 50th participant joins.
const plane = ref<string | null>(null)
watch(
  () => participants.value.length,
  (n, old) => {
    for (const milestone of [10, 25, 50]) {
      if (old !== undefined && old < milestone && n >= milestone) {
        plane.value = t('host.milestone', { n: milestone })
        setTimeout(() => (plane.value = null), 3300)
      }
    }
  },
)

function togglePhoto(participantId: string, hide: boolean) {
  send({ t: 'moderate', participantId, hidePhoto: hide })
}

function start() {
  send({ t: 'host', action: 'start' })
}
// Cancelling (lobby) or ending (running) is final for everyone: always confirmed in a sheet first.
const confirmEnd = ref(false)
function end() {
  confirmEnd.value = true
}
function confirmEndNow() {
  confirmEnd.value = false
  send({ t: 'host', action: 'end' })
}
function togglePause() {
  send({ t: 'host', action: phase.value?.paused ? 'resume' : 'pause' })
}
function skip() {
  send({ t: 'host', action: 'skip' })
}

// Keyboard shortcuts for the presenter: H toggles the HUD, P pauses/resumes, N skips to the next phase,
// E cancels (lobby) or ends (running) the game after a confirmation.
// Matched by physical key (e.code), so they also work with a Latvian or Russian keyboard layout;
// every shortcut has a button too, so a mouse (or a presentation clicker) is enough.
function onKey(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
  if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return
  if (e.code === 'KeyH') showHud.value = !showHud.value
  if (e.code === 'KeyE' && (inLobby.value || running.value)) end()
  if (!running.value) return
  if (e.code === 'KeyP') togglePause()
  if (e.code === 'KeyN') skip()
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <HostLayout>
    <template #header>
      <div class="hs-header">
        <AppLogo size="md" />
        <p class="hs-header__join">
          <span class="hand">{{ t('host.joinAt') }}</span>
          <strong>{{ prettyUrl.replace(`/r/${code}`, '') }}/r/</strong>
          <RoomCodeTiles :code="code" class="hs-header__code" />
        </p>
        <div class="hs-header__tools">
          <UiLangSwitch />
          <ConnectionBadge :status="status" :rtt="rtt" />
        </div>
      </div>
    </template>

    <template #stage>
      <Transition name="stage" mode="out-in">
        <div v-if="inLobby" key="lobby" class="hs-stage">
          <div v-if="participants.length === 0" class="hs-stage__empty">
            <JoinQr :url="joinUrl" class="hs-stage__qr" />
            <I18nT keypath="host.scanOr" tag="p" class="hand hs-stage__hint">
              <template #url
                ><strong class="room-code hs-stage__url">{{ prettyUrl }}</strong></template
              >
            </I18nT>
          </div>
          <TransitionGroup v-else tag="ul" name="pop" class="hs-stage__grid" data-testid="lobby">
            <LobbyCard
              v-for="p in byJoin"
              :key="p.id"
              :participant="p"
              moderate
              @toggle-photo="togglePhoto"
            />
          </TransitionGroup>
        </div>

        <div v-else-if="phase?.status === 'drawing'" :key="`draw-${phase.round}`" class="hs-draw">
          <div class="hs-draw__brief">
            <p class="hand hs-draw__label">
              {{
                telephone
                  ? t('tel.stepDraw', { step: phase.round, total: phase.totalRounds })
                  : t('host.roundDraw', { round: phase.round, total: phase.totalRounds })
              }}
            </p>
            <h1 class="hs-draw__prompt">
              {{ telephone ? t('tel.secretPrompts') : localizedPrompt(phase.prompt) }}
            </h1>
            <UiPencilTimer
              v-if="phase.durationMs"
              :remaining-ms="remaining"
              :total-ms="phase.durationMs"
              class="hs-draw__timer"
            />
            <!-- Who plays, apart from the anonymous wall and without any per-person state that could match a tile. -->
            <div class="hs-who" data-testid="drawing-now">
              <span class="hs-who__label hand">{{ t('host.drawingNow') }}</span>
              <ul class="hs-who__list">
                <li v-for="p in drawers" :key="p.id" :title="p.nickname">
                  <AvatarImage :avatar="p.avatar" size="2rem" :idle="false" />
                  <span class="visually-hidden">{{ p.nickname }}</span>
                </li>
              </ul>
            </div>
          </div>
          <LiveWall
            :players="wallPlayers"
            :drawings="byPlayer"
            :hidden="hiddenNow"
            :busy="busyNow"
            moderate
            class="hs-draw__wall"
            @moderate="moderate"
          />
        </div>

        <div v-else-if="phase?.status === 'voting'" :key="`vote-${phase.round}`" class="hs-draw">
          <div class="hs-draw__brief">
            <p class="hand hs-draw__label">
              {{ t('host.roundVote', { round: phase.round, total: phase.totalRounds }) }}
            </p>
            <h1 class="hs-draw__prompt">{{ localizedPrompt(phase.prompt) }}</h1>
            <UiPencilTimer
              v-if="phase.durationMs"
              :remaining-ms="remaining"
              :total-ms="phase.durationMs"
              class="hs-draw__timer"
            />
          </div>
          <VotingStage
            :players="wallPlayers"
            :drawings="byPlayer"
            :votes="votes"
            :hidden="hiddenNow"
            :busy="busyNow"
            moderate
            @moderate="moderate"
          />
        </div>

        <div v-else-if="phase?.status === 'guessing'" :key="`guess-${phase.round}`" class="hs-draw">
          <div class="hs-draw__brief">
            <p class="hand hs-draw__label">
              {{ t('tel.stepGuess', { step: phase.round, total: phase.totalRounds }) }}
            </p>
            <h1 class="hs-draw__prompt">{{ t('tel.guessTitle') }}</h1>
            <UiPencilTimer
              v-if="phase.durationMs"
              :remaining-ms="remaining"
              :total-ms="phase.durationMs"
              class="hs-draw__timer"
            />
          </div>
          <ul class="hs-guessers" data-testid="guess-progress">
            <li v-for="g in guessers" :key="g.p.id" :class="{ 'is-done': g.done }">
              <AvatarImage
                :avatar="g.p.avatar"
                :mood="g.done ? 'happy' : 'focused'"
                size="clamp(3rem, 10cqmin, 6rem)"
              />
              <span class="hand">{{ g.p.nickname }}</span>
              <span
                class="hs-guessers__mark"
                :aria-label="g.done ? t('tel.guessIn') : t('tel.guessPending')"
                >{{ g.done ? '✓' : '…' }}</span
              >
            </li>
          </ul>
        </div>

        <div v-else-if="phase?.status === 'reveal' && chain" key="reveal" class="hs-full">
          <ChainStage :chain="chain" :participants="participants" variant="wall" />
        </div>

        <div
          v-else-if="phase?.status === 'results' && shownResults"
          :key="`results-${phase.round}`"
          class="hs-full"
        >
          <ResultsStage
            :results="shownResults"
            :participants="participants"
            :prompt="phase.prompt"
            :instant="!resultsLive"
          />
        </div>

        <!-- Cancelled in the lobby: no rounds, no podium. -->
        <div v-else-if="phase?.status === 'finished' && phase.round === 0" key="cancelled" class="hs-round">
          <UiCard taped class="hs-cancelled" data-testid="cancelled">
            <h2>{{ t('host.cancelled') }}</h2>
            <NuxtLink to="/" class="hand">{{ t('host.newGame') }} →</NuxtLink>
          </UiCard>
        </div>
        <div v-else-if="phase?.status === 'finished'" key="finished" class="hs-full">
          <FinalStage
            :results="results"
            :participants="participants"
            :gallery-url="gameId ? `${origin}/g/${gameId}` : null"
            :likes="telephone"
          />
        </div>

        <div v-else key="wait" class="hs-round">
          <p class="hand hs-round__label">{{ t('host.oneMoment') }}</p>
        </div>
      </Transition>
      <Transition name="paused">
        <div v-if="phase?.paused" class="hs-paused">
          <UiStamp :tilt="-8" color="var(--marker-blue)">{{ t('host.paused') }}</UiStamp>
        </div>
      </Transition>
    </template>

    <template #side>
      <div class="hs-side">
        <JoinQr v-if="participants.length > 0 && inLobby" :url="joinUrl" class="hs-side__qr" />
        <JoinQr
          v-else-if="phase?.status === 'finished' && phase.round > 0 && galleryUrl"
          :url="galleryUrl"
          :caption="t('final.galleryQr')"
          class="hs-side__qr"
        />
        <ul class="hs-side__counts" :aria-label="t('host.online')">
          <li>
            <strong>{{ counts.player }}</strong> ✏️ {{ t('host.players') }}
          </li>
          <li>
            <strong>{{ counts.voter }}</strong> 🗳️ {{ t('host.voters') }}
          </li>
          <li>
            <strong>{{ counts.spectator }}</strong> 👀 {{ t('host.watching') }}
          </li>
        </ul>
        <div v-if="inLobby" class="hs-side__actions">
          <!-- Compact: two options in one row and one line about the chosen one, so Start stays in view at 4:3. -->
          <fieldset class="hs-mode">
            <legend class="hand">{{ t('tel.mode') }}</legend>
            <div class="hs-mode__options">
              <button
                v-for="m in ['duel', 'telephone'] as const"
                :key="m"
                type="button"
                class="hs-mode__option"
                :aria-pressed="mode === m"
                :data-testid="`mode-${m}`"
                @click="setMode(m)"
              >
                {{ t(`tel.modes.${m}.name`) }}
              </button>
            </div>
            <p class="hs-mode__text">{{ t(`tel.modes.${mode}.text`) }}</p>
            <label class="hs-mode__pack">
              <span class="hand">🎨 {{ t('packs.pick') }}</span>
              <select
                :value="packId"
                data-testid="pack"
                @change="setPack(($event.target as HTMLSelectElement).value)"
              >
                <option v-for="p in packs" :key="p.id" :value="p.id">
                  {{ packName(p) }} ({{ p.count }})
                </option>
              </select>
            </label>
          </fieldset>
          <UiButton size="lg" :seed="51" :disabled="!canStart" @click="start">{{ t('host.start') }}</UiButton>
          <p class="hs-side__hint">
            {{ canStart ? t('host.ready') : t('host.waiting') }}
          </p>
          <UiButton size="sm" variant="ghost" aria-keyshortcuts="E" @click="end">{{
            t('host.cancel')
          }}</UiButton>
        </div>
        <div v-else-if="running" class="hs-side__controls" :aria-label="t('host.controls')">
          <UiButton size="sm" variant="secondary" :seed="12" aria-keyshortcuts="P" @click="togglePause">
            {{ phase?.paused ? t('host.resume') : t('host.pause') }}
          </UiButton>
          <UiButton size="sm" variant="secondary" :seed="13" aria-keyshortcuts="N" @click="skip">{{
            t('host.next')
          }}</UiButton>
          <UiButton size="sm" variant="secondary" :seed="14" aria-keyshortcuts="E" @click="end">{{
            t('host.end')
          }}</UiButton>
        </div>
        <p v-if="lastError" class="hs-side__error" role="alert">{{ errorText(lastError) }}</p>
        <button
          type="button"
          class="hs-side__hud-toggle"
          :aria-pressed="showHud"
          aria-keyshortcuts="H"
          :title="showHud ? t('host.hudHide') : t('host.hudShow')"
          @click="showHud = !showHud"
        >
          📊 HUD
        </button>
        <Transition name="paused"><TechHud v-if="showHud" :hud="hud" class="hs-side__hud" /></Transition>
      </div>
    </template>
  </HostLayout>
  <PaperPlane v-if="plane" :message="plane" />
  <UiSheet v-model:open="confirmEnd" :title="inLobby ? t('host.cancelTitle') : t('host.endTitle')">
    <p>{{ inLobby ? t('host.cancelText') : t('host.endText') }}</p>
    <div class="hs-confirm">
      <UiButton variant="danger" data-testid="confirm-end" @click="confirmEndNow">
        {{ inLobby ? t('host.cancelConfirm') : t('host.endConfirm') }}
      </UiButton>
      <UiButton variant="ghost" @click="confirmEnd = false">{{ t('host.keepPlaying') }}</UiButton>
    </div>
  </UiSheet>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.hs-header {
  display: flex;
  flex-wrap: wrap;
  gap: f.space(4);
  align-items: center;
  justify-content: space-between;

  &__tools {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    align-items: flex-end;
  }

  &__join {
    display: flex;
    gap: f.space(2);
    align-items: center;
    margin: 0;
    font-size: f.font-size('lg');
  }

  &__code {
    font-size: f.font-size('2xl');
  }
}

.hs-stage {
  height: 100%;
  overflow: hidden;

  &__empty {
    display: grid;
    gap: f.space(4);
    place-items: center;
    height: 100%;
  }

  &__qr {
    width: min(48cqmin, 22rem);
  }

  &__hint {
    margin: 0;
    font-size: f.font-size('xl');
    text-align: center;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(20cqw, 11rem), 1fr));
    gap: f.fluid(8px, 20px);
    align-content: start;
    padding: f.space(3) 0 0;
    margin: 0;
    list-style: none;
  }
}

.hs-draw {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);

  // The wall's size must come from the stage, never from its tiles (useFitGrid would feed back into itself).
  grid-template-columns: minmax(0, 1fr);
  gap: f.space(4);
  height: 100%;

  &__brief {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(2) f.space(5);
    align-items: center;
    justify-content: center;
  }

  &__label {
    margin: 0;
    font-size: f.font-size('lg');
    color: f.c('text-muted');
  }

  &__prompt {
    margin: 0;
    font-size: f.font-size('2xl');

    @include m.highlight;
  }

  &__timer {
    width: min(36cqw, 26rem);
  }
}

.hs-full {
  height: 100%;
  min-height: 0;
}

.hs-paused {
  position: absolute;
  inset: 0;
  z-index: f.z('overlay');
  display: grid;
  place-items: center;
  font-size: f.font-size('3xl');
  pointer-events: none;
  background: color-mix(in srgb, f.c('bg') 55%, transparent);
}

.paused-enter-active,
.paused-leave-active {
  transition: opacity f.duration('base');
}

.paused-enter-from,
.paused-leave-to {
  opacity: 0;
}

.hs-round {
  display: grid;
  gap: f.space(4);
  place-content: center;
  justify-items: center;
  height: 100%;
  text-align: center;

  &__label {
    margin: 0;
    font-size: f.font-size('xl');
    color: f.c('text-muted');
  }

  &__prompt {
    margin: 0;
    font-size: f.font-size('3xl');

    @include m.highlight;
  }

  &__timer {
    width: min(60cqw, 40rem);
  }

  &__note {
    color: f.c('text-muted');
  }
}

.hs-side {
  display: flex;
  flex-wrap: wrap;
  gap: f.space(4);
  align-content: start;
  align-items: flex-start;
  height: 100%;
  padding: f.space(3);
  overflow: hidden;

  &__qr {
    width: min(42cqmin, 12rem);
  }

  &__counts {
    display: grid;
    gap: f.space(1);
    padding: 0;
    margin: 0;
    font-size: f.font-size('lg');
    list-style: none;

    strong {
      display: inline-block;
      min-width: 2ch;
      font-variant-numeric: tabular-nums;
    }
  }

  &__hud-toggle {
    padding: f.space(1) f.space(2);
    font: inherit;
    font-size: f.font-size('sm');
    color: f.c('text-muted');
    cursor: pointer;
    background: transparent;
    border: 1px dashed f.c('line');
    border-radius: f.radius('sm');

    &[aria-pressed='true'] {
      color: f.c('text');
      border-style: solid;
    }

    @include m.focus-ring;
  }

  &__hud {
    flex: 1 1 22rem;
    max-width: 40rem;
  }

  &__controls {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(2);
  }

  &__actions {
    display: grid;
    gap: f.space(2);
  }

  &__hint {
    margin: 0;
    font-size: f.font-size('sm');
    color: f.c('text-muted');
  }

  &__error {
    color: f.c('accent');
  }
}

// New participants pop in, others glide to their new place (FLIP via move class).
.pop-enter-active {
  animation: pop-in f.duration('slow') f.ease('bounce');
}

.pop-leave-active {
  position: absolute;
  transition: opacity f.duration('base');
}

.pop-leave-to {
  opacity: 0;
}

.pop-move {
  transition: transform f.duration('slow') f.ease('emphasized');
}

@keyframes pop-in {
  from {
    opacity: 0;
    transform: scale(0.3) rotate(-20deg) translateY(2rem);
  }
}

.stage-enter-active,
.stage-leave-active {
  transition:
    opacity f.duration('slow') f.ease('standard'),
    transform f.duration('slow') f.ease('emphasized');
}

.stage-enter-from {
  opacity: 0;
  transform: scale(0.94) rotate(-1deg);
}

.stage-leave-to {
  opacity: 0;
  transform: scale(1.04) rotate(1deg);
}

// The join address inside the handwritten hint: in the code font, so "Q7JKA" cannot be misread.
.hs-stage__url {
  font-size: 0.8em;
  letter-spacing: 0.04em;
}

.hs-confirm {
  display: flex;
  flex-wrap: wrap;
  gap: f.space(3);
  margin-top: f.space(4);
}

.hs-cancelled {
  display: grid;
  gap: f.space(3);
  place-items: center;
  font-size: f.font-size('xl');

  h2 {
    margin: 0;
  }
}

.hs-who {
  display: flex;
  flex-wrap: wrap;
  gap: f.space(2);
  align-items: center;

  &__label {
    font-size: f.font-size('md');
    color: f.c('text-muted');
  }

  &__list {
    display: flex;
    flex-wrap: wrap;
    padding: 0;
    margin: 0;
    list-style: none;

    li + li {
      margin-left: -0.5rem; // a little stack of faces
    }
  }
}

.hs-guessers {
  display: flex;
  flex-wrap: wrap;
  gap: f.space(5);
  place-content: center;
  padding: 0;
  margin: 0;
  list-style: none;

  > li {
    display: grid;
    gap: f.space(1);
    justify-items: center;
    opacity: 0.6;
    transition: opacity f.duration('base');

    &.is-done {
      opacity: 1;
    }
  }

  &__mark {
    font-size: f.font-size('xl');
    font-weight: 700;
    color: var(--marker-green);
  }
}

.hs-mode {
  display: grid;
  gap: f.space(1);
  padding: 0;
  margin: 0;
  border: 0;

  > legend {
    padding: 0;
    margin-bottom: f.space(1);
  }

  &__pack {
    display: flex;
    gap: f.space(2);
    align-items: center;
    font-size: f.font-size('sm');

    select {
      flex: 1;
      min-width: 0;
      padding: 2px f.space(1);
      font: inherit;
      color: f.c('text');
      background: f.c('surface');
      border: 2px solid f.c('line');
      border-radius: f.radius('sm');

      @include m.focus-ring;
    }
  }

  &__options {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: f.space(1);
  }

  &__text {
    margin: 0;
    font-size: f.font-size('xs');
    line-height: 1.3;
  }

  &__option {
    padding: f.space(1) f.space(2);
    font: inherit;
    font-size: f.font-size('sm');
    font-weight: 700;
    color: f.c('text');
    cursor: pointer;
    background: f.c('surface');
    border: 2px dashed f.c('line');
    border-radius: f.radius('md');

    &[aria-pressed='true'] {
      color: #22252b;
      background: var(--marker-yellow);
      border-style: solid;
    }

    @include m.focus-ring;
  }
}
</style>
