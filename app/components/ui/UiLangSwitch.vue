<script setup lang="ts">
import { LOCALE_NAMES, LOCALES, type Locale } from '#shared/i18n/locales'

/**
 * Language switch as three small flags (English, Latvian, Russian). Inline SVG, not emoji flags:
 * Windows renders 🇱🇻 as the letters "LV". The flag is decoration; the button is named by the language itself.
 */
withDefaults(defineProps<{ size?: 'sm' | 'md' }>(), { size: 'sm' })
const { locale, setLocale, t } = useI18n()

const FLAGS: Record<Locale, string> = {
  // Union Jack, simplified to the shapes that read at 24 px.
  en:
    '<rect width="60" height="40" fill="#012169"/><path d="M0 0l60 40M60 0L0 40" stroke="#fff" stroke-width="8"/>' +
    '<path d="M0 0l60 40M60 0L0 40" stroke="#c8102e" stroke-width="3"/>' +
    '<path d="M30 0v40M0 20h60" stroke="#fff" stroke-width="12"/><path d="M30 0v40M0 20h60" stroke="#c8102e" stroke-width="7"/>',
  // Latvia: carmine – white – carmine, 2:1:2.
  lv: '<rect width="60" height="40" fill="#9e3039"/><rect y="16" width="60" height="8" fill="#fff"/>',
  // Russia: white – blue – red.
  ru: '<rect width="60" height="40" fill="#fff"/><rect y="13.33" width="60" height="13.34" fill="#0039a6"/><rect y="26.67" width="60" height="13.33" fill="#d52b1e"/>',
}
</script>

<template>
  <div class="lang" :class="`lang--${size}`" role="group" :aria-label="t('common.language')">
    <button
      v-for="l in LOCALES"
      :key="l"
      type="button"
      class="lang__btn"
      :class="{ 'is-active': locale === l }"
      :aria-pressed="locale === l"
      :lang="l"
      :title="LOCALE_NAMES[l]"
      :data-testid="`lang-${l}`"
      @click="setLocale(l)"
    >
      <!-- eslint-disable-next-line vue/no-v-html -- static flag artwork defined above -->
      <svg viewBox="0 0 60 40" class="lang__flag" aria-hidden="true" v-html="FLAGS[l]" />
      <span class="visually-hidden">{{ LOCALE_NAMES[l] }}</span>
    </button>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.lang {
  display: inline-flex;
  gap: f.space(1);
  align-items: center;

  &__btn {
    display: grid;
    place-items: center;
    min-width: 2.75rem; // 44 px touch target, the flag itself is smaller
    min-height: 2.75rem;
    padding: 0;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: f.radius('sm');

    @include m.focus-ring;
  }

  &__flag {
    width: 1.75rem;
    height: auto;
    overflow: hidden;
    border-radius: 3px;
    box-shadow: 0 0 0 1.5px f.c('line');
    opacity: 0.55;
    filter: saturate(0.6);
    transition:
      transform f.duration('fast') f.ease('bounce'),
      opacity f.duration('fast') f.ease('standard'),
      filter f.duration('fast') f.ease('standard');
  }

  &__btn:hover &__flag {
    opacity: 0.9;
    transform: rotate(-4deg);
  }

  &__btn.is-active &__flag {
    opacity: 1;
    filter: none;
    box-shadow:
      0 0 0 2px f.c('line'),
      2px 3px 0 f.c('line');
    transform: rotate(-3deg) scale(1.12);
  }

  &--md &__flag {
    width: 2.4rem;
  }

  @include m.reduced-motion {
    &__flag {
      transition: none;
    }
  }
}
</style>
