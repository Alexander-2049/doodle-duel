<!-- Bare full-screen layout for the host screen; the author credit stays as a tiny corner note. -->
<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <div class="stage-layout">
    <slot />
    <p class="stage-layout__credit">{{ t('common.by', { author: 'Aleksandrs Ahiļčenoks' }) }}</p>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.stage-layout {
  position: relative;

  // Exactly one screen: the host screen never scrolls (phases size themselves to the space).
  height: 100vh;
  height: 100dvh;
  overflow: hidden;

  &__credit {
    position: fixed;
    right: f.space(3);
    bottom: f.space(1);
    margin: 0;
    font-size: f.font-size('xs');
    color: f.c('text-muted');
    pointer-events: none;
    opacity: 0.7;
  }
}
</style>
