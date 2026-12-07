<script setup lang="ts">
import type { Duel } from '#shared/schemas/game'

/**
 * One duel on a phone: two anonymous drawings, tap the better one. After the vote a stamp lands on the pick, then
 * the next duel slides in. Authors stay hidden until the round's results (no bias towards friends or favourites).
 */
const props = defineProps<{
  duel: Duel | null
  prompt: string | null
}>()
const emit = defineEmits<{ vote: [pairKey: string, pick: string] }>()

/** How long the stamp stays on the pick before the next duel. */
const STAMP_MS = 900
const shown = shallowRef<Duel | null>(props.duel)
const picked = ref<string | null>(null)
const judged = ref(0)
let swapTimer: ReturnType<typeof setTimeout> | undefined

function pick(drawingId: string) {
  if (!shown.value || picked.value) return
  picked.value = drawingId
  judged.value++
  emit('vote', shown.value.pairKey, drawingId)
  swapTimer = setTimeout(next, STAMP_MS)
}

function next() {
  clearTimeout(swapTimer)
  picked.value = null
  shown.value = props.duel && props.duel.pairKey !== shown.value?.pairKey ? props.duel : null
}

// A new duel replaces the current one at once, unless the stamp on the last pick is still showing.
watch(
  () => props.duel,
  (duel) => {
    if (!picked.value) shown.value = duel
  },
)
onBeforeUnmount(() => clearTimeout(swapTimer))

const sides = computed(() =>
  shown.value
    ? [
        { key: 'A', side: shown.value.left },
        { key: 'B', side: shown.value.right },
      ]
    : [],
)
const { t, prompt: localizedPrompt } = useI18n()
</script>

<template>
  <section class="duel" aria-live="polite">
    <Transition name="duel" mode="out-in">
      <div v-if="shown" :key="shown.pairKey" class="duel__body">
        <I18nT keypath="duel.which" tag="p" class="duel__ask hand">
          <template #prompt
            ><span class="duel__prompt">«{{ localizedPrompt(prompt) }}»</span></template
          >
        </I18nT>
        <div class="duel__pair">
          <button
            v-for="(s, i) in sides"
            :key="s.side.drawingId"
            type="button"
            class="duel__pick"
            :class="{
              'is-picked': picked === s.side.drawingId,
              'is-lost': picked && picked !== s.side.drawingId,
            }"
            :style="{ '--tilt': i === 0 ? '-1.5deg' : '1.5deg' }"
            :disabled="!!picked"
            :aria-label="t('duel.drawing', { side: s.key })"
            @click="pick(s.side.drawingId)"
          >
            <DrawingReplay :strokes="s.side.strokes" />
            <UiStamp
              v-if="picked === s.side.drawingId"
              class="duel__stamp"
              color="var(--marker-green)"
              :tilt="-14"
              >{{ t('duel.myPick') }}</UiStamp
            >
          </button>
          <span class="duel__vs hand" aria-hidden="true">vs</span>
        </div>
      </div>
      <div v-else key="done" class="duel__done">
        <p class="duel__done-title">{{ judged > 0 ? t('duel.allJudged') : t('duel.nothing') }}</p>
        <p class="duel__done-note">
          {{ judged > 0 ? t('duel.youVoted', { n: judged }) : t('duel.ownEverywhere') }}
        </p>
      </div>
    </Transition>
  </section>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.duel {
  &__body {
    display: grid;
    gap: f.space(3);
  }

  &__ask {
    margin: 0;
    font-size: f.font-size('lg');
    text-align: center;
  }

  &__prompt {
    @include m.highlight;
  }

  &__pair {
    position: relative;
    display: grid;

    // Side by side when there is room, stacked on narrow phones; each drawing fits the viewport height.
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
    gap: f.space(4);
    justify-items: center;
  }

  &__pick {
    position: relative;
    width: min(100%, calc((100dvh - 22rem) / 2), 22rem);
    min-width: 9rem;
    padding: f.space(2);
    color: f.c('text');
    cursor: pointer;
    background: f.c('surface');
    border: 2px solid f.c('line');
    border-radius: f.radius('sm');
    box-shadow: 0 10px 20px -12px f.c('shadow');
    transform: rotate(var(--tilt));
    transition:
      transform f.duration('base') f.ease('bounce'),
      opacity f.duration('base') f.ease('standard'),
      filter f.duration('base');

    @include m.focus-ring;

    &:hover:not(:disabled),
    &:active:not(:disabled) {
      transform: rotate(0) scale(1.03);
    }

    &:disabled {
      cursor: default;
    }

    &.is-picked {
      transform: rotate(0) scale(1.04);
    }

    &.is-lost {
      opacity: 0.55;
      filter: grayscale(0.6);
      transform: rotate(calc(var(--tilt) * 3)) scale(0.94);
    }
  }

  &__stamp {
    position: absolute;
    top: 40%;
    left: 50%;
    translate: -50% -50%;
  }

  &__vs {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: f.z('raised');
    font-size: f.font-size('xl');
    color: f.c('accent');
    pointer-events: none;
    translate: -50% -50%;
    rotate: -8deg;
  }

  &__done {
    padding: f.space(5) 0;
    text-align: center;
  }

  &__done-title {
    margin: 0 0 f.space(2);
    font-family: var(--font-hand);
    font-size: f.font-size('2xl');
  }

  &__done-note {
    margin: 0;
    color: f.c('text-muted');
  }
}

.duel-enter-active,
.duel-leave-active {
  transition:
    opacity f.duration('base') f.ease('standard'),
    transform f.duration('base') f.ease('emphasized');
}

.duel-enter-from {
  opacity: 0;
  transform: translateX(3rem) rotate(4deg);
}

.duel-leave-to {
  opacity: 0;
  transform: translateX(-3rem) rotate(-4deg);
}
</style>
