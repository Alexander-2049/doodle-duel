<script setup lang="ts">
import type { HealthResponse } from '#shared/schemas/health'
import { ROOM_CODE_REGEX, type CreateRoomResponse } from '#shared/schemas/room'

definePageMeta({ layout: 'app' })
const { t } = useI18n()
const { loggedIn, user } = useUserSession()
useHead({ title: () => t('home.pageTitle') })

const { data: health } = await useFetch<HealthResponse>('/api/health', { ignoreResponseError: true })

const creating = ref(false)
const createError = ref<string | null>(null)
async function createGame() {
  creating.value = true
  createError.value = null
  try {
    const { code } = await $fetch<CreateRoomResponse>('/api/rooms', { method: 'POST', body: {} })
    await navigateTo(`/r/${code}/host`)
  } catch {
    createError.value = t('home.createFailed')
    creating.value = false
  }
}

const code = ref('')
const normalized = computed(() => code.value.replace(/[\s-]/g, '').toUpperCase())
const codeError = computed(() =>
  normalized.value.length === 5 && !ROOM_CODE_REGEX.test(normalized.value) ? t('home.codeInvalid') : null,
)
async function join() {
  if (ROOM_CODE_REGEX.test(normalized.value)) await navigateTo(`/r/${normalized.value}`)
}
</script>

<template>
  <section class="home">
    <div class="home__hero">
      <h1 class="home__title">
        {{ t('home.title1') }} <span class="home__mark">{{ t('home.titleMark') }}</span><br />
        {{ t('home.title2') }}
      </h1>
      <p class="home__lead">
        {{ t('home.lead') }}
      </p>
    </div>

    <div class="home__cards">
      <UiCard taped :tilt="-1.2" class="home__card">
        <h2>{{ t('home.hostTitle') }}</h2>
        <p class="home__card-text">
          {{ t('home.hostText') }}
        </p>
        <UiButton size="lg" :seed="11" :loading="creating" @click="createGame">{{
          t('home.create')
        }}</UiButton>
        <p v-if="createError" class="home__error" role="alert">{{ createError }}</p>
        <NuxtLink to="/account" class="home__account" data-testid="account-link">{{
          loggedIn ? t('account.myGamesLink', { name: user?.name ?? '' }) : t('account.homeLink')
        }}</NuxtLink>
      </UiCard>

      <UiCard taped :tilt="1.4" class="home__card home__card--join">
        <h2>{{ t('home.joinTitle') }}</h2>
        <form class="home__join" @submit.prevent="join">
          <UiInput
            v-model="code"
            :label="t('home.roomCode')"
            :placeholder="t('home.roomCodeExample')"
            :maxlength="7"
            :error="codeError"
            autocomplete="off"
            code
          />
          <UiButton
            type="submit"
            size="lg"
            variant="secondary"
            :seed="12"
            :disabled="normalized.length !== 5"
          >
            {{ t('home.join') }}
          </UiButton>
        </form>
      </UiCard>
    </div>

    <p class="home__status" data-testid="health" :data-status="health?.status ?? 'unknown'">
      <span class="home__dot" :class="health?.status === 'ok' ? 'is-ok' : 'is-bad'" aria-hidden="true" />
      {{
        health?.status === 'ok'
          ? t('home.serverOk', { ms: health.database.latencyMs ?? '–' })
          : t('home.serverWaking')
      }}
    </p>
  </section>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

$title-size: f.font-size('3xl');

.home {
  --title-size: #{$title-size};

  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  gap: clamp(f.space(3), 3.5dvh, f.space(7));
  justify-content: space-evenly;
  padding-block: clamp(f.space(1), 2dvh, f.space(5));

  &__title {
    max-width: 18ch;
    margin: 0 0 clamp(f.space(2), 2dvh, f.space(4));

    // Never taller than ~6% of the screen per line, so the hero leaves room for the cards on a phone.
    font-size: min(var(--title-size), 5.2dvh);
  }

  &__mark {
    @include m.highlight;
  }

  &__lead {
    max-width: 46ch;
    margin: 0;
    font-size: f.font-size('lg');
    color: f.c('text-muted');

    // Phones in portrait: the cards matter more than the pitch.
    @media (width < 40rem) and (height < 52rem) {
      font-size: f.font-size('md');
    }

    @media (width < 40rem) and (height < 52rem) {
      display: none;
    }
  }

  &__cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
    gap: clamp(f.space(4), 4dvh, f.space(7));
  }

  &__card {
    display: grid;
    gap: clamp(f.space(2), 1.5dvh, f.space(3));
    align-content: start;

    h2,
    p {
      margin: 0;
    }

    // A phone joins far more often than it hosts: the join card comes first there.
    &--join {
      @media (width < 40rem) {
        order: -1;
      }

      // Short phones (iPhone SE / 13 with bars): the field's label says it already; the title stays for screen
      // readers, and its space goes to the reserved error line under the field.
      @media (width < 40rem) and (height < 42rem) {
        h2 {
          @include m.visually-hidden;
        }
      }
    }

    &-text {
      @media (height < 46rem) {
        display: none;
      }
    }

    // On a phone the host card is a single row: a title and the button.
    @media (width < 40rem) and (height < 52rem) {
      h2 {
        font-size: min(#{f.font-size('xl')}, 4.5dvh);
      }

      &:not(.home__card--join) {
        grid-template-columns: auto 1fr;
        align-items: center;

        :deep(.ui-button) {
          order: 1;
          white-space: nowrap;
        }

        // Title and button share the first row; the description, an error and the account link go below, full width.
        > :not(h2, .ui-button) {
          grid-column: 1 / -1;
          order: 2;
        }
      }
    }
  }

  &__join {
    display: grid;
    gap: clamp(f.space(2), 2dvh, f.space(4));
  }

  &__error {
    color: f.c('accent');
  }

  &__status {
    display: flex;
    margin: 0;

    // A projector-side detail; a phone needs the room for the cards.
    @media (width < 40rem) and (height < 52rem) {
      display: none;
    }

    gap: f.space(2);
    align-items: center;
    font-size: f.font-size('sm');
    color: f.c('text-muted');
  }

  &__dot {
    width: 0.6rem;
    height: 0.6rem;
    border-radius: 50%;

    &.is-ok {
      background: var(--marker-green);
      box-shadow: 0 0 0 0 var(--marker-green);
      animation: ping 2s infinite;
    }

    &.is-bad {
      background: var(--marker-orange);
    }
  }
}

@keyframes ping {
  70% {
    box-shadow: 0 0 0 6px transparent;
  }
}

.home__account {
  font-size: 0.9rem;
  color: inherit;

  // Short phones: the screen belongs to the two main actions; the 👤 icon in the header still leads to /account.
  @media (height <= 40rem) and (width <= 40rem) {
    display: none;
  }
}
</style>
