<script setup lang="ts">
definePageMeta({ layout: 'stage' })
useHead({ title: 'Host layout demo · Doodle Duel' })

const aspect = ref('')
function measure() {
  const w = window.innerWidth
  const h = window.innerHeight
  aspect.value = `${w}×${h} (${(w / h).toFixed(2)}:1)`
}
onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
})
onBeforeUnmount(() => window.removeEventListener('resize', measure))

const tiles = Array.from({ length: 12 }, (_, i) => `Player ${i + 1}`)
const remaining = ref(41_000)
</script>

<template>
  <HostLayout>
    <template #header>
      <div class="demo-header">
        <AppLogo size="md" />
        <h1 class="demo-header__theme">Round 3: «Cat astronaut»</h1>
        <UiPencilTimer :remaining-ms="remaining" :total-ms="60_000" class="demo-header__timer" />
      </div>
    </template>
    <template #stage>
      <div class="demo-wall">
        <UiCard
          v-for="(t, i) in tiles"
          :key="t"
          taped
          :tilt="seededBetween(t, -2.5, 2.5)"
          padding="sm"
          class="demo-wall__tile"
        >
          <div class="demo-wall__canvas" />
          <span class="hand">{{ t }}</span>
          <span class="visually-hidden">tile {{ i + 1 }}</span>
        </UiCard>
      </div>
    </template>
    <template #side>
      <UiCard padding="sm" :curl="false" class="demo-side">
        <h2>Leaderboard</h2>
        <p>
          Viewport: <code data-testid="aspect">{{ aspect }}</code>
        </p>
        <p class="demo-side__note">≤ 16:10 → bottom strip · wider → side column · portrait → stacked</p>
      </UiCard>
    </template>
  </HostLayout>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.demo-header {
  display: flex;
  flex-wrap: wrap;
  gap: f.space(4);
  align-items: center;
  justify-content: space-between;

  &__theme {
    margin: 0;
    font-size: f.font-size('xl');
  }

  &__timer {
    flex: 0 1 22rem;
  }
}

.demo-wall {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(22cqw, 22cqh * 1.4), 1fr));
  gap: f.fluid(8px, 24px);
  height: 100%;
  padding-top: f.space(3);
  overflow: hidden;

  &__tile {
    display: grid;
    gap: f.space(1);
    justify-items: center;
  }

  &__canvas {
    width: 100%;
    aspect-ratio: 1;
    background: repeating-linear-gradient(45deg, transparent 0 10px, var(--c-surface-2) 10px 11px);
  }
}

.demo-side {
  height: 100%;
  overflow: hidden;

  h2 {
    margin-top: 0;
  }

  &__note {
    font-size: f.font-size('sm');
    color: f.c('text-muted');
  }
}
</style>
