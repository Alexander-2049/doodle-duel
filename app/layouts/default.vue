<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <div class="layout">
    <header class="layout__header">
      <NuxtLink to="/" class="layout__home" :aria-label="t('common.home')"><AppLogo size="sm" /></NuxtLink>
      <div class="layout__tools">
        <UiLangSwitch />
        <UiThemeToggle />
      </div>
    </header>
    <main class="layout__main">
      <slot />
    </main>
    <AppFooter />
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.layout {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: f.space(3) f.fluid(16px, 48px);
  }

  &__tools {
    display: flex;
    gap: f.space(1);
    align-items: center;
  }

  &__home {
    text-decoration: none;
  }

  &__main {
    flex: 1;
    width: 100%;
    max-width: 72rem;
    padding: f.space(4) f.fluid(16px, 48px);
    margin-inline: auto;
  }
}
</style>
