<script setup lang="ts">
/**
 * Phase timer drawn as a pencil that wears down. The graphite line behind it is
 * the time already spent. The last seconds pulse.
 */
const props = withDefaults(
  defineProps<{
    /** Remaining time in ms. */
    remainingMs: number
    totalMs: number
    urgentBelowMs?: number
  }>(),
  { urgentBelowMs: 5000 },
)

const fraction = computed(() => Math.min(1, Math.max(0, props.remainingMs / Math.max(1, props.totalMs))))
const seconds = computed(() => Math.ceil(props.remainingMs / 1000))
const label = computed(() => {
  const s = Math.max(0, seconds.value)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})
const urgent = computed(() => props.remainingMs > 0 && props.remainingMs <= props.urgentBelowMs)
const { t } = useI18n()
</script>

<template>
  <div
    class="ui-pencil-timer"
    :class="{ 'is-urgent': urgent, 'is-done': remainingMs <= 0 }"
    role="timer"
    :aria-label="t('common.timeLeft', { time: label })"
  >
    <div class="ui-pencil-timer__track">
      <div class="ui-pencil-timer__trail" :style="{ width: `${(1 - fraction) * 100}%` }" />
      <div class="ui-pencil-timer__pencil" :style="{ width: `${fraction * 100}%` }">
        <span class="ui-pencil-timer__eraser" />
        <span class="ui-pencil-timer__body" />
        <span class="ui-pencil-timer__tip" />
      </div>
    </div>
    <span class="ui-pencil-timer__label hand" aria-hidden="true">{{ label }}</span>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.ui-pencil-timer {
  display: flex;
  gap: f.space(3);
  align-items: center;
  min-width: 12rem;

  &__track {
    position: relative;
    flex: 1;
    height: 1.4rem;
  }

  // Graphite line left behind by the pencil (time already used).
  &__trail {
    position: absolute;
    top: 50%;
    right: 0;
    height: 3px;
    background: repeating-linear-gradient(90deg, f.c('line') 0 6px, transparent 6px 8px);
    opacity: 0.6;
    transform: translateY(-50%);
    transition: width f.duration('base') linear;
  }

  &__pencil {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    min-width: 2.6rem;
    height: 100%;
    transition: width f.duration('base') linear;
  }

  &__eraser {
    width: 0.8rem;
    background: var(--marker-pink);
    border-radius: 4px 0 0 4px;
    box-shadow: inset -3px 0 0 #b9bcc4; // metal ferrule
  }

  &__body {
    flex: 1;
    background:
      linear-gradient(180deg, transparent 33%, rgb(0 0 0 / 8%) 33% 66%, transparent 66%), var(--marker-yellow);
  }

  &__tip {
    width: 1.4rem;
    background: linear-gradient(90deg, #e9c89a 0 62%, f.c('line') 62%);
    clip-path: polygon(0 0, 100% 50%, 0 100%);
  }

  &__label {
    min-width: 3ch;
    font-size: f.font-size('xl');
    font-variant-numeric: tabular-nums;
  }

  &.is-urgent &__label {
    color: f.c('accent');
    animation: pulse 1s f.ease('standard') infinite;
  }

  &.is-urgent &__pencil {
    animation: jitter 0.25s linear infinite;
  }

  &.is-done &__label {
    text-decoration: line-through;
    opacity: 0.6;
  }

  @include m.reduced-motion {
    &.is-urgent &__label,
    &.is-urgent &__pencil {
      animation: none;
    }
  }
}

@keyframes pulse {
  50% {
    transform: scale(1.18);
  }
}

@keyframes jitter {
  25% {
    transform: translateY(-1px) rotate(-0.4deg);
  }

  75% {
    transform: translateY(1px) rotate(0.4deg);
  }
}
</style>
