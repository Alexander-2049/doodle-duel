<script setup lang="ts">
/**
 * Phone-first shell: exactly one visible screen high (100dvh follows the Android/iOS address bar as it shows and
 * hides), so the page itself never scrolls. Pages fill `main` with flex and size their content to the space left;
 * `main` scrolls only as a last resort (very small screens, open keyboard).
 */
</script>

<template>
  <div class="app-shell">
    <header class="app-shell__header">
      <NuxtLink to="/" class="app-shell__home" aria-label="Doodle Duel home"><AppLogo size="sm" /></NuxtLink>
      <UiThemeToggle />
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

  &__home {
    text-decoration: none;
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
</style>
