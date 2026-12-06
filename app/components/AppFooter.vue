<script setup lang="ts">
defineProps<{ compact?: boolean }>()
const { t } = useI18n()
</script>

<template>
  <footer class="app-footer" :class="{ 'is-compact': compact }">
    <I18nT keypath="common.madeWith">
      <template #pencil
        ><span class="app-footer__pencil" aria-hidden="true">✏️</span
        ><span class="visually-hidden">{{ t('common.pencil') }}</span></template
      >
      <template #author><strong class="app-footer__author">Aleksandrs Ahiļčenoks</strong></template>
    </I18nT>
    <template v-if="!compact">
      <span class="app-footer__sep" aria-hidden="true">·</span>
      <span>TSI · Web Programming · 2026</span>
    </template>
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

  &.is-compact {
    flex: none;
    padding: f.space(1) f.space(3) max(f.space(1), env(safe-area-inset-bottom));
    font-size: f.font-size('xs');
    line-height: 1.3;
  }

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
