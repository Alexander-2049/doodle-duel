<script setup lang="ts">
useThemeHead()
// <html lang> follows the chosen language (screen readers, hyphenation, fonts).
const { locale } = useI18n()
useHead({
  htmlAttrs: { lang: locale },
  // The current language's font subsets come with the HTML, so text is not re-laid out when they arrive.
  link: computed(() =>
    FONT_SUBSETS[locale.value].map((href) => ({
      rel: 'preload',
      as: 'font',
      type: 'font/woff2',
      href,
      crossorigin: 'anonymous' as const,
    })),
  ),
})
// The other languages' subsets once the page is idle: the first language switch then reflows only once (new text).
onMounted(() => {
  // A marker for tests: server-rendered buttons are visible before their handlers are attached.
  document.documentElement.dataset.hydrated = 'true'
  const warm = () => {
    for (const f of FONT_WARMUP) void document.fonts.load(`1em "${f.family}"`, f.text).catch(() => undefined)
  }
  if ('requestIdleCallback' in window) window.requestIdleCallback(warm, { timeout: 3000 })
  else setTimeout(warm, 1500)
})
</script>

<template>
  <NuxtRouteAnnouncer />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
