<script setup lang="ts">
/** Small rotated label, like a sticker slapped on the page. */
withDefaults(defineProps<{ color?: string; tilt?: number; pop?: boolean }>(), {
  color: 'var(--marker-yellow)',
  tilt: -4,
  pop: false,
})
</script>

<template>
  <span
    class="ui-sticker hand"
    :class="{ 'ui-sticker--pop': pop }"
    :style="{ '--bg': color, '--tilt': `${tilt}deg` }"
  >
    <slot />
  </span>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.ui-sticker {
  display: inline-block;
  padding: 0.1em 0.6em 0.15em;
  font-size: f.font-size('md');
  font-weight: 700;
  line-height: 1.2;
  color: #22252b;
  white-space: nowrap;
  background: var(--bg);
  border-radius: 0.4em 0.9em 0.5em 0.8em;
  box-shadow:
    0 1px 0 rgb(0 0 0 / 15%),
    inset 0 -2px 0 rgb(0 0 0 / 8%);
  transform: rotate(var(--tilt));

  &--pop {
    animation: pop f.duration('slow') f.ease('bounce') both;
  }
}

@keyframes pop {
  from {
    opacity: 0;
    transform: rotate(calc(var(--tilt) - 20deg)) scale(0.2);
  }

  to {
    opacity: 1;
    transform: rotate(var(--tilt)) scale(1);
  }
}
</style>
