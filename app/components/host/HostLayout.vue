<script setup lang="ts">
/**
 * Full-screen layout for the host screen (projector/TV). Regions are arranged by aspect ratio:
 *  - 4:3 … 16:10  → header / stage / bottom strip
 *  - wider        → header / stage | side column
 *  - portrait     → header / stage / side stacked
 * Slots: header, stage (the wall), side (leaderboard + HUD).
 */
</script>

<template>
  <div class="host-layout">
    <header class="host-layout__header"><slot name="header" /></header>
    <section class="host-layout__stage" aria-label="Stage"><slot name="stage" /></section>
    <aside class="host-layout__side" aria-label="Scores and stats"><slot name="side" /></aside>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.host-layout {
  display: grid;
  grid-template-areas:
    'header'
    'stage'
    'side';
  grid-template-rows: auto minmax(0, 1fr) minmax(0, 30%);
  grid-template-columns: minmax(0, 1fr);
  gap: f.fluid(8px, 24px);
  height: 100dvh;
  padding: f.fluid(8px, 32px);
  overflow: hidden;

  // Wide screens: side column on the right.
  @include m.aspect-at-least('wide') {
    grid-template-areas:
      'header header'
      'stage side';
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr) clamp(260px, 26vw, 520px);
  }

  // Portrait: the side part gets more room under the stage.
  @include m.aspect-at-most('portrait') {
    grid-template-rows: auto minmax(0, 1fr) minmax(0, 42%);
  }

  &__header {
    grid-area: header;
    min-height: 0;
  }

  &__stage {
    position: relative;
    grid-area: stage;
    min-height: 0;
    container: stage / size;
  }

  &__side {
    grid-area: side;
    min-height: 0;
    container: side / size;
  }
}
</style>
