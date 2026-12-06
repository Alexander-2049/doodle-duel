<script setup lang="ts">
import type { SocketStatus } from '~/composables/useRoomSocket'

const props = defineProps<{ status: SocketStatus; rtt?: number | null }>()
const label = computed(
  () =>
    ({
      idle: 'offline',
      connecting: 'connecting…',
      open: props.rtt != null ? `live · ${props.rtt} ms` : 'live',
      reconnecting: 'reconnecting…',
      closed: 'disconnected',
    })[props.status],
)
</script>

<template>
  <span class="conn" :class="`conn--${status}`" role="status" aria-live="polite">
    <span class="conn__dot" aria-hidden="true" />{{ label }}
  </span>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.conn {
  display: inline-flex;
  gap: f.space(1);
  align-items: center;
  font-size: f.font-size('xs');
  color: f.c('text-muted');

  &__dot {
    width: 0.55rem;
    height: 0.55rem;
    background: var(--marker-orange);
    border-radius: 50%;
  }

  &--open &__dot {
    background: var(--marker-green);
  }

  &--reconnecting &__dot,
  &--connecting &__dot {
    animation: blink 0.8s steps(2) infinite;
  }

  &--closed &__dot {
    background: var(--marker-red);
  }
}

@keyframes blink {
  50% {
    opacity: 0.2;
  }
}
</style>
