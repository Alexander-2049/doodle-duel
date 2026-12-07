<script setup lang="ts">
import { PACK_LIMITS, ThemePackInputSchema, type ThemePack } from '#shared/schemas/theme-pack'

/**
 * Theme pack editor (spec AC5.2): name, prompts in order (add, edit, move, remove), save, delete. `/packs/new`
 * creates one. Own packs only: an account is needed, and someone else's pack does not exist for you.
 */
const route = useRoute()
const { t, errorText } = useI18n()
const { loggedIn } = useUserSession()
const id = computed(() => String(route.params.id))
const isNew = computed(() => id.value === 'new')
useHead({ title: () => (isNew.value ? t('packs.newTitle') : t('packs.editTitle')) })

const { data: pack, error } = await useFetch<ThemePack>(() => `/api/theme-packs/${id.value}`, {
  immediate: !isNew.value && loggedIn.value,
})

const name = ref(pack.value?.name ?? '')
const prompts = ref<string[]>(pack.value ? [...pack.value.prompts] : [])
const draft = ref('')
watch(pack, (p) => {
  if (!p) return
  name.value = p.name
  prompts.value = [...p.prompts]
})

const touched = ref(false)
const check = computed(() => ThemePackInputSchema.safeParse({ name: name.value, prompts: prompts.value }))
const fieldError = (field: 'name' | 'prompts') =>
  touched.value && !check.value.success
    ? (check.value.error.issues.find((i) => i.path[0] === field)?.message ?? null)
    : null
const draftError = computed(() => {
  const clean = draft.value.trim().toLocaleLowerCase()
  return clean && prompts.value.some((p) => p.trim().toLocaleLowerCase() === clean)
    ? t('packs.duplicate')
    : null
})

function add() {
  const clean = draft.value.trim()
  if (!clean || draftError.value || prompts.value.length >= PACK_LIMITS.prompts.max) return
  prompts.value = [...prompts.value, clean]
  draft.value = ''
}
function move(i: number, by: -1 | 1) {
  const j = i + by
  if (j < 0 || j >= prompts.value.length) return
  const next = [...prompts.value]
  ;[next[i], next[j]] = [next[j]!, next[i]!]
  prompts.value = next
}
function remove(i: number) {
  prompts.value = prompts.value.filter((_, k) => k !== i)
}

const busy = ref(false)
const saved = ref(false)
const serverError = ref<string | null>(null)
async function save() {
  touched.value = true
  saved.value = false
  serverError.value = null
  if (!check.value.success) return
  busy.value = true
  try {
    const body = check.value.data
    const result = isNew.value
      ? await $fetch<ThemePack>('/api/theme-packs', { method: 'POST', body })
      : await $fetch<ThemePack>(`/api/theme-packs/${id.value}`, { method: 'PUT', body })
    name.value = result.name
    prompts.value = [...result.prompts]
    saved.value = true
    if (isNew.value) await navigateTo(`/packs/${result.id}`, { replace: true })
  } catch (err) {
    const data = (err as { data?: { data?: { code?: string }; message?: string } }).data
    serverError.value = errorText({ code: data?.data?.code, message: data?.message ?? t('account.failed') })
  } finally {
    busy.value = false
  }
}
watch([name, prompts], () => (saved.value = false))

const confirmDelete = ref(false)
async function deletePack() {
  await $fetch(`/api/theme-packs/${id.value}`, { method: 'DELETE' })
  confirmDelete.value = false
  await navigateTo('/account')
}
</script>

<template>
  <div class="pack">
    <UiCard v-if="!loggedIn" taped class="pack__card">
      <p>{{ t('packs.signIn') }}</p>
      <NuxtLink to="/account" class="hand">{{ t('account.homeLink') }} →</NuxtLink>
    </UiCard>
    <UiCard v-else-if="!isNew && (error || !pack)" taped class="pack__card">
      <p>{{ t('packs.notFound') }}</p>
      <NuxtLink to="/account" class="hand">{{ t('packs.back') }}</NuxtLink>
    </UiCard>
    <form v-else class="pack__form" data-testid="pack-editor" @submit.prevent="save">
      <h1 class="pack__title hand">{{ isNew ? t('packs.newTitle') : t('packs.editTitle') }}</h1>
      <UiInput v-model="name" :label="t('packs.name')" :maxlength="40" :error="fieldError('name')" />

      <h2 class="pack__h2 hand">{{ t('packs.prompts') }} · {{ prompts.length }}</h2>
      <ol class="pack__list" data-testid="pack-prompts">
        <li v-for="(p, i) in prompts" :key="`${i}:${p}`" class="pack__row">
          <span class="pack__n">{{ i + 1 }}.</span>
          <input
            v-model="prompts[i]"
            class="pack__prompt"
            maxlength="60"
            :aria-label="t('packs.promptN', { n: i + 1 })"
          />
          <button
            type="button"
            class="pack__icon"
            :aria-label="t('packs.up', { n: i + 1 })"
            :disabled="i === 0"
            @click="move(i, -1)"
          >
            ↑
          </button>
          <button
            type="button"
            class="pack__icon"
            :aria-label="t('packs.down', { n: i + 1 })"
            :disabled="i === prompts.length - 1"
            @click="move(i, 1)"
          >
            ↓
          </button>
          <button
            type="button"
            class="pack__icon"
            :aria-label="t('packs.remove', { n: i + 1 })"
            @click="remove(i)"
          >
            ✕
          </button>
        </li>
      </ol>
      <p v-if="fieldError('prompts')" class="pack__error" role="alert">{{ fieldError('prompts') }}</p>

      <div class="pack__add">
        <UiInput
          v-model="draft"
          :label="t('packs.addLabel')"
          :maxlength="60"
          :error="draftError"
          :hint="t('packs.addHint')"
          @keydown.enter.prevent="add"
        />
        <UiButton variant="secondary" :disabled="!draft.trim() || !!draftError" @click="add">{{
          t('packs.add')
        }}</UiButton>
      </div>

      <div class="pack__actions">
        <UiButton type="submit" :loading="busy">{{ t('packs.save') }}</UiButton>
        <UiButton v-if="!isNew" variant="ghost" @click="confirmDelete = true">{{
          t('packs.delete')
        }}</UiButton>
        <!-- One line always reserved: "saved" or an error swaps in place. -->
        <p class="pack__status" aria-live="polite">
          <span v-if="saved" class="hand">✓ {{ t('packs.saved') }}</span>
          <span v-else-if="serverError" class="pack__error" role="alert">{{ serverError }}</span>
        </p>
      </div>
      <NuxtLink to="/account" class="hand">{{ t('packs.back') }}</NuxtLink>
    </form>

    <UiSheet v-model:open="confirmDelete" :title="t('packs.deleteTitle')">
      <p>{{ t('packs.deleteText') }}</p>
      <div class="pack__actions">
        <UiButton variant="danger" data-testid="confirm-delete-pack" @click="deletePack">{{
          t('packs.deleteConfirm')
        }}</UiButton>
        <UiButton variant="ghost" @click="confirmDelete = false">{{ t('packs.keep') }}</UiButton>
      </div>
    </UiSheet>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.pack {
  width: 100%;
  max-width: 40rem;
  margin-inline: auto;

  &__card {
    display: grid;
    gap: f.space(2);
  }

  &__form {
    display: grid;
    gap: f.space(3);
  }

  &__title,
  &__h2 {
    margin: 0;
  }

  &__list {
    display: grid;
    gap: f.space(1);
    padding: 0;
    margin: 0;
    list-style: none;
  }

  &__row {
    display: grid;
    grid-template-columns: 2.2em minmax(0, 1fr) repeat(3, 2.5rem);
    gap: f.space(1);
    align-items: center;
  }

  &__n {
    color: f.c('text-muted');
    text-align: end;
  }

  &__prompt {
    min-width: 0;
    padding: f.space(1) f.space(2);
    font: inherit;
    color: f.c('text');
    background: f.c('surface');
    border: 2px solid f.c('line');
    border-radius: f.radius('sm');

    @include m.focus-ring;
  }

  &__icon {
    height: 2.5rem;
    font: inherit;
    color: f.c('text');
    cursor: pointer;
    background: f.c('surface');
    border: 2px dashed f.c('line');
    border-radius: f.radius('sm');

    &:disabled {
      cursor: default;
      opacity: 0.35;
    }

    @include m.focus-ring;
  }

  &__add {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: f.space(2);
    align-items: center;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(2);
    align-items: center;
  }

  &__status {
    min-height: 1.5em;
    margin: 0;
  }

  &__error {
    margin: 0;
    color: var(--marker-red);
  }
}
</style>
