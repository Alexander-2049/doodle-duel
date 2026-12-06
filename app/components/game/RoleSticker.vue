<script setup lang="ts">
import type { ParticipantRole } from '#shared/schemas/room'

const props = defineProps<{ role: ParticipantRole }>()
const { t } = useI18n()
const meta = {
  player: { icon: '✏️', color: 'var(--marker-yellow)' },
  voter: { icon: '🗳️', color: 'var(--marker-teal)' },
  spectator: { icon: '👀', color: 'var(--marker-pink)' },
} as const
const m = computed(() => meta[props.role])
</script>

<template>
  <UiSticker :color="m.color" :tilt="role === 'voter' ? 3 : -3">
    <span aria-hidden="true">{{ m.icon }}</span> {{ t(`roles.${role}`) }}
  </UiSticker>
</template>
