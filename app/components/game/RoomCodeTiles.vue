<script setup lang="ts">
/** The room code as hand-written letter tiles that drop in one by one. */
defineProps<{ code: string }>()
</script>

<template>
  <span class="code-tiles" :aria-label="`Room code ${code.split('').join(' ')}`" role="text">
    <span
      v-for="(ch, i) in code.split('')"
      :key="i"
      class="code-tiles__tile room-code"
      :style="{ '--i': i, '--tilt': `${seededBetween(code + i, -6, 6)}deg` }"
      aria-hidden="true"
      >{{ ch }}</span
    >
  </span>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.code-tiles {
  display: inline-flex;
  gap: 0.15em;

  &__tile {
    display: inline-grid;
    place-items: center;
    width: 1.15em;
    height: 1.3em;
    font-weight: 700;
    line-height: 1;
    letter-spacing: 0;
    color: f.c('text');
    background: f.c('surface');
    border: 2px solid f.c('line');
    border-radius: 0.15em 0.25em 0.2em 0.3em;
    box-shadow: 0 3px 0 f.c('shadow');
    transform: rotate(var(--tilt));
    animation: drop f.duration('slow') f.ease('bounce') both;
    animation-delay: calc(var(--i) * 90ms);
  }
}

@keyframes drop {
  from {
    opacity: 0;
    transform: translateY(-1.2em) rotate(calc(var(--tilt) * -3));
  }
}
</style>
