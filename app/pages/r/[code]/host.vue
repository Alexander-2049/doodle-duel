<script setup lang="ts">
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
  <ClientOnly v-else-if="room">
    <HostScreen :code="code" />
    <template #fallback>
      <p class="host-denied hand">{{ t('host.loading') }}</p>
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
