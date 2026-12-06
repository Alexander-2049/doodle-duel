<script setup lang="ts">
import type { PublicParticipant, PublicRoom } from '#shared/schemas/room'

definePageMeta({ layout: 'app' })
const route = useRoute()
const code = computed(() => String(route.params.code).toUpperCase())
useHead({ title: () => `Room ${code.value} · Doodle Duel` })

// The response also says whether this browser has already joined (cookie), so a reload keeps the seat.
const { data: room, error } = await useFetch<PublicRoom & { me: PublicParticipant | null }>(
  () => `/api/rooms/${code.value}`,
)
const me = ref<PublicParticipant | null>(room.value?.me ?? null)
</script>

<template>
  <div class="room-page">
    <UiCard v-if="error" taped class="room-page__missing">
      <h1>Room {{ code }} not found 🕵️</h1>
      <p>Check the code on the big screen. Rooms disappear when the game is over.</p>
      <NuxtLink to="/">← back home</NuxtLink>
    </UiCard>

    <template v-else-if="room">
      <ClientOnly v-if="me">
        <PhoneRoom :code="code" :participant-id="me.id" />
        <template #fallback><p class="room-page__loading hand">sharpening pencils…</p></template>
      </ClientOnly>
      <div v-else class="room-page__join">
        <h1 class="room-page__title">Joining room <RoomCodeTiles :code="code" /></h1>
        <!-- The form reads the saved profile from localStorage, so it renders on the client only. -->
        <ClientOnly>
          <JoinForm :code="code" @joined="me = $event" />
          <template #fallback><p class="room-page__loading hand">sharpening pencils…</p></template>
        </ClientOnly>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.room-page {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  width: 100%;
  max-width: 30rem;
  min-height: 0;
  margin-inline: auto;

  &__join {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
  }

  &__title {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(2);
    align-items: center;
    justify-content: center;
    margin: 0 0 clamp(f.space(1), 1.5dvh, f.space(4));
    font-size: f.font-size('xl');
    text-align: center;

    // The code tiles are big on the projector; a phone needs them smaller.
    :deep(.code-tiles) {
      font-size: min(1em, 4dvh);
    }
  }

  &__loading {
    font-size: f.font-size('xl');
    text-align: center;
  }
}
</style>
