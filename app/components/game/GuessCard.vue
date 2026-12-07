<script setup lang="ts">
import type { Task } from '#shared/schemas/game'

/**
 * Telephone, guess step (phone): the drawing handed over from the previous player and one line to say what it is.
 * The guess can be changed until the step ends; the server keeps the last one.
 */
const props = defineProps<{ task: Extract<Task, { kind: 'guess' }>; disabled?: boolean }>()
const emit = defineEmits<{ guess: [text: string] }>()
const { t } = useI18n()

const text = ref(props.task.guess ?? '')
const sent = ref(props.task.guess)
watch(
  () => props.task.guess,
  (g) => (sent.value = g),
)
const changed = computed(() => text.value.trim() !== (sent.value ?? ''))

function submit() {
  const clean = text.value.trim()
  if (!clean || props.disabled) return
  sent.value = clean
  emit('guess', clean)
}
</script>

<template>
  <form class="guess" data-testid="guess" @submit.prevent="submit">
    <div class="guess__drawing">
      <DrawingReplay
        v-if="task.strokes.length > 0"
        :strokes="task.strokes"
        replay
        :duration-ms="2000"
        :label="t('tel.drawingToGuess')"
      />
      <p v-else class="guess__blank hand">{{ t('tel.blankDrawing') }}</p>
    </div>
    <UiInput v-model="text" :label="t('tel.whatIsIt')" :maxlength="60" autocomplete="off" />
    <div class="guess__row">
      <UiButton type="submit" :disabled="disabled || !text.trim() || !changed">
        {{ sent ? t('tel.change') : t('tel.send') }}
      </UiButton>
      <!-- Always one line tall: the note swaps in place, nothing moves. -->
      <p class="guess__sent hand" aria-live="polite">
        <span v-if="sent">✓ {{ t('tel.sent') }}</span>
      </p>
    </div>
  </form>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.guess {
  display: grid;
  gap: f.space(2);
  align-content: start;

  &__drawing {
    display: grid;
    place-items: center;
    width: min(100%, 30dvh);
    aspect-ratio: 1;
    margin-inline: auto;
    overflow: hidden;
    background: var(--paper, #fffdf8);
    border: 2px solid f.c('line');
    border-radius: f.radius('lg');

    > :deep(canvas) {
      width: 100%;
      height: 100%;
    }
  }

  &__blank {
    padding: f.space(4);
    margin: 0;
    font-size: f.font-size('lg');
    color: #6b6f78;
    text-align: center;
  }

  &__row {
    display: flex;
    gap: f.space(3);
    align-items: center;
  }

  &__sent {
    min-height: 1.5em;
    margin: 0;
    color: var(--marker-green);
  }
}
</style>
