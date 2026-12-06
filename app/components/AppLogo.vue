<script setup lang="ts">
withDefaults(defineProps<{ size?: 'sm' | 'md' | 'lg' }>(), { size: 'md' })
</script>

<template>
  <span class="app-logo hand" :class="`app-logo--${size}`">
    <span class="app-logo__doodle">Doodle</span>
    <span class="app-logo__vs" aria-hidden="true">⚔</span>
    <span class="app-logo__duel">Duel</span>
    <UiRough shape="underline" :seed="42" :roughness="2.2" stroke="var(--c-accent)" :stroke-width="3" />
  </span>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.app-logo {
  position: relative;
  display: inline-flex;
  gap: 0.15em;
  align-items: baseline;
  padding-bottom: 0.25em;
  font-weight: 700;
  line-height: 1;
  color: f.c('text');
  white-space: nowrap;

  &--sm {
    font-size: f.font-size('lg');
  }

  &--md {
    font-size: f.font-size('xl');
  }

  &--lg {
    font-size: f.font-size('3xl');
  }

  &__vs {
    display: inline-block;
    font-size: 0.6em;
    color: f.c('accent');
    transition: transform f.duration('slow') f.ease('bounce');
  }

  &:hover &__vs {
    transform: rotate(360deg) scale(1.3);
  }

  &__duel {
    color: f.c('accent-2');
  }

  :deep(.ui-rough) {
    top: auto;
    height: 0.5em;
  }
}
</style>
