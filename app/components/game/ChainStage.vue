<script setup lang="ts">
import type { Stroke } from '#shared/schemas/drawing'
import type { ChainEntryView, ChainView } from '#shared/schemas/game'
import type { PublicParticipant } from '#shared/schemas/room'

/**
 * Telephone reveal: one chain, from its secret prompt to the last entry shown so far. The game is over, so authors
 * are named. `wall` (projector): every card of the chain, the newest one drawn stroke by stroke. `phone`: only the
 * newest card, big, with a ❤️ button (not for your own entries, once each).
 */
const props = defineProps<{
  chain: ChainView
  participants: PublicParticipant[]
  variant: 'wall' | 'phone'
  meId?: string
}>()
const emit = defineEmits<{ like: [chain: number, step: number] }>()
const { t, prompt: localizedPrompt } = useI18n()

/**
 * Every like re-sends the chain; strokes of an entry never change, so the first copy is kept: a new array would
 * restart the stroke-by-stroke replay of the newest card.
 */
const strokeCache = new Map<string, Stroke[]>()
const strokesOf = (e: ChainEntryView) => {
  const key = `${props.chain.chain}:${e.step}`
  if (!strokeCache.has(key)) strokeCache.set(key, e.strokes)
  return strokeCache.get(key)!
}
const byId = computed(() => new Map(props.participants.map((p) => [p.id, p])))
const owner = computed(() => byId.value.get(props.chain.ownerId))
const newest = computed<ChainEntryView | null>(() => props.chain.entries.at(-1) ?? null)
/** Cards on the wall: the prompt and every entry so far. */
const cards = computed(() => props.chain.entries.length + 1)
/** Columns so that the full chain (prompt + steps) fits the stage without scrolling. */
/** Up to 6 cards in one row (prompt + steps), more in two: the whole chain fits the stage without scrolling. */
const total = computed(() => props.chain.steps + 1)
const columns = computed(() => (total.value <= 6 ? total.value : Math.ceil(total.value / 2)))
const rows = computed(() => Math.ceil(total.value / columns.value))
const canLike = computed(
  () =>
    !!newest.value &&
    newest.value.authorId !== props.meId &&
    !newest.value.youLiked &&
    props.variant === 'phone',
)
</script>

<template>
  <section class="chain" :class="`chain--${variant}`" data-testid="chain">
    <p class="chain__title hand">
      {{ t('tel.chainOf', { n: chain.chain + 1, total: chain.chains }) }}
      <span v-if="owner"> · {{ t('tel.startedBy', { name: owner.nickname }) }}</span>
    </p>

    <ol
      v-if="variant === 'wall'"
      class="chain__cards"
      :style="{ '--cols': columns, '--rows': rows }"
      :aria-label="t('tel.chainOf', { n: chain.chain + 1, total: chain.chains })"
    >
      <li class="chain__card chain__card--prompt" :class="{ 'is-new': cards === 1 }">
        <span class="chain__kind hand">{{ t('tel.secretPrompt') }}</span>
        <p class="chain__text">{{ localizedPrompt(chain.prompt) }}</p>
      </li>
      <li
        v-for="e in chain.entries"
        :key="e.step"
        class="chain__card"
        :class="{ 'is-new': e.step === chain.shown }"
        :data-testid="`entry-${e.step}`"
      >
        <div v-if="e.kind === 'draw'" class="chain__drawing">
          <DrawingReplay
            v-if="!e.blank"
            :strokes="strokesOf(e)"
            :replay="e.step === chain.shown"
            :duration-ms="3500"
            :label="t('tel.drawingBy', { name: byId.get(e.authorId)?.nickname ?? '?' })"
          />
          <p v-else class="chain__blank hand">{{ t('tel.nothingDrawn') }}</p>
        </div>
        <p v-else class="chain__text chain__text--guess">
          {{ e.text ?? t('tel.noGuess') }}
        </p>
        <span class="chain__by">
          <AvatarImage
            v-if="byId.get(e.authorId)"
            :avatar="byId.get(e.authorId)!.avatar"
            size="1.6rem"
            :idle="false"
          />
          {{ byId.get(e.authorId)?.nickname }}
          <span v-if="e.likes > 0" class="chain__likes" :aria-label="t('tel.likes', { n: e.likes })"
            >❤️ {{ e.likes }}</span
          >
        </span>
      </li>
    </ol>

    <div v-else class="chain__single">
      <template v-if="newest">
        <div v-if="newest.kind === 'draw'" class="chain__drawing">
          <DrawingReplay
            v-if="!newest.blank"
            :key="`${chain.chain}:${newest.step}`"
            :strokes="strokesOf(newest)"
            replay
            :duration-ms="3500"
            :label="t('tel.drawingBy', { name: byId.get(newest.authorId)?.nickname ?? '?' })"
          />
          <p v-else class="chain__blank hand">{{ t('tel.nothingDrawn') }}</p>
        </div>
        <p v-else class="chain__text chain__text--guess">{{ newest.text ?? t('tel.noGuess') }}</p>
        <p class="chain__by">
          <AvatarImage
            v-if="byId.get(newest.authorId)"
            :avatar="byId.get(newest.authorId)!.avatar"
            size="1.6rem"
            :idle="false"
          />
          {{ byId.get(newest.authorId)?.nickname }}
        </p>
      </template>
      <template v-else>
        <span class="chain__kind hand">{{ t('tel.secretPrompt') }}</span>
        <p class="chain__text">{{ localizedPrompt(chain.prompt) }}</p>
      </template>
      <!-- The like row is always there (no jump): a button, "liked", "yours" or nothing to like yet. -->
      <div class="chain__like-row">
        <UiButton v-if="canLike" data-testid="like" @click="emit('like', chain.chain, newest!.step)">
          ❤️ {{ t('tel.like') }}
        </UiButton>
        <p v-else-if="newest?.youLiked" class="hand">❤️ {{ t('tel.liked') }}</p>
        <p v-else-if="newest && newest.authorId === meId" class="hand">{{ t('tel.yours') }}</p>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.chain {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: f.space(3);
  height: 100%;
  min-height: 0;

  &__title {
    margin: 0;
    font-size: f.font-size('lg');
    text-align: center;
  }

  &__cards {
    display: grid;
    grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
    grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
    gap: f.fluid(8px, 18px);
    min-height: 0;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  &__card {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: f.space(1);
    place-items: center;
    min-height: 0;
    padding: f.space(2);
    background: f.c('surface');
    border: 2px solid f.c('line');
    border-radius: f.radius('lg');
    box-shadow: 0 4px 12px f.c('shadow');

    &.is-new {
      border-color: var(--marker-yellow);
      animation: card-in f.duration('slow') f.ease('bounce');
    }

    > .chain__kind {
      grid-row: 1;
    }

    > .chain__drawing,
    > .chain__text {
      grid-row: 2;
    }

    > .chain__by {
      grid-row: 3;
    }
  }

  &__card--prompt {
    background: var(--marker-yellow);
    color: #22252b;
  }

  &__kind {
    font-size: f.font-size('sm');
  }

  &__drawing {
    display: grid;
    place-items: center;
    width: auto;
    height: 100%;
    max-width: 100%;
    aspect-ratio: 1;
    min-height: 0;
    overflow: hidden;
    background: #fffdf8;
    border-radius: f.radius('md');

    > :deep(canvas) {
      width: 100%;
      height: 100%;
    }
  }

  &__text {
    margin: 0;
    font-family: var(--font-hand);
    font-size: f.fluid(18px, 34px);
    line-height: 1.2;
    text-align: center;
    overflow-wrap: anywhere;

    &--guess::before {
      content: '“';
    }

    &--guess::after {
      content: '”';
    }
  }

  &__blank {
    margin: 0;
    color: #6b6f78;
    text-align: center;
  }

  &__by {
    display: flex;
    gap: f.space(1);
    align-items: center;
    margin: 0;
    font-size: f.font-size('sm');
  }

  &__likes {
    margin-inline-start: f.space(1);
    font-weight: 700;
  }

  &__single {
    display: grid;
    grid-auto-rows: auto;
    gap: f.space(2);
    place-items: center;
    align-content: start;

    > .chain__drawing {
      width: min(100%, 48dvh);
      height: auto;
      border: 2px solid f.c('line');
    }
  }

  &__like-row {
    display: grid;
    place-items: center;
    min-height: 3.25rem;

    > p {
      margin: 0;
    }
  }
}

@keyframes card-in {
  from {
    opacity: 0;
    transform: scale(0.85) rotate(-3deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .chain__card.is-new {
    animation: none;
  }
}
</style>
