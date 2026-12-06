<script setup lang="ts">
import type { AvatarConfig, AvatarMood } from '#shared/schemas/avatar'

/**
 * DiceBear Open Peeps avatar. The face follows the game's mood, and in idle mode the
 * avatar blinks now and then and gently bobs: small life on a projector screen.
 */
const props = withDefaults(
  defineProps<{
    avatar: AvatarConfig
    mood?: AvatarMood
    size?: string
    idle?: boolean
    label?: string
  }>(),
  { mood: 'neutral', size: '4rem', idle: true, label: undefined },
)

const blinking = ref(false)
let blinkTimer: ReturnType<typeof setTimeout> | undefined

function scheduleBlink() {
  blinkTimer = setTimeout(
    () => {
      blinking.value = true
      setTimeout(() => {
        blinking.value = false
        scheduleBlink()
      }, 160)
    },
    2500 + Math.random() * 5000,
  )
}

onMounted(() => {
  if (props.idle && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) scheduleBlink()
})
onBeforeUnmount(() => clearTimeout(blinkTimer))

const svg = computed(() =>
  renderAvatarSvg(props.avatar, blinking.value && props.mood === 'neutral' ? 'sleepy' : props.mood),
)
const bobDelay = computed(() => `${-(hashString(props.avatar.seed) % 3000)}ms`)
</script>

<template>
  <!-- eslint-disable vue/no-v-html -- SVG generated locally by DiceBear from a validated config -->
  <span
    class="avatar-image"
    :class="{ 'avatar-image--idle': idle }"
    :style="{ '--size': size, '--bob-delay': bobDelay }"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
    v-html="svg"
  />
  <!-- eslint-enable vue/no-v-html -->
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.avatar-image {
  display: inline-block;
  flex: none;
  width: var(--size);
  height: var(--size);
  overflow: hidden;
  border: 2px solid f.c('line');
  border-radius: 46% 54% 50% 50% / 52% 48%; // slightly hand-cut circle

  :deep(svg) {
    display: block;
    width: 100%;
    height: 100%;
  }

  &--idle {
    animation: bob 3s ease-in-out infinite;
    animation-delay: var(--bob-delay);
  }

  @include m.reduced-motion {
    animation: none;
  }
}

@keyframes bob {
  50% {
    transform: translateY(-3px) rotate(1.5deg);
  }
}
</style>
