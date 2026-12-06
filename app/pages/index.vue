<script setup lang="ts">
import type { HealthResponse } from '#shared/schemas/health'

// Fetched during SSR and re-used on hydration; "Re-check" refreshes it on the client.
const {
  data: health,
  status,
  refresh,
} = await useFetch<HealthResponse>('/api/health', {
  // 503 still carries a useful body
  ignoreResponseError: true,
})
</script>

<template>
  <section class="home">
    <h1>Doodle Duel</h1>
    <p>Live drawing game for a projector and phones. Walking skeleton.</p>

    <div class="home__health" data-testid="health" :data-status="health?.status ?? status">
      <template v-if="status === 'pending'">Checking server…</template>
      <template v-else-if="health">
        Server: <strong>{{ health.status }}</strong> · MongoDB:
        <strong>{{
          health.database.ok ? `connected (${health.database.latencyMs} ms)` : 'unavailable'
        }}</strong>
      </template>
      <template v-else>Server unreachable</template>
      <button type="button" @click="refresh()">Re-check</button>
    </div>
  </section>
</template>

<style scoped lang="scss">
.home {
  max-width: 40rem;

  &__health {
    display: flex;
    gap: 1rem;
    align-items: center;
    padding: 0.75rem 1rem;
    border: 1px solid currentcolor;
    border-radius: 0.5rem;
  }
}
</style>
