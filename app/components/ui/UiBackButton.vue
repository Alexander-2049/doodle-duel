<script setup lang="ts">
/**
 * "Back" in the page header. Goes back in the browser history when the previous page was in this app (vue-router
 * keeps it in `history.state.back`), otherwise to `fallback`: a link from outside (a QR code) has no history.
 */
const props = withDefaults(defineProps<{ fallback?: string }>(), { fallback: '/' })
const { t } = useI18n()
const router = useRouter()

function back() {
  const state = window.history.state as { back?: string | null } | null
  if (state?.back) router.back()
  else void navigateTo(props.fallback)
}
</script>

<template>
  <button
    type="button"
    class="ui-back"
    :aria-label="t('common.back')"
    :title="t('common.back')"
    @click="back"
  >
    <span aria-hidden="true">←</span>
  </button>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.ui-back {
  display: inline-grid;
  place-items: center;
  min-width: 2.75rem;
  min-height: 2.75rem;
  font-size: f.font-size('xl');
  line-height: 1;
  color: f.c('text');
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 999px;

  &:hover {
    background: f.c('surface');
  }
}
</style>
