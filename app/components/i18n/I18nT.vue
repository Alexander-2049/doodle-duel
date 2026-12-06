<script setup lang="ts">
import type { I18nKey } from '~/composables/useI18n'

/**
 * A translated sentence with markup inside, without v-html: `{name}` placeholders become named slots
 * (`<I18nT keypath="phone.lobbyHint"><template #start><strong>Start</strong></template></I18nT>`),
 * and placeholders without a slot take their value from `params`.
 */
const props = defineProps<{ keypath: I18nKey; params?: Record<string, string | number>; tag?: string }>()
const slots = useSlots()
const { t } = useI18n()

const parts = computed(() => {
  // Translate with every slot placeholder kept, so word order follows the language.
  const keep = Object.fromEntries(Object.keys(slots).map((name) => [name, `{${name}}`]))
  return t(props.keypath, { ...keep, ...props.params, ...keep }).split(/(\{\w+\})/)
})
</script>

<template>
  <component :is="tag ?? 'span'">
    <template v-for="(part, i) in parts" :key="i">
      <slot v-if="/^\{\w+\}$/.test(part) && slots[part.slice(1, -1)]" :name="part.slice(1, -1)" />
      <template v-else>{{ part }}</template>
    </template>
  </component>
</template>
