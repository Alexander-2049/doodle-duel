<script setup lang="ts">
/**
 * Modal sheet built on the native <dialog>: focus trap, Esc to close and inert background come from the browser.
 * Slides up from the bottom on phones, appears as a taped card on wider screens.
 */
const open = defineModel<boolean>('open', { required: true })
defineProps<{ title: string }>()

const dialog = ref<HTMLDialogElement | null>(null)
watch(
  open,
  (value) => {
    const el = dialog.value
    if (!el) return
    if (value && !el.open) el.showModal()
    if (!value && el.open) el.close()
  },
  { flush: 'post' },
)
onMounted(() => {
  if (open.value) dialog.value?.showModal()
})

function onBackdrop(event: MouseEvent) {
  if (event.target === dialog.value) open.value = false
}
const { t } = useI18n()
</script>

<template>
  <dialog ref="dialog" class="ui-sheet" :aria-label="title" @close="open = false" @click="onBackdrop">
    <div class="ui-sheet__body">
      <header class="ui-sheet__header">
        <h2 class="ui-sheet__title">{{ title }}</h2>
        <button type="button" class="ui-sheet__close" :aria-label="t('common.close')" @click="open = false">
          ✕
        </button>
      </header>
      <slot />
    </div>
  </dialog>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.ui-sheet {
  width: min(100%, 34rem);
  max-width: 100%;
  max-height: 92vh;
  max-height: 92dvh;
  padding: 0;
  overflow: hidden;
  overscroll-behavior: contain;

  // A column: the header stays put and the content shares the height; whatever scrolls is inside the content
  // (e.g. the avatar option grid), never the sheet itself, so action buttons stay on screen.
  &[open] {
    display: flex;
    flex-direction: column;
    animation: sheet-up f.duration('slow') f.ease('emphasized');
  }

  margin: auto auto 0;
  color: f.c('text');
  background: f.c('surface');
  border: 2px solid f.c('line');
  border-bottom: 0;
  border-radius: 1.25rem 1.25rem 0 0;

  &::backdrop {
    background: rgb(20 20 30 / 45%);
    backdrop-filter: blur(2px);
  }

  @include m.up('tablet') {
    margin: auto;
    border-bottom: 2px solid f.c('line');
    border-radius: 0.4rem;
  }

  &__body {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: clamp(f.space(2), 2dvh, f.space(4));
    min-height: 0;
    overflow: hidden auto; // last resort only, on tiny screens
    padding: f.space(4) f.space(4) max(f.space(5), env(safe-area-inset-bottom));
  }

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  &__title {
    margin: 0;
    font-size: f.font-size('xl');
  }

  &__close {
    width: 2.75rem;
    height: 2.75rem;
    font-size: 1.2rem;
    color: f.c('text');
    cursor: pointer;
    background: transparent;
    border: 2px dashed f.c('line');
    border-radius: 50%;

    @include m.focus-ring;
  }

  @include m.reduced-motion {
    &[open] {
      animation: none;
    }
  }
}

@keyframes sheet-up {
  from {
    opacity: 0;
    transform: translateY(30%);
  }
}
</style>
