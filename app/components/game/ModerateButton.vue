<script setup lang="ts">
/** Host-only button on a drawing: hide it (moderation) or show it again. Visible on hover/focus, always when hidden. */
defineProps<{ hidden: boolean; label: string; busy?: boolean }>()
defineEmits<{ toggle: [] }>()
const { t } = useI18n()
</script>

<template>
  <button
    type="button"
    class="moderate"
    :class="{ 'is-hidden': hidden }"
    :aria-pressed="hidden"
    :aria-label="label"
    :title="label"
    :disabled="busy"
    data-testid="moderate"
    @click.stop="$emit('toggle')"
  >
    <span aria-hidden="true">{{ hidden ? '👁️' : '🙈' }}</span>
    <span class="moderate__text">{{ hidden ? t('moderation.show') : t('moderation.hide') }}</span>
  </button>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.moderate {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 2;
  display: inline-flex;
  gap: 0.25rem;
  align-items: center;
  min-height: 2rem;
  padding: 0.15rem 0.5rem;
  font: inherit;
  font-size: 0.85rem;
  color: f.c('text');
  cursor: pointer;
  background: f.c('surface');
  border: 1.5px solid f.c('line');
  border-radius: 999px;
  opacity: 0;
  transition: opacity f.duration('fast');

  :where(*:hover, *:focus-within) > & {
    opacity: 1;
  }

  &:focus-visible,
  &.is-hidden {
    opacity: 1;
  }

  &:disabled {
    cursor: progress;
  }

  @media (hover: none) {
    opacity: 1;
  }
}
</style>
