<script setup lang="ts">
const { t } = useI18n()
const { loggedIn, user } = useUserSession()
const route = useRoute()
</script>

<template>
  <div class="layout">
    <header class="layout__header">
      <div class="layout__start">
        <UiBackButton v-if="route.path !== '/'" />
        <NuxtLink to="/" class="layout__home" :aria-label="t('common.home')"><AppLogo size="sm" /></NuxtLink>
      </div>
      <div class="layout__tools">
        <NuxtLink
          to="/account"
          class="layout__account"
          :aria-label="`${loggedIn ? user?.name : t('account.login')} — ${t('account.title')}`"
          data-testid="header-account"
        >
          <span aria-hidden="true">👤</span>
          <span class="layout__account-name">{{ loggedIn ? user?.name : t('account.login') }}</span>
        </NuxtLink>
        <!-- Flags last: the theme label changes width with the language, the flags stay where they were clicked. -->
        <UiThemeToggle />
        <UiLangSwitch />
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

.layout__account {
  display: inline-flex;
  gap: 0.3rem;
  align-items: center;
  min-height: 2.75rem;
  padding-inline: 0.4rem;
  color: inherit;
  text-decoration: none;

  @media (width < 34rem) {
    .layout__account-name {
      display: none;
    }
  }
}

.layout__start {
  display: flex;
  align-items: center;
}
</style>
