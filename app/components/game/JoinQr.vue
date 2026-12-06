<script setup lang="ts">
import { renderSVG } from 'uqr'

/** QR code with the join link, drawn as a "sticky note" taped to the page. */
const props = defineProps<{ url: string; caption?: string }>()
const svg = computed(() =>
  renderSVG(props.url, { ecc: 'M', border: 1, pixelSize: 8, blackColor: '#22252b', whiteColor: '#fffdf8' }),
)
const { t } = useI18n()
</script>

<template>
  <figure class="join-qr">
    <!-- eslint-disable-next-line vue/no-v-html -- generated locally by uqr from our own URL -->
    <div class="join-qr__code" role="img" :aria-label="t('host.qr', { url })" v-html="svg" />
    <figcaption class="join-qr__caption hand">{{ caption ?? t('host.scanToJoin') }}</figcaption>
  </figure>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.join-qr {
  position: relative;
  display: grid;
  gap: f.space(1);
  justify-items: center;
  padding: f.space(3);
  margin: 0;
  background: #fffdf8;
  border-radius: 4px;
  transform: rotate(2deg);

  @include m.lift-shadow;
  @include m.tape(4deg, 4.5rem);

  &__code {
    width: 100%;
    aspect-ratio: 1;

    :deep(svg) {
      display: block;
      width: 100%;
      height: 100%;
      image-rendering: pixelated;
    }
  }

  &__caption {
    font-size: f.font-size('lg');
    color: #22252b;
  }
}
</style>
