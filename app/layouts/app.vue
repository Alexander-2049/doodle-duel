<script setup lang="ts">
/**
 * Phone-first shell: exactly one visible screen high (100dvh follows the Android/iOS address bar as it shows and
 * hides), so the page itself never scrolls. Pages fill `main` with flex and size their content to the space left;
 * `main` scrolls only as a last resort (very small screens, open keyboard).
 */
const { t } = useI18n()
// The account entry only on the home page: in a room the header stays free of anything that leads away from the game.
const route = useRoute()
</script>

<template>
  <div class="app-shell">
    <header class="app-shell__header">
      <div class="app-shell__start">
        <UiBackButton v-if="route.path !== '/'" />
        <NuxtLink to="/" class="app-shell__home" :aria-label="t('common.home')"
          ><AppLogo size="sm"
        /></NuxtLink>
      </div>
      <div class="app-shell__tools">
        <NuxtLink
          v-if="route.path === '/'"
          to="/account"
          class="app-shell__account"
          :aria-label="t('account.title')"
          data-testid="header-account"
          ><span aria-hidden="true">👤</span></NuxtLink
        >
        <!-- Flags last: the theme label changes width with the language, the flags stay where they were clicked. -->
        <UiThemeToggle />
        <UiLangSwitch />
      </div>
    </header>
    <main class="app-shell__main">
      <slot />
    </main>
    <AppFooter compact />
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.app-shell {
  display: flex;
  flex-direction: column;
  height: 100vh; // fallback for browsers without dynamic viewport units
  height: 100dvh;

  &__header {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    padding: f.space(2) f.fluid(16px, 48px) 0;
  }

  &__tools {
    display: flex;
    gap: f.space(1);
    align-items: center;
  }

  &__home {
    text-decoration: none;
  }

  &__start {
    display: flex;
    align-items: center;
  }

  &__main {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    width: 100%;
    max-width: 72rem;
    min-height: 0;
    padding: f.space(2) f.fluid(16px, 48px);
    margin-inline: auto;
    overflow: hidden auto;
    overscroll-behavior: contain;
  }
}

.app-shell__account {
  display: inline-grid;
  place-items: center;
  min-width: 2.75rem;
  min-height: 2.75rem;
  text-decoration: none;
}
</style>
