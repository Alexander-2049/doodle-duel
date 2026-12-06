<script setup lang="ts">
/** A paper plane that flies across the screen with a message: used for lobby milestones. */
defineProps<{ message: string }>()
</script>

<template>
  <div class="paper-plane" role="status">
    <span class="paper-plane__plane" aria-hidden="true">🛩️</span>
    <span class="paper-plane__banner hand">{{ message }}</span>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.paper-plane {
  position: fixed;
  top: 22%;
  left: 0;
  z-index: f.z('celebration');
  display: flex;
  gap: f.space(2);
  align-items: center;
  pointer-events: none;
  animation: fly 3.2s cubic-bezier(0.45, 0, 0.55, 1) forwards;

  &__plane {
    font-size: 3rem;
    transform: scaleX(-1) rotate(-10deg);
  }

  &__banner {
    padding: 0.1em 0.8em;
    font-size: f.font-size('xl');
    background: f.c('surface');
    border: 2px solid f.c('line');
    border-radius: 0.2em 1em 1em 0.2em;
    transform: rotate(-2deg);
  }

  @include m.reduced-motion {
    left: 50%;
    animation: fade 3s forwards;
    transform: translateX(-50%);
  }
}

@keyframes fly {
  0% {
    transform: translate(-40vw, 6vh) rotate(4deg);
  }

  50% {
    transform: translate(45vw, -4vh) rotate(-3deg);
  }

  100% {
    transform: translate(130vw, 2vh) rotate(5deg);
  }
}

@keyframes fade {
  0%,
  100% {
    opacity: 0;
  }

  15%,
  85% {
    opacity: 1;
  }
}
</style>
