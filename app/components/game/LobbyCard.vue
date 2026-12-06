<script setup lang="ts">
import type { PublicParticipant } from '#shared/schemas/room'

const props = defineProps<{ participant: PublicParticipant }>()
const tilt = computed(() => seededBetween(props.participant.id, -4, 4))
</script>

<template>
  <li
    class="lobby-card"
    :class="{ 'is-offline': !participant.connected }"
    :style="{ '--tilt': `${tilt}deg` }"
  >
    <AvatarImage
      :avatar="participant.avatar"
      :mood="participant.connected ? 'happy' : 'sleepy'"
      size="clamp(3.5rem, 9cqi, 7.5rem)"
    />
    <span class="lobby-card__name hand">{{ participant.nickname }}</span>
    <RoleSticker :role="participant.role" class="lobby-card__role" />
    <span v-if="!participant.connected" class="lobby-card__zzz hand" aria-label="offline">z<sup>z</sup></span>
  </li>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.lobby-card {
  position: relative;
  display: grid;
  gap: f.space(1);
  justify-items: center;
  padding: f.space(3) f.space(2) f.space(2);
  background: f.c('surface');
  border-radius: 4px;
  box-shadow: 0 8px 18px -12px f.c('shadow');
  transform: rotate(var(--tilt));
  transition:
    opacity f.duration('slow') f.ease('standard'),
    filter f.duration('slow') f.ease('standard');

  &__name {
    max-width: 100%;
    overflow: hidden;
    font-size: clamp(1rem, 2.6cqmin, 1.9rem);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__role {
    font-size: 0.85em;
  }

  &.is-offline {
    filter: grayscale(1);
    opacity: 0.55;
  }

  &__zzz {
    position: absolute;
    top: 0.2rem;
    right: 0.6rem;
    font-size: 1.4rem;
    animation: zzz 2s ease-in-out infinite;
  }
}

@keyframes zzz {
  50% {
    transform: translate(3px, -5px);
    opacity: 0.4;
  }
}
</style>
