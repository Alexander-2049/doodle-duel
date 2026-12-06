<script setup lang="ts">
import type { HealthResponse } from '#shared/schemas/health'
import { ROOM_CODE_REGEX, type CreateRoomResponse } from '#shared/schemas/room'

useHead({ title: 'Doodle Duel · live drawing game' })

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
    createError.value = 'Could not create a game. Is the server up?'
    creating.value = false
  }
}

const code = ref('')
const normalized = computed(() => code.value.replace(/[\s-]/g, '').toUpperCase())
const codeError = computed(() =>
  normalized.value.length === 5 && !ROOM_CODE_REGEX.test(normalized.value)
    ? 'That does not look like a room code'
    : null,
)
async function join() {
  if (ROOM_CODE_REGEX.test(normalized.value)) await navigateTo(`/r/${normalized.value}`)
}
</script>

<template>
  <section class="home">
    <div class="home__hero">
      <h1 class="home__title">
        Draw it. <span class="home__mark">Duel it.</span><br />
        Watch the room vote.
      </h1>
      <p class="home__lead">
        A live drawing game for one big screen and everybody's phones. Create a game, put it on the projector,
        and let the room play on its own.
      </p>
    </div>

    <div class="home__cards">
      <UiCard taped :tilt="-1.2" class="home__card">
        <h2>Host a game</h2>
        <p>Open it on the projector or TV. You get a room code and a QR for everyone.</p>
        <UiButton size="lg" :seed="11" :loading="creating" @click="createGame">Create a game</UiButton>
        <p v-if="createError" class="home__error" role="alert">{{ createError }}</p>
      </UiCard>

      <UiCard taped :tilt="1.4" class="home__card">
        <h2>Join a game</h2>
        <form class="home__join" @submit.prevent="join">
          <UiInput
            v-model="code"
            label="Room code"
            placeholder="e.g. K7Q2M"
            :maxlength="7"
            :error="codeError"
            autocomplete="off"
          />
          <UiButton
            type="submit"
            size="lg"
            variant="secondary"
            :seed="12"
            :disabled="normalized.length !== 5"
          >
            Join
          </UiButton>
        </form>
      </UiCard>
    </div>

    <p class="home__status" data-testid="health" :data-status="health?.status ?? 'unknown'">
      <span class="home__dot" :class="health?.status === 'ok' ? 'is-ok' : 'is-bad'" aria-hidden="true" />
      {{
        health?.status === 'ok'
          ? `Server ok · MongoDB ${health.database.latencyMs} ms`
          : 'Server is waking up…'
      }}
    </p>
  </section>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.home {
  display: grid;
  gap: f.space(7);
  padding-block: f.space(5);

  &__title {
    max-width: 18ch;
    margin: 0 0 f.space(4);
    font-size: f.font-size('3xl');
  }

  &__mark {
    @include m.highlight;
  }

  &__lead {
    max-width: 46ch;
    font-size: f.font-size('lg');
    color: f.c('text-muted');
  }

  &__cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
    gap: f.space(7);
  }

  &__card {
    display: grid;
    gap: f.space(3);
    align-content: start;

    h2 {
      margin: 0;
    }
  }

  &__join {
    display: grid;
    gap: f.space(4);
  }

  &__error {
    color: f.c('accent');
  }

  &__status {
    display: flex;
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
</style>
