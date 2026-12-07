<script setup lang="ts">
const { theme, toggle } = useTheme()
const { t } = useI18n()
const next = computed(() => t(theme.value === 'paper' ? 'common.themeChalkName' : 'common.themePaperName'))
const now = computed(() => t(theme.value === 'paper' ? 'common.themePaper' : 'common.themeChalk'))
// The accessible name starts with the visible word (WCAG 2.5.3 "label in name"; voice users say what they see).
const label = computed(() => `${now.value} — ${t('common.themeTo', { theme: next.value })}`)
</script>

<template>
  <button
    type="button"
    class="ui-theme-toggle"
    :aria-label="label"
    :title="t('common.themeTo', { theme: next })"
    @click="toggle"
  >
    <Transition name="flip" mode="out-in">
      <span :key="theme" class="ui-theme-toggle__icon" aria-hidden="true">
        {{ theme === 'paper' ? '📝' : '🖍️' }}
      </span>
    </Transition>
    <span class="ui-theme-toggle__text hand">{{ now }}</span>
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

  // Narrow phones: the icon alone (the button keeps its name for screen readers and as a tooltip).
  @media (width < 26rem) {
    padding-inline: f.space(2);

    &__text {
      display: none;
    }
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
