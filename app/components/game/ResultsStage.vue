<script setup lang="ts">
import type { RareEvent, RoundResults } from '#shared/schemas/game'
import type { PublicParticipant } from '#shared/schemas/room'

/**
 * Projector after a round: the best drawings are replayed stroke by stroke on a podium, the leaderboard
 * reorders, then the rare events of the round are celebrated one after another.
 */
const props = defineProps<{
  results: RoundResults
  participants: PublicParticipant[]
  prompt: string | null
  /** Render the final state at once (reload in the middle of the results). */
  instant?: boolean
}>()

const byId = computed(() => new Map(props.participants.map((p) => [p.id, p])))
const { t, prompt: localizedPrompt } = useI18n()
const name = (id: string) => byId.value.get(id)?.nickname ?? t('board.someone')
const ev = <T extends RareEvent['type']>(type: T) =>
  props.results.events.filter((e): e is Extract<RareEvent, { type: T }> => e.type === type)

const dethroned = computed(() => ev('leader_dethroned')[0] ?? null)
const comebacks = computed(() => ev('comeback').map((e) => e.participantId))
const tie = computed(() => ev('tie_for_first')[0]?.ids ?? [])
const flawless = computed(() => new Set(ev('flawless').map((e) => e.participantId)))
const unanimous = computed(() => new Set(ev('unanimous').map((e) => e.participantId)))
const justInTime = computed(() => new Set(ev('just_in_time').map((e) => e.participantId)))
const noContest = computed(() => ev('no_contest').length > 0)

const places = ['🥇', '🥈', '🥉']
const settled = ref(!!props.instant)

/** One caption per event, shown one after another once the leaderboard has settled. */
const captions = computed(() =>
  props.results.events.flatMap((e): { icon: string; text: string }[] => {
    switch (e.type) {
      case 'leader_dethroned':
        return [{ icon: '👑', text: t('results.dethroned', { to: name(e.to), from: name(e.from) }) }]
      case 'tie_for_first':
        return [{ icon: '🤝', text: t('results.tie', { names: e.ids.map(name).join(t('results.and')) }) }]
      case 'comeback':
        return [
          {
            icon: '🚀',
            text: t('results.comeback', { name: name(e.participantId), from: e.from, to: e.to }),
          },
        ]
      case 'flawless':
        return [{ icon: '⭐', text: t('results.flawlessEvent', { name: name(e.participantId) }) }]
      case 'unanimous':
        return [{ icon: '💯', text: t('results.unanimous', { name: name(e.participantId) }) }]
      case 'just_in_time':
        return [{ icon: '⏱️', text: t('results.justInTimeEvent', { name: name(e.participantId) }) }]
      default:
        return []
    }
  }),
)
</script>

<template>
  <div class="results" data-testid="results">
    <div class="results__grid">
      <section class="results__podium" :aria-label="t('results.best')">
        <h2 class="results__title">
          <span class="hand">{{ t('results.round', { round: results.round }) }}</span><span
            class="results__prompt"
            >«{{ localizedPrompt(prompt) }}»</span
          >
        </h2>
        <p v-if="noContest" class="results__empty hand">
          {{ t('results.noContest') }}
        </p>
        <p v-else-if="results.top.length === 0" class="results__empty hand">{{ t('results.noVotes') }}</p>
        <ol v-else class="results__top" :style="{ '--n': results.top.length }">
          <li
            v-for="(w, i) in results.top"
            :key="w.participantId"
            class="results__entry"
            :style="{ '--i': i, '--tilt': `${[-2, 1.5, -1][i]}deg` }"
          >
            <div class="results__paper">
              <DrawingReplay
                :strokes="w.strokes"
                :replay="!instant"
                :duration-ms="2200 + i * 300"
                :label="t('results.drawingOf', { name: name(w.participantId) })"
              />
              <span
                v-if="settled && flawless.has(w.participantId)"
                class="results__star"
                :aria-label="t('results.flawless')"
                >⭐</span
              >
              <UiStamp v-if="settled && unanimous.has(w.participantId)" class="results__stamp" :tilt="-16"
                >100%</UiStamp
              >
              <span v-if="settled && justInTime.has(w.participantId)" class="results__scribble hand">{{
                t('results.justInTime')
              }}</span>
            </div>
            <p class="results__caption">
              <span class="results__place" aria-hidden="true">{{ places[i] }}</span>
              <AvatarImage
                v-if="byId.get(w.participantId)"
                :avatar="byId.get(w.participantId)!.avatar"
                mood="happy"
                size="clamp(1.8rem, 4cqmin, 2.6rem)"
                :idle="false"
              />
              <span class="hand">{{ name(w.participantId) }}</span>
              <span class="results__wins">{{ t('results.wins', { n: w.wins }) }}</span>
            </p>
          </li>
        </ol>
        <p class="results__votes">
          {{ t('results.votesCast', { n: results.totalVotes }) }}
        </p>
      </section>

      <section class="results__board" :aria-label="t('results.leaderboard')">
        <Leaderboard
          :key="results.round"
          :rows="results.leaderboard"
          :participants="participants"
          :dethroned="dethroned"
          :comebacks="comebacks"
          :tie="tie"
          :instant="instant"
          @settled="settled = true"
        />
      </section>

      <ul class="results__ticker" aria-live="polite">
        <li v-for="(c, i) in settled ? captions : []" :key="i" class="results__event" :style="{ '--i': i }">
          <span aria-hidden="true">{{ c.icon }}</span> {{ c.text }}
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.results {
  height: 100%;
  container-type: size;

  &__grid {
    display: grid;

    // Landscape: podium on the left; leaderboard and the event captions share the right column.
    grid-template: 'podium board' minmax(0, 1fr) 'podium ticker' auto / minmax(0, 1.4fr) minmax(0, 1fr);
    gap: f.space(4) f.space(6);
    height: 100%;

    // Portrait projector: podium on top of the leaderboard.
    @container (aspect-ratio < 0.8) {
      grid-template: 'podium' minmax(0, 1.2fr) 'board' minmax(0, 1fr) 'ticker' auto / minmax(0, 1fr);
    }
  }

  &__podium {
    grid-area: podium;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: f.space(3);
    min-height: 0;
  }

  &__title {
    margin: 0;
    font-size: f.font-size('xl');
    text-align: center;
  }

  &__prompt {
    @include m.highlight;
  }

  &__empty {
    place-self: center;
    font-size: f.font-size('xl');
    text-align: center;
  }

  &__top {
    display: flex;
    gap: f.space(4);
    align-items: flex-start;
    justify-content: center;
    min-height: 0;
    padding: 0;
    margin: 0;
    list-style: none;
    container-type: size; // drawings are sized from the space the podium really has
  }

  &__entry {
    flex: 0 1 auto;

    // paper (square) + caption below it must fit the podium height
    width: min(78cqh - 3.5rem, 100cqw / var(--n) * 0.8);
    animation: entry-in f.duration('slow') f.ease('bounce') both;
    animation-delay: calc(var(--i) * 180ms);

    &:first-child {
      width: min(100cqh - 4.5rem, 100cqw / var(--n) * 1.1);
    }
  }

  &__paper {
    position: relative;
    padding: 4%;
    background: #fffdf8;
    border-radius: f.radius('sm');
    box-shadow: 0 10px 20px -12px f.c('shadow');
    transform: rotate(var(--tilt));
    container-type: inline-size; // stickers and stamps scale with the paper
  }

  &__star {
    position: absolute;
    top: -0.4em;
    right: -0.3em;
    font-size: clamp(1.8rem, 16cqi, 6rem);
    filter: drop-shadow(0 4px 4px rgb(0 0 0 / 25%));
    animation: slap f.duration('slow') f.ease('bounce') both;
  }

  &__stamp {
    position: absolute;
    bottom: 12%;
    left: 50%;
    font-size: clamp(1rem, 10cqi, 4rem);
    translate: -50% 0;
    animation: slap f.duration('slow') f.ease('bounce') both 200ms;
  }

  &__scribble {
    position: absolute;
    bottom: -0.6em;
    left: -0.6em;
    font-size: clamp(1rem, 9cqi, 3rem);
    color: var(--marker-red);
    rotate: -8deg;
    animation: entry-in f.duration('slow') f.ease('bounce') both 400ms;
  }

  &__caption {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(1) f.space(2);
    align-items: center;
    justify-content: center;
    margin: f.space(3) 0 0;
    font-size: f.font-size('lg');
  }

  &__wins {
    font-size: f.font-size('sm');
    color: f.c('text-muted');
  }

  &__votes {
    margin: 0;
    color: f.c('text-muted');
    text-align: center;
  }

  &__board {
    grid-area: board;
    min-height: 0;
    overflow: hidden;
  }

  &__ticker {
    grid-area: ticker;
    display: flex;
    flex-direction: column;
    gap: f.space(2);
    align-items: flex-start;
    min-height: 0;
    overflow: hidden;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  &__event {
    padding: f.space(1) f.space(3);
    font-size: f.font-size('lg');
    background: var(--marker-yellow);
    border-radius: f.radius('blob');
    color: #22252b;
    animation: ticker-in f.duration('slow') f.ease('bounce') both;
    animation-delay: calc(var(--i) * 900ms);
  }
}

@keyframes entry-in {
  from {
    opacity: 0;
    transform: translateY(2rem) rotate(6deg) scale(0.8);
  }
}

@keyframes slap {
  0% {
    opacity: 0;
    transform: scale(3) rotate(-30deg);
  }

  70% {
    opacity: 1;
    transform: scale(0.9) rotate(4deg);
  }
}

@keyframes ticker-in {
  from {
    opacity: 0;
    transform: translateY(1.5rem) rotate(-3deg);
  }
}
</style>
