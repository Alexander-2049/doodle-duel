<script setup lang="ts">
import type { RoundResults } from '#shared/schemas/game'
import type { PublicParticipant } from '#shared/schemas/room'

/** The end of the game: a podium for the top three, paper-scrap confetti and the final standings. */
const props = defineProps<{
  results: RoundResults | null
  participants: PublicParticipant[]
  /** Gallery of this game (the QR for the phones is in the side panel of the host screen). */
  galleryUrl?: string | null
  /** Telephone: the score is likes received. */
  likes?: boolean
}>()
const galleryPath = computed(() => (props.galleryUrl ? new URL(props.galleryUrl).pathname : null))

const byId = computed(() => new Map(props.participants.map((p) => [p.id, p])))
const rows = computed(() => props.results?.leaderboard.filter((r) => r.score > 0) ?? [])
/** Podium order on screen: 2nd, 1st, 3rd. */
const podium = computed(() =>
  [rows.value[1], rows.value[0], rows.value[2]]
    .map((row, slot) => (row ? { row, slot, place: [2, 1, 3][slot]! } : null))
    .filter((x) => x !== null),
)

const reduced = useReducedMotion()
onMounted(async () => {
  if (reduced.value || rows.value.length === 0) return
  const confetti = (await import('canvas-confetti')).default
  const colors = ['#e5484d', '#f2883a', '#f5c843', '#3fa66a', '#3b6fd8', '#8a5cd6', '#e86fae']
  const burst = (x: number, delay: number) =>
    setTimeout(
      () =>
        void confetti({
          particleCount: 90,
          spread: 75,
          startVelocity: 48,
          origin: { x, y: 0.75 },
          colors,
          shapes: ['square'], // paper scraps
          scalar: 1.3,
          gravity: 0.9,
          ticks: 260,
          disableForReducedMotion: true,
        }),
      delay,
    )
  burst(0.5, 900)
  burst(0.25, 1300)
  burst(0.75, 1600)
})
const { t } = useI18n()
</script>

<template>
  <div class="final" data-testid="final">
    <h1 class="final__title">{{ t('final.title') }}</h1>
    <ol v-if="podium.length" class="final__podium" :aria-label="t('final.podium')">
      <li
        v-for="p in podium"
        :key="p.row.participantId"
        class="final__step"
        :class="`is-${p.place}`"
        :style="{ '--slot': p.slot }"
        :aria-label="
          t(likes ? 'tel.row' : 'board.row', {
            place: p.place,
            name: byId.get(p.row.participantId)?.nickname ?? '?',
            n: p.row.score,
          })
        "
      >
        <span v-if="p.place === 1" class="final__crown" aria-hidden="true">👑</span>
        <AvatarImage
          v-if="byId.get(p.row.participantId)"
          :avatar="byId.get(p.row.participantId)!.avatar"
          :mood="p.place === 1 ? 'ecstatic' : 'happy'"
          size="clamp(4rem, 20cqmin, 10rem)"
        />
        <span class="final__name hand">{{ byId.get(p.row.participantId)?.nickname }}</span>
        <span class="final__block">
          <span class="final__place">{{ p.place }}</span>
          <span class="final__score">{{ likes ? `❤️ ${p.row.score}` : p.row.score }}</span>
        </span>
      </li>
    </ol>
    <p v-else class="final__empty hand">{{ t('final.empty') }}</p>
    <div class="final__actions">
      <NuxtLink v-if="galleryPath" :to="galleryPath" class="final__gallery hand" data-testid="gallery-link">
        🖼️ {{ t('final.gallery') }}
      </NuxtLink>
      <NuxtLink to="/" class="final__new hand">{{ t('final.newGame') }}</NuxtLink>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.final {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: f.space(4);
  justify-items: center;
  height: 100%;
  container-type: size;

  &__title {
    margin: 0;
    font-size: f.font-size('3xl');
    animation: drop f.duration('slow') f.ease('bounce') both;
  }

  &__podium {
    display: flex;
    gap: f.space(4);
    align-items: flex-end;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  &__step {
    position: relative;
    display: grid;
    gap: f.space(1);
    justify-items: center;
    width: clamp(7rem, 22cqw, 16rem);
    animation: rise f.duration('epic') f.ease('emphasized') both;
    animation-delay: calc(var(--slot) * 250ms);

    &.is-1 {
      animation-delay: 700ms;
    }
  }

  &__crown {
    position: absolute;
    top: -0.9em;
    z-index: f.z('raised');
    font-size: clamp(2rem, 7cqmin, 4rem);
    animation: drop f.duration('slow') f.ease('bounce') both 1500ms;
  }

  &__name {
    font-size: f.font-size('xl');
  }

  &__block {
    display: grid;
    place-content: center;
    width: 100%;
    font-family: var(--font-hand);
    text-align: center;
    background: var(--marker-blue);
    border: 3px solid f.c('line');
    border-radius: f.radius('sm') f.radius('sm') 0 0;
    color: #fff;

    .is-1 & {
      height: clamp(6rem, 30cqh, 16rem);
      background: var(--marker-yellow);
      color: #22252b;
    }

    .is-2 & {
      height: clamp(4.5rem, 22cqh, 12rem);
    }

    .is-3 & {
      height: clamp(3.5rem, 16cqh, 9rem);
      background: var(--marker-orange);
    }
  }

  &__place {
    font-size: clamp(2rem, 8cqmin, 4.5rem);
    line-height: 1;
  }

  &__score {
    font-size: f.font-size('lg');
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(4);
    align-items: center;
    justify-content: center;
  }

  &__gallery {
    font-size: f.font-size('xl');
    color: f.c('text');
  }

  &__new {
    display: inline-block;
    padding: f.space(2) f.space(5);
    font-size: f.font-size('xl');
    color: #22252b;
    text-decoration: none;
    background: var(--marker-yellow);
    border: 2px solid f.c('line');
    border-radius: f.radius('blob');
    transition: transform f.duration('fast') f.ease('bounce');

    &:hover {
      transform: rotate(-2deg) scale(1.05);
    }

    @include m.focus-ring;
  }

  &__empty {
    place-self: center;
    font-size: f.font-size('2xl');
  }
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(60%);
  }
}

@keyframes drop {
  from {
    opacity: 0;
    transform: translateY(-2rem) scale(1.4);
  }
}
</style>
