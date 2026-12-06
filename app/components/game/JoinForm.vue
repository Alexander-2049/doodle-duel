<script setup lang="ts">
import { NicknameSchema, type ParticipantRole, type PublicParticipant } from '#shared/schemas/room'

const props = defineProps<{ code: string }>()
const emit = defineEmits<{ joined: [participant: PublicParticipant] }>()

const { load, save } = useProfile()
const initial = load()
const nickname = ref(initial.nickname)
const role = ref<ParticipantRole>(initial.role)
const avatar = ref(initial.avatar)
const submitting = ref(false)
const serverError = ref<string | null>(null)
const touched = ref(false)

const { t, errorText } = useI18n()
const nicknameError = computed(() => {
  if (!touched.value && !nickname.value) return null
  const r = NicknameSchema.safeParse(nickname.value)
  if (r.success) return null
  return r.error.issues[0]?.code === 'too_big' ? t('join.nicknameLong') : t('join.nicknameShort')
})

const roles = computed((): { value: ParticipantRole; title: string; text: string; icon: string }[] => [
  { value: 'player', title: t('join.playTitle'), text: t('join.playText'), icon: '✏️' },
  { value: 'voter', title: t('join.voteTitle'), text: t('join.voteText'), icon: '🗳️' },
  { value: 'spectator', title: t('join.watchTitle'), text: t('join.watchText'), icon: '👀' },
])

const editing = ref(false)
const rerollSpin = ref(0)
function reroll() {
  avatar.value = { ...randomAvatar(), photoId: avatar.value.photoId ?? null }
  rerollSpin.value++
}

async function submit() {
  touched.value = true
  serverError.value = null
  if (nicknameError.value || !nickname.value) return
  submitting.value = true
  try {
    const participant = await $fetch<PublicParticipant>(`/api/rooms/${props.code}/join`, {
      method: 'POST',
      body: { nickname: nickname.value, role: role.value, avatar: avatar.value },
    })
    save({ nickname: nickname.value, role: role.value, avatar: avatar.value })
    emit('joined', participant)
  } catch (err) {
    const data = (err as { data?: { message?: string; data?: { code?: string } } }).data
    serverError.value = data?.message
      ? errorText({ code: data.data?.code, message: data.message })
      : t('join.failed')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <form class="join-form" novalidate @submit.prevent="submit">
    <div class="join-form__avatar">
      <button
        type="button"
        class="join-form__avatar-btn"
        :aria-label="t('join.customise')"
        @click="editing = true"
      >
        <AvatarImage :avatar="avatar" size="clamp(4.5rem, 15dvh, 7.5rem)" mood="happy" />
        <span class="join-form__edit-badge" aria-hidden="true">✏️</span>
      </button>
      <div class="join-form__avatar-actions">
        <UiButton
          size="sm"
          variant="secondary"
          :seed="31"
          :aria-label="t('join.randomAvatar')"
          @click="reroll"
        >
          <span
            class="join-form__dice"
            :style="{ transform: `rotate(${rerollSpin * 360}deg)` }"
            aria-hidden="true"
            >🎲</span
          >
          {{ t('join.shuffle') }}
        </UiButton>
        <UiButton size="sm" variant="ghost" @click="editing = true">{{ t('join.customiseShort') }}</UiButton>
      </div>
      <UiSheet v-model:open="editing" :title="t('join.yourAvatar')">
        <AvatarEditor v-model="avatar" @done="editing = false" />
      </UiSheet>
    </div>

    <UiInput
      v-model="nickname"
      :label="t('join.nickname')"
      :maxlength="16"
      autocomplete="nickname"
      :error="nicknameError"
      :hint="t('join.nicknameHint')"
      @focusout="touched = true"
    />

    <fieldset class="join-form__roles">
      <legend class="hand">{{ t('join.iWant') }}</legend>
      <label
        v-for="r in roles"
        :key="r.value"
        class="join-form__role"
        :class="{ 'is-selected': role === r.value }"
      >
        <input v-model="role" type="radio" name="role" :value="r.value" class="visually-hidden" />
        <span class="join-form__role-icon" aria-hidden="true">{{ r.icon }}</span>
        <span class="hand join-form__role-title">{{ r.title }}</span>
        <span class="join-form__role-text">{{ r.text }}</span>
      </label>
    </fieldset>

    <Transition name="shake">
      <p v-if="serverError" :key="serverError" class="join-form__error" role="alert">{{ serverError }}</p>
    </Transition>

    <UiButton type="submit" size="lg" block :loading="submitting" :seed="32">{{ t('join.submit') }}</UiButton>
  </form>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.join-form {
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  gap: clamp(f.space(2), 2.4dvh, f.space(5));
  justify-content: space-between;

  &__avatar {
    display: flex;
    flex-direction: column;
    gap: clamp(f.space(1), 1.2dvh, f.space(3));
    align-items: center;
  }

  &__avatar-btn {
    position: relative;
    padding: 0;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 50%;
    transition: transform f.duration('fast') f.ease('bounce');

    &:hover {
      transform: rotate(-4deg) scale(1.03);
    }

    &:focus-visible {
      outline: 3px dashed f.c('focus');
      outline-offset: 4px;
    }
  }

  &__edit-badge {
    position: absolute;
    right: 0;
    bottom: 0.2rem;
    display: grid;
    place-items: center;
    width: 2.2rem;
    height: 2.2rem;
    background: f.c('surface');
    border: 2px solid f.c('line');
    border-radius: 50%;
  }

  &__avatar-actions {
    display: flex;
    gap: f.space(2);
  }

  &__dice {
    display: inline-block;
    transition: transform f.duration('slow') f.ease('bounce');
  }

  &__roles {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: f.space(2);
    padding: 0;
    margin: 0;
    border: 0;

    legend {
      margin-bottom: f.space(2);
      font-size: f.font-size('lg');
    }
  }

  &__role {
    display: grid;
    justify-items: center;
    padding: clamp(f.space(1), 1.4dvh, f.space(3)) f.space(1);
    text-align: center;
    cursor: pointer;
    background: f.c('surface');
    border: 2px dashed f.c('line');
    border-radius: f.radius('blob');
    transition:
      transform f.duration('fast') f.ease('bounce'),
      background-color f.duration('fast') f.ease('standard');

    &.is-selected {
      background: var(--marker-yellow);
      border-style: solid;
      transform: rotate(-2deg) scale(1.04);
      color: #22252b;
    }

    &:has(input:focus-visible) {
      outline: 3px dashed f.c('focus');
      outline-offset: 3px;
    }
  }

  &__role-icon {
    font-size: 1.6rem;
  }

  &__role-title {
    font-size: f.font-size('lg');
  }

  &__role-text {
    font-size: f.font-size('xs');
    opacity: 0.8;
  }

  // Very short screens (small phone with both browser bars): the hint is the first thing to go.
  @media (height < 36rem) {
    :deep(.ui-input__hint),
    .join-form__role-text {
      display: none;
    }
  }

  &__error {
    margin: 0;
    color: f.c('accent');
    text-align: center;
  }
}

.shake-enter-active {
  animation: shake f.duration('slow') f.ease('standard');
}

@keyframes shake {
  20%,
  60% {
    transform: translateX(-6px);
  }

  40%,
  80% {
    transform: translateX(6px);
  }
}
</style>
