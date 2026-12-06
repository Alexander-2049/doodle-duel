<script setup lang="ts">
useThemeHead()
// <html lang> follows the chosen language (screen readers, hyphenation, fonts).
const { locale } = useI18n()
useHead({ htmlAttrs: { lang: locale } })
</script>

<template>
  <NuxtRouteAnnouncer />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
