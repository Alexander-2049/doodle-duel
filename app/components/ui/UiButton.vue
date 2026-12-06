<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
    size?: 'sm' | 'md' | 'lg'
    type?: 'button' | 'submit' | 'reset'
    loading?: boolean
    disabled?: boolean
    block?: boolean
    /** Stable seed so each button keeps its own hand-drawn outline. */
    seed?: number
  }>(),
  { variant: 'primary', size: 'md', type: 'button', loading: false, disabled: false, block: false, seed: 7 },
)

const fills: Record<string, string | undefined> = {
  primary: 'var(--marker-yellow)',
  secondary: undefined,
  ghost: undefined,
  danger: 'var(--marker-red)',
}
</script>

<template>
  <button
    :type="type"
    class="ui-button"
    :class="[
      `ui-button--${variant}`,
      `ui-button--${size}`,
      { 'ui-button--block': block, 'is-loading': loading },
    ]"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
  >
    <UiRough
      v-if="variant !== 'ghost'"
      :seed="props.seed"
      :fill="fills[variant]"
      fill-style="solid"
      :roughness="1.4"
      class="ui-button__outline"
    />
    <span class="ui-button__label"><slot /></span>
    <span v-if="loading" class="ui-button__scribble" aria-hidden="true" />
  </button>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.ui-button {
  position: relative;
  display: inline-flex;
  gap: f.space(2);
  align-items: center;
  justify-content: center;
  min-height: 2.75rem; // ≥ 44px touch target
  padding: f.space(2) f.space(5);
  font-family: var(--font-hand);
  font-size: f.font-size('lg');
  font-weight: 700;
  color: f.c('text');
  cursor: pointer;
  background: transparent;
  border: 0;
  transition:
    transform f.duration('fast') f.ease('bounce'),
    filter f.duration('fast') f.ease('standard');

  &__label {
    position: relative;
    z-index: 1;
  }

  &--sm {
    min-height: 2.25rem;
    padding: f.space(1) f.space(4);
    font-size: f.font-size('md');
  }

  &--lg {
    min-height: 3.5rem;
    padding: f.space(3) f.space(6);
    font-size: f.font-size('xl');
  }

  &--block {
    display: flex;
    width: 100%;
  }

  &--danger {
    color: #fff;
  }

  &--ghost {
    text-decoration: underline wavy f.c('accent') 1.5px;
    text-underline-offset: 6px;
  }

  // A tiny wobble on hover: the button feels "drawn" rather than rendered.
  &:hover:not(:disabled) {
    transform: rotate(-1.2deg) scale(1.03);
  }

  &:active:not(:disabled) {
    transform: rotate(0.6deg) scale(0.97);
  }

  &:disabled {
    cursor: not-allowed;
    filter: grayscale(0.9) opacity(0.55);
  }

  &:focus-visible {
    @include m.focus-ring;
  }

  &__scribble {
    width: 1.1em;
    height: 1.1em;
    border: 3px solid currentcolor;
    border-top-color: transparent;
    border-radius: f.radius('blob');
    animation: spin 0.8s linear infinite;
  }
}

@keyframes spin {
  to {
    transform: rotate(1turn);
  }
}
</style>
