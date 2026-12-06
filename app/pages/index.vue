<script setup lang="ts">
import type { HealthResponse } from '#shared/schemas/health'

// Fetched during SSR and re-used on hydration; "Re-check" refreshes it on the client.
const { data: health, status, refresh } = await useFetch<HealthResponse>('/api/health', {
  // 503 still carries a useful body
  ignoreResponseError: true,
})
</script>

<template>
  <section class="home">
    <div class="home__hero">
      <h1 class="home__title">
        Draw it. <span class="home__mark">Duel it.</span><br >
        Watch the room vote.
      </h1>
      <p class="home__lead">
        A live drawing game for one big screen and everybody's phones. Create a game, put it on the projector,
        and let the room play on its own.
      </p>
      <div class="home__actions">
        <UiButton size="lg" :seed="11" disabled title="Coming in the next step">Create a game</UiButton>
        <UiButton size="lg" variant="secondary" :seed="12" disabled title="Coming in the next step">Join with a code</UiButton>
      </div>
    </div>

    <UiCard taped :tilt="1.5" class="home__status" padding="sm">
      <div data-testid="health" :data-status="health?.status ?? status" class="home__health">
        <span class="hand">Server check:</span>
        <template v-if="status === 'pending'">checking…</template>
        <template v-else-if="health">
          <UiSticker :color="health.status === 'ok' ? 'var(--marker-green)' : 'var(--marker-red)'" :tilt="-3">
            {{ health.status }}
          </UiSticker>
          <span>
            MongoDB {{ health.database.ok ? `connected · ${health.database.latencyMs} ms` : 'unavailable' }}
          </span>
        </template>
        <template v-else>server unreachable</template>
        <UiButton size="sm" variant="ghost" @click="refresh()">re-check</UiButton>
      </div>
    </UiCard>
  </section>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.home {
  display: grid;
  gap: f.space(7);
  padding-block: f.space(6);

  &__title {
    max-width: 18ch;
    margin: 0 0 f.space(4);
    font-size: f.font-size('3xl');
  }

  &__mark {
    @include m.highlight;
  }

  &__lead {
    max-width: 46ch;
    font-size: f.font-size('lg');
    color: f.c('text-muted');
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(4);
    margin-top: f.space(5);
  }

  &__status {
    justify-self: start;
  }

  &__health {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(3);
    align-items: center;
  }
}
</style>
