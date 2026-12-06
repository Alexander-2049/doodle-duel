<script setup lang="ts">
const { theme, toggle } = useTheme()
const next = computed(() => (theme.value === 'paper' ? 'chalkboard' : 'paper'))
</script>

<template>
  <button
    type="button"
    class="ui-theme-toggle"
    :aria-label="`Switch to ${next} theme`"
    :title="`Switch to ${next} theme`"
    @click="toggle"
  >
    <Transition name="flip" mode="out-in">
      <span :key="theme" class="ui-theme-toggle__icon" aria-hidden="true">
        {{ theme === 'paper' ? '📝' : '🖍️' }}
      </span>
    </Transition>
    <span class="ui-theme-toggle__text hand">{{ theme === 'paper' ? 'paper' : 'chalk' }}</span>
  </button>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.ui-theme-toggle {
  display: inline-flex;
  gap: f.space(1);
  align-items: center;
  min-height: 2.75rem;
  padding: 0 f.space(3);
  font-size: f.font-size('lg');
  color: f.c('text');
  cursor: pointer;
  background: transparent;
  border: 0;

  &__icon {
    display: inline-block;
  }
}

.flip-enter-active,
.flip-leave-active {
  transition: transform f.duration('fast') f.ease('standard');
}

.flip-enter-from,
.flip-leave-to {
  transform: rotateY(90deg);
}
</style>
