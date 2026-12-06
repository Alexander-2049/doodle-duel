<script setup lang="ts">
/**
 * Rubber-stamp mark for rare events ("100%", "COMEBACK!", "FLAWLESS").
 * Slams down from above with a small shake; re-mount (change :key) to replay.
 */
withDefaults(defineProps<{ color?: string; tilt?: number }>(), { color: 'var(--marker-red)', tilt: -12 })
</script>

<template>
  <span class="ui-stamp" :style="{ '--stamp': color, '--tilt': `${tilt}deg` }" role="status">
    <slot />
  </span>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.ui-stamp {
  display: inline-block;
  padding: 0.15em 0.5em;
  font-family: var(--font-ui);
  font-size: f.font-size('lg');
  font-weight: 900;
  color: var(--stamp);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  border: 0.18em double var(--stamp);
  border-radius: 0.3em;
  opacity: 0.88;
  transform: rotate(var(--tilt));
  mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='60'%3E%3Cfilter id='g'%3E%3CfeTurbulence baseFrequency='.7' numOctaves='2'/%3E%3CfeColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -2.2 1.9'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E");
  animation: stamp f.duration('slow') f.ease('emphasized') both;
}

@keyframes stamp {
  0% {
    opacity: 0;
    transform: rotate(calc(var(--tilt) - 8deg)) scale(2.6);
  }

  60% {
    opacity: 0.95;
    transform: rotate(var(--tilt)) scale(0.92);
  }

  75% {
    transform: rotate(calc(var(--tilt) + 1deg)) scale(1.04);
  }

  100% {
    opacity: 0.88;
    transform: rotate(var(--tilt)) scale(1);
  }
}
</style>
