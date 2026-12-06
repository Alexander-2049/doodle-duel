<script setup lang="ts">
import type { PublicRoom } from '#shared/schemas/room'

definePageMeta({ layout: 'stage' })
const route = useRoute()
const code = computed(() => String(route.params.code).toUpperCase())
useHead({ title: () => `Host · ${code.value} · Doodle Duel` })

const { data: room, error } = await useFetch<PublicRoom & { isHost: boolean }>(
  () => `/api/rooms/${code.value}`,
)
</script>

<template>
  <div v-if="error || (room && !room.isHost)" class="host-denied">
    <UiCard taped>
      <h1>{{ error ? `Room ${code} not found` : 'This screen belongs to the host' }}</h1>
      <p v-if="!error">
        Want to play? <NuxtLink :to="`/r/${code}`">Join room {{ code }}</NuxtLink>
      </p>
      <NuxtLink to="/">← back home</NuxtLink>
    </UiCard>
  </div>
  <ClientOnly v-else-if="room">
    <HostScreen :code="code" />
    <template #fallback>
      <p class="host-denied hand">setting up the easel…</p>
    </template>
  </ClientOnly>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.host-denied {
  display: grid;
  place-items: center;
  min-height: 100dvh;
  padding: f.space(5);
  font-size: f.font-size('xl');
}
</style>
