<script setup lang="ts">
// HostScreen renders on the server too: the first frame is the real screen, not a loading text swapped later.
import type { PublicRoom } from '#shared/schemas/room'

definePageMeta({ layout: 'stage' })
const route = useRoute()
const code = computed(() => String(route.params.code).toUpperCase())
const { t } = useI18n()
useHead({ title: () => t('host.pageTitle', { code: code.value }) })

const { data: room, error } = await useFetch<PublicRoom & { isHost: boolean }>(
  () => `/api/rooms/${code.value}`,
)
</script>

<template>
  <div v-if="error || (room && !room.isHost)" class="host-denied">
    <UiCard taped>
      <h1>{{ error ? t('host.notFound', { code }) : t('host.notYours') }}</h1>
      <I18nT v-if="!error" keypath="host.wantToPlay" tag="p">
        <template #link
          ><NuxtLink :to="`/r/${code}`">{{ t('host.joinRoom', { code }) }}</NuxtLink></template
        >
      </I18nT>
      <NuxtLink to="/">{{ t('room.backHome') }}</NuxtLink>
    </UiCard>
  </div>
  <HostScreen v-else-if="room" :code="code" :initial-status="room.status" />
</template>

<style scoped lang="scss">
@use 'functions' as f;

.host-denied {
  display: grid;
  place-items: center;
  height: 100%;
  padding: f.space(5);
  font-size: f.font-size('xl');
}
</style>
