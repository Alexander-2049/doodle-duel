<template>
  <div class="layout">
    <main class="layout__main">
      <slot />
    </main>
    <footer class="layout__footer">
      Made by <strong>Aleksandrs Ahiļčenoks</strong> · TSI Web Programming
    </footer>
  </div>
</template>

<style scoped lang="scss">
.layout {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  font-family: system-ui, sans-serif;

  &__main {
    flex: 1;
    padding: 2rem;
  }

  &__footer {
    padding: 1rem 2rem;
    font-size: 0.875rem;
    opacity: 0.7;
  }
}
</style>
