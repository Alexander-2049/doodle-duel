<script setup lang="ts">
import type { PublicParticipant } from '#shared/schemas/room'
import type { LiveDrawing } from '~/composables/useLiveDrawings'

/**
 * Projector during voting: the round's drawings, anonymous (no names, shuffled order) because every phone
 * gets its own random pairs; a big ballot counter fills up as phones vote.
 */
const props = defineProps<{
  players: PublicParticipant[]
  drawings: Map<string, LiveDrawing>
  votes: { votes: number; voters: number } | null
  hidden?: ReadonlySet<string>
  moderate?: boolean
  busy?: ReadonlySet<string>
}>()
const emit = defineEmits<{ moderate: [participantId: string, hide: boolean] }>()

/** Only drawings with ink take part; the order is shuffled by id so it does not reveal who is who. */
const entries = computed(() =>
  props.players
    .filter((p) => (props.drawings.get(p.id)?.strokes.length ?? 0) > 0)
    .map((p) => ({ p, k: hash(p.id) }))
    .sort((a, b) => a.k - b.k)
    .map(({ p }) => p),
)
function hash(s: string) {
  let h = 0
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0
  return h
}

const GAP = 24
const area = ref<HTMLElement | null>(null)
const grid = useFitGrid(
  area,
  computed(() => entries.value.length),
  { gap: GAP, captionPx: 0 },
)

const count = computed(() => props.votes?.votes ?? 0)
const bump = ref(0)
watch(count, () => bump.value++)
const { t } = useI18n()
</script>

<template>
  <div class="voting" data-testid="voting">
    <div class="voting__ballot" aria-live="polite">
      <span :key="bump" class="voting__count">{{ count }}</span>
      <span class="voting__label hand">{{ t('voting.soFar', { n: count }) }}</span>
      <span v-if="votes" class="voting__voters">{{ t('voting.judges', { n: votes.voters }) }}</span>
    </div>
    <div ref="area" class="voting__area">
      <ul
        class="voting__wall"
        :aria-label="t('voting.drawings')"
        :style="{ '--cols': grid.cols, '--tile': `${Math.max(grid.tile - 12, 40)}px`, '--gap': `${GAP}px` }"
      >
        <li
          v-for="(p, i) in entries"
          :key="p.id"
          class="voting__paper"
          :class="{ 'is-hidden': hidden?.has(p.id) }"
          :style="{ '--i': i, '--tilt': `${((i % 3) - 1) * 2}deg` }"
        >
          <DrawingThumb :drawing="drawings.get(p.id)" />
          <span v-if="hidden?.has(p.id)" class="hidden-note hand">🙈 {{ t('moderation.hidden') }}</span>
          <ModerateButton
            v-if="moderate"
            :hidden="!!hidden?.has(p.id)"
            :busy="busy?.has(p.id)"
            :label="t(hidden?.has(p.id) ? 'moderation.showThis' : 'moderation.hideThis')"
            @toggle="emit('moderate', p.id, !hidden?.has(p.id))"
          />
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.voting {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
  gap: f.space(4);
  height: 100%;

  &__ballot {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(2) f.space(3);
    align-items: baseline;
    justify-content: center;
  }

  &__count {
    display: inline-block;
    font-family: var(--font-hand);
    font-size: f.font-size('3xl');
    font-variant-numeric: tabular-nums;
    line-height: 1;
    animation: bump f.duration('base') f.ease('bounce');
  }

  &__label {
    font-size: f.font-size('xl');
  }

  &__voters {
    color: f.c('text-muted');
  }

  &__area {
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  &__wall {
    display: grid;
    grid-template-columns: repeat(var(--cols), var(--tile));
    gap: var(--gap);
    place-content: center;
    height: 100%;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  &__paper {
    position: relative;
    box-sizing: border-box;
    width: var(--tile);
    padding: 3%;
    background: #fffdf8;
    border-radius: f.radius('sm');
    box-shadow: 0 10px 20px -12px f.c('shadow');
    animation:
      shuffle f.duration('epic') f.ease('emphasized') both,
      breathe 4s ease-in-out calc(var(--i) * 300ms + 1.2s) infinite;
    animation-delay: calc(var(--i) * 90ms), calc(var(--i) * 300ms + 1.2s);
  }
}

@keyframes bump {
  from {
    transform: scale(1.5);
  }
}

@keyframes shuffle {
  0% {
    opacity: 0;
    transform: translate(calc((var(--i) - 2) * -30%), 40%) rotate(calc(var(--i) * 25deg)) scale(0.6);
  }

  100% {
    transform: rotate(var(--tilt));
  }
}

@keyframes breathe {
  0%,
  100% {
    transform: rotate(var(--tilt));
  }

  50% {
    transform: rotate(calc(var(--tilt) * -1)) scale(1.02);
  }
}

.is-hidden :deep(canvas) {
  filter: blur(10px) grayscale(1);
  opacity: 0.4;
}

.hidden-note {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 0.5rem;
  font-size: 1.2rem;
  color: #5d6068;
  text-align: center;
  pointer-events: none;
}
</style>
