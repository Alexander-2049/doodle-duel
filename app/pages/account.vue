<script setup lang="ts">
import type { ThemePackSummary } from '#shared/schemas/theme-pack'
import { LoginRequestSchema, PASSWORD_MIN, RegisterRequestSchema, type MyGame } from '#shared/schemas/account'

/**
 * Optional account (spec J5, AC5.1 + AC4.2): sign in or register with inline validation; signed in, the list of
 * games this account hosted, with links to their galleries. Playing never needs an account.
 */
const { t, locale, errorText } = useI18n()
useHead({ title: () => t('account.pageTitle') })
const { loggedIn, user, fetch: refreshSession, clear } = useUserSession()

// ---- Forms ------------------------------------------------------------------
const mode = ref<'login' | 'register'>('login')
const form = reactive({ email: '', password: '', name: '' })
const touched = reactive({ email: false, password: false, name: false })
const serverError = ref<string | null>(null)
const busy = ref(false)

/** Field errors from the same Zod schema the server uses, shown once a field was left or the form was sent. */
const errors = computed(() => {
  const schema = mode.value === 'register' ? RegisterRequestSchema : LoginRequestSchema
  const r = schema.safeParse(form)
  const out: Record<'email' | 'password' | 'name', string | null> = {
    email: null,
    password: null,
    name: null,
  }
  for (const issue of r.error?.issues ?? []) {
    const field = issue.path[0] as keyof typeof out
    if (!touched[field] || out[field]) continue
    out[field] =
      field === 'email'
        ? t('account.emailInvalid')
        : field === 'password'
          ? mode.value === 'register'
            ? t('account.passwordShort', { n: PASSWORD_MIN })
            : t('account.passwordRequired')
          : t('account.nameShort')
  }
  return out
})

function switchMode(next: 'login' | 'register') {
  mode.value = next
  serverError.value = null
  Object.assign(touched, { email: false, password: false, name: false })
}

async function submit() {
  Object.assign(touched, { email: true, password: true, name: mode.value === 'register' })
  serverError.value = null
  if (Object.values(errors.value).some(Boolean)) return
  busy.value = true
  try {
    const body = mode.value === 'register' ? form : { email: form.email, password: form.password }
    await $fetch(`/api/auth/${mode.value}`, { method: 'POST', body })
    await refreshSession()
    form.password = ''
  } catch (err) {
    const data = (err as { data?: { data?: { code?: string }; message?: string } }).data
    serverError.value = errorText({ code: data?.data?.code, message: data?.message ?? t('account.failed') })
  } finally {
    busy.value = false
  }
}

// ---- Signed in ----------------------------------------------------------------
const {
  data: games,
  status: gamesStatus,
  refresh: refreshGames,
} = await useFetch<MyGame[]>('/api/me/games', { default: () => [], immediate: false, server: false })
watch(
  loggedIn,
  (v) => {
    if (v) void refreshGames()
  },
  { immediate: true },
)
// Own theme packs (spec AC5.2): the list here, the editor on /packs/{id}.
const { data: packs, refresh: refreshPacks } = await useFetch<ThemePackSummary[]>('/api/theme-packs', {
  default: () => [],
  immediate: false,
  server: false,
})
const ownPacks = computed(() => packs.value.filter((p) => !p.builtIn))
watch(
  loggedIn,
  (v) => {
    if (v) void refreshPacks()
  },
  { immediate: true },
)
const date = (ms: number) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(ms)

async function logout() {
  await $fetch('/api/auth/logout', { method: 'POST' })
  await clear()
}

const confirmDelete = ref(false)
async function deleteAccount() {
  await $fetch('/api/me', { method: 'DELETE' })
  confirmDelete.value = false
  await clear()
}
</script>

<template>
  <div class="account">
    <template v-if="loggedIn && user">
      <header class="account__head">
        <h1 class="account__title hand">{{ t('account.hello', { name: user.name }) }}</h1>
        <p class="account__muted">{{ user.email }}</p>
        <div class="account__actions">
          <UiButton variant="secondary" @click="logout">{{ t('account.logout') }}</UiButton>
          <UiButton variant="ghost" @click="confirmDelete = true">{{ t('account.delete') }}</UiButton>
        </div>
      </header>

      <section :aria-label="t('account.myGames')">
        <h2 class="account__h2 hand">{{ t('account.myGames') }}</h2>
        <p v-if="gamesStatus === 'pending' && games.length === 0" class="account__muted hand">
          {{ t('room.loading') }}
        </p>
        <p v-else-if="games.length === 0" class="account__muted">
          {{ t('account.noGames') }} <NuxtLink to="/">{{ t('home.create') }} →</NuxtLink>
        </p>
        <ul v-else class="account__games" data-testid="my-games">
          <li v-for="(g, i) in games" :key="g.id">
            <UiCard padding="sm" :tilt="((i % 3) - 1) * 0.8" class="account__game">
              <p class="account__game-head">
                <strong class="room-code">{{ g.code }}</strong>
                <span class="account__muted">{{ date(g.createdAt) }}</span>
                <span class="account__status">{{ t(`hud.phases.${g.status}`) }}</span>
              </p>
              <p class="account__muted">
                {{ t('account.gameLine', { n: g.participants, players: g.participants }) }} ·
                {{ t('gallery.rounds') }}: {{ g.rounds }} · {{ t('stats.drawings', { n: g.drawings }) }}:
                {{ g.drawings }} · {{ t('stats.votes', { n: g.votes }) }}: {{ g.votes }}
              </p>
              <p v-if="g.winner" class="hand">👑 {{ g.winner }}</p>
              <NuxtLink v-if="g.rounds > 0" :to="`/g/${g.id}`" class="account__gallery hand">
                🖼️ {{ t('final.gallery') }}
              </NuxtLink>
            </UiCard>
          </li>
        </ul>
      </section>

      <section :aria-label="t('packs.title')">
        <h2 class="account__h2 hand">{{ t('packs.title') }}</h2>
        <ul v-if="ownPacks.length" class="account__packs" data-testid="my-packs">
          <li v-for="p in ownPacks" :key="p.id">
            <NuxtLink :to="`/packs/${p.id}`" class="account__pack">
              <strong>{{ p.name }}</strong>
              <span class="account__muted">{{ t('packs.count', { n: p.count }) }}</span>
            </NuxtLink>
          </li>
        </ul>
        <p v-else class="account__muted">{{ t('packs.none') }}</p>
        <NuxtLink to="/packs/new" class="account__new-pack hand" data-testid="new-pack">{{
          t('packs.new')
        }}</NuxtLink>
      </section>

      <UiSheet v-model:open="confirmDelete" :title="t('account.deleteTitle')">
        <p>{{ t('account.deleteText') }}</p>
        <div class="account__actions">
          <UiButton variant="danger" data-testid="confirm-delete" @click="deleteAccount">
            {{ t('account.deleteConfirm') }}
          </UiButton>
          <UiButton variant="ghost" @click="confirmDelete = false">{{ t('cropper.cancel') }}</UiButton>
        </div>
      </UiSheet>
    </template>

    <UiCard v-else taped class="account__card">
      <h1 class="account__title hand">{{ t('account.title') }}</h1>
      <p class="account__muted">{{ t('account.why') }}</p>
      <div class="account__tabs" role="group" :aria-label="t('account.title')">
        <button type="button" class="chip" :aria-pressed="mode === 'login'" @click="switchMode('login')">
          {{ t('account.login') }}
        </button>
        <button
          type="button"
          class="chip"
          :aria-pressed="mode === 'register'"
          @click="switchMode('register')"
        >
          {{ t('account.register') }}
        </button>
      </div>
      <form class="account__form" novalidate @submit.prevent="submit">
        <UiInput
          v-if="mode === 'register'"
          v-model="form.name"
          :label="t('account.name')"
          autocomplete="nickname"
          :maxlength="32"
          :error="errors.name"
          @focusout="touched.name = true"
        />
        <UiInput
          v-model="form.email"
          :label="t('account.email')"
          type="email"
          inputmode="email"
          autocomplete="email"
          :error="errors.email"
          @focusout="touched.email = true"
        />
        <UiInput
          v-model="form.password"
          :label="t('account.password')"
          type="password"
          :autocomplete="mode === 'register' ? 'new-password' : 'current-password'"
          :hint="mode === 'register' ? t('account.passwordHint', { n: PASSWORD_MIN }) : undefined"
          :error="errors.password"
          @focusout="touched.password = true"
        />
        <p v-if="serverError" class="account__error" role="alert">{{ serverError }}</p>
        <UiButton type="submit" size="lg" block :loading="busy">
          {{ mode === 'register' ? t('account.registerSubmit') : t('account.loginSubmit') }}
        </UiButton>
      </form>
    </UiCard>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.account {
  display: grid;
  gap: f.space(5);
  width: 100%;
  max-width: 44rem;
  margin-inline: auto;

  &__card {
    display: grid;
    gap: f.space(3);
    width: 100%;
    max-width: 28rem;
    margin-inline: auto;
  }

  &__title {
    margin: 0;
    font-size: f.font-size('3xl');
  }

  &__h2 {
    margin: 0 0 f.space(3);
    font-size: f.font-size('xl');
  }

  &__muted {
    margin: 0;
    color: f.c('text-muted');
  }

  &__head {
    display: grid;
    gap: f.space(2);
  }

  &__actions,
  &__tabs {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(3);
  }

  &__form {
    display: grid;
    gap: f.space(3);
  }

  &__error {
    margin: 0;
    color: f.c('accent');
  }

  &__games {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr));
    gap: f.space(4);
    padding: 0;
    margin: 0;
    list-style: none;
  }

  &__game {
    display: grid;
    gap: f.space(1);

    p {
      margin: 0;
    }
  }

  &__game-head {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
    align-items: baseline;

    strong {
      font-size: f.font-size('xl');
    }
  }

  &__status {
    margin-left: auto;
    font-size: f.font-size('sm');
  }

  &__gallery {
    font-size: f.font-size('lg');
    color: f.c('text');
  }
}

.chip {
  min-height: 2.5rem;
  padding: 0.2rem 0.9rem;
  font: inherit;
  color: f.c('text');
  cursor: pointer;
  background: f.c('surface');
  border: 1.5px dashed f.c('line');
  border-radius: 999px;

  &[aria-pressed='true'] {
    font-weight: 600;
    background: var(--marker-yellow);
    border-style: solid;
  }
}

.account__packs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
  gap: f.space(2);
  padding: 0;
  margin: 0 0 f.space(3);
  list-style: none;
}

.account__pack {
  display: grid;
  gap: 2px;
  padding: f.space(2) f.space(3);
  color: f.c('text');
  text-decoration: none;
  background: f.c('surface');
  border: 2px solid f.c('line');
  border-radius: f.radius('md');

  &:hover {
    border-color: var(--marker-yellow);
  }
}

.account__new-pack {
  font-size: f.font-size('lg');
}
</style>
