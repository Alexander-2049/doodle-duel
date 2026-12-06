<script setup lang="ts">
withDefaults(
  defineProps<{
    /** Masking tape strip on top. */
    taped?: boolean
    /** Rotation in degrees, e.g. from seededBetween(id, -2, 2). */
    tilt?: number
    /** Paper corner curls up on hover. */
    curl?: boolean
    as?: string
    padding?: 'none' | 'sm' | 'md' | 'lg'
  }>(),
  { taped: false, tilt: 0, curl: true, as: 'div', padding: 'md' },
)
</script>

<template>
  <component
    :is="as"
    class="ui-card"
    :class="[`ui-card--pad-${padding}`, { 'ui-card--taped': taped, 'ui-card--curl': curl }]"
    :style="{ '--tilt': `${tilt}deg` }"
  >
    <slot />
  </component>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.ui-card {
  position: relative;
  color: f.c('text');
  background: f.c('surface');
  border-radius: f.radius('sm');
  transform: rotate(var(--tilt));
  transition:
    transform f.duration('base') f.ease('emphasized'),
    box-shadow f.duration('base') f.ease('standard');

  @include m.lift-shadow;

  &--pad-none {
    padding: 0;
  }

  &--pad-sm {
    padding: f.space(3);
  }

  &--pad-md {
    padding: f.space(5);
  }

  &--pad-lg {
    padding: f.space(6);
  }

  &--taped {
    @include m.tape;
  }

  // Curled bottom-right corner: a folded triangle that grows on hover.
  &--curl::after {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 0;
    height: 0;
    content: '';
    background: linear-gradient(135deg, f.c('surface-2') 45%, f.c('shadow') 50%, transparent 56%);
    border-top-left-radius: 4px;
    box-shadow: -2px -2px 4px -2px f.c('shadow');
    transition:
      width f.duration('base') f.ease('bounce'),
      height f.duration('base') f.ease('bounce');
  }

  &--curl:hover {
    transform: rotate(calc(var(--tilt) * 0.4)) translateY(-2px);
  }

  &--curl:hover::after {
    width: 1.4rem;
    height: 1.4rem;
  }
}
</style>
