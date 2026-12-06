<template>
  <footer class="app-footer">
    <span>
      Made with <span class="app-footer__pencil" aria-hidden="true">✏️</span
      ><span class="visually-hidden">a pencil</span> by
      <strong class="app-footer__author">Aleksandrs Ahiļčenoks</strong>
    </span>
    <span class="app-footer__sep" aria-hidden="true">·</span>
    <span>TSI · Web Programming · 2026</span>
  </footer>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.app-footer {
  display: flex;
  flex-wrap: wrap;
  gap: f.space(2);
  align-items: center;
  justify-content: center;
  padding: f.space(4);
  font-size: f.font-size('sm');
  color: f.c('text-muted');

  &__author {
    @include m.highlight;

    color: f.c('text');
  }

  // The pencil scribbles when you hover the credit: a small thing to discover.
  &:hover &__pencil {
    display: inline-block;
    animation: scribble 0.6s f.ease('standard') 2;
  }
}

@keyframes scribble {
  25% {
    transform: translate(-3px, 2px) rotate(-15deg);
  }

  50% {
    transform: translate(3px, -1px) rotate(10deg);
  }

  75% {
    transform: translate(-2px, 1px) rotate(-8deg);
  }
}
</style>
