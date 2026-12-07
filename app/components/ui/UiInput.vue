<script setup lang="ts">
const model = defineModel<string>({ default: '' })

const props = withDefaults(
  defineProps<{
    label: string
    id?: string
    type?: string
    placeholder?: string
    error?: string | null
    hint?: string
    maxlength?: number
    autocomplete?: string
    inputmode?: 'text' | 'email' | 'numeric' | 'search'
    /** A room code: shown in the unambiguous code font, upper case. */
    code?: boolean
  }>(),
  {
    id: undefined,
    type: 'text',
    placeholder: undefined,
    error: null,
    hint: undefined,
    maxlength: undefined,
    autocomplete: undefined,
    inputmode: undefined,
    code: false,
  },
)

const autoId = useId()
const inputId = computed(() => props.id ?? autoId)
const describedBy = computed(() =>
  props.error ? `${inputId.value}-error` : props.hint ? `${inputId.value}-hint` : undefined,
)
</script>

<template>
  <div class="ui-input" :class="{ 'has-error': !!error }">
    <label :for="inputId" class="ui-input__label hand">{{ label }}</label>
    <div class="ui-input__field">
      <input
        :id="inputId"
        v-model="model"
        :type="type"
        :placeholder="placeholder"
        :maxlength="maxlength"
        :autocomplete="autocomplete"
        :inputmode="inputmode"
        :class="{ 'room-code ui-input__code': code }"
        :aria-invalid="!!error || undefined"
        :aria-describedby="describedBy"
      />
      <UiRough shape="underline" :seed="inputId.length + 3" :roughness="1.6" class="ui-input__line" />
      <span v-if="maxlength" class="ui-input__count" aria-hidden="true"
        >{{ model.length }}/{{ maxlength }}</span
      >
    </div>
    <!-- One reserved line: an error or hint appearing while typing never pushes the layout below. -->
    <div class="ui-input__msg">
      <Transition name="shake">
        <p v-if="error" :id="`${inputId}-error`" :key="error" class="ui-input__error" role="alert">
          {{ error }}
        </p>
        <p v-else-if="hint" :id="`${inputId}-hint`" class="ui-input__hint">{{ hint }}</p>
      </Transition>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.ui-input {
  display: grid;
  gap: f.space(1);

  &__label {
    font-size: f.font-size('lg');
  }

  &__field {
    position: relative;
  }

  input {
    width: 100%;
    padding: f.space(2) 3.5rem f.space(3) f.space(1);
    font: inherit;
    font-size: f.font-size('md');
    color: f.c('text');
    background: transparent;
    border: 0;
    outline: none;
  }

  input:focus-visible + :deep(.ui-rough) {
    color: f.c('focus');
  }

  &__line {
    top: auto;
    height: 1.6rem;
    color: f.c('line');
  }

  &.has-error &__line {
    color: f.c('accent');
  }

  &__count {
    position: absolute;
    top: 50%;
    right: f.space(1);
    font-size: f.font-size('xs');
    color: f.c('text-muted');
    transform: translateY(-60%);
  }

  &__code {
    text-transform: uppercase;

    &::placeholder {
      font-family: var(--font-ui);
      font-weight: 400;
      text-transform: none;
      letter-spacing: 0;
    }
  }

  // One line, always there. Hint and error share one grid cell, so while one replaces the other (both exist during
  // the transition) they overlap instead of stacking.
  &__msg {
    display: grid;
    min-height: 1.5em;
    font-size: f.font-size('sm');
    line-height: 1.5;

    > * {
      grid-area: 1 / 1;
    }
  }

  &__error,
  &__hint {
    margin: 0;
  }

  &__error {
    color: f.c('accent');
  }

  &__hint {
    color: f.c('text-muted');
  }
}

.shake-enter-active {
  animation: shake f.duration('slow') f.ease('standard');
}

@keyframes shake {
  0%,
  100% {
    transform: translateX(0);
  }

  20%,
  60% {
    transform: translateX(-5px);
  }

  40%,
  80% {
    transform: translateX(5px);
  }
}
</style>
