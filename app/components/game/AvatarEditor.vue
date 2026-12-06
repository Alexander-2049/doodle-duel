<script setup lang="ts">
import {
  AVATAR_ACCESSORIES,
  AVATAR_FACIAL_HAIR,
  AVATAR_HEADS,
  BACKGROUND_COLORS,
  CLOTHING_COLORS,
  SKIN_COLORS,
  type AvatarConfig,
  type AvatarMood,
} from '#shared/schemas/avatar'

/** Avatar editor: hair, extras, colours and an optional photo face, with an instant animated preview. */
const avatar = defineModel<AvatarConfig>({ required: true })
const emit = defineEmits<{ done: [] }>()

type Tab = 'hair' | 'extras' | 'colours' | 'photo'
const { t } = useI18n()
const tabs = computed((): { id: Tab; label: string }[] => [
  { id: 'hair', label: `💇 ${t('editor.hair')}` },
  { id: 'extras', label: `🕶️ ${t('editor.extras')}` },
  { id: 'colours', label: `🎨 ${t('editor.colours')}` },
  { id: 'photo', label: `📷 ${t('editor.photo')}` },
])
const tab = ref<Tab>('hair')

// The preview cycles through moods, so people see how the avatar reacts during the game.
const moods: AvatarMood[] = ['happy', 'ecstatic', 'shocked', 'focused', 'cheeky']
const moodIndex = ref(0)
let moodTimer: ReturnType<typeof setInterval> | undefined
onMounted(
  () => (moodTimer = setInterval(() => (moodIndex.value = (moodIndex.value + 1) % moods.length), 1600)),
)
onBeforeUnmount(() => clearInterval(moodTimer))

const pulse = ref(0)
function update(patch: Partial<AvatarConfig>) {
  avatar.value = { ...avatar.value, ...patch }
  pulse.value++
}
function shuffle() {
  update({ ...randomAvatar(), photoId: avatar.value.photoId ?? null })
}

const thumb = (patch: Partial<AvatarConfig>) => ({ ...avatar.value, photoId: null, ...patch })
const label = (s: string) => s.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase()

const tabRefs = ref<HTMLButtonElement[]>([])
function onTabKey(e: KeyboardEvent, i: number) {
  const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
  if (!dir) return
  const next = (i + dir + tabs.value.length) % tabs.value.length
  tab.value = tabs.value[next]!.id
  tabRefs.value[next]?.focus()
}
</script>

<template>
  <div class="editor">
    <div class="editor__preview">
      <span :key="pulse" class="editor__pop">
        <AvatarImage
          :avatar="avatar"
          :mood="moods[moodIndex]"
          size="clamp(4.5rem, 15dvh, 9rem)"
          :label="t('editor.preview')"
        />
      </span>
      <UiButton size="sm" variant="secondary" :seed="61" @click="shuffle"
        >🎲 {{ t('join.shuffle') }}</UiButton
      >
    </div>

    <div class="editor__tabs" role="tablist" :aria-label="t('editor.parts')">
      <button
        v-for="(tb, i) in tabs"
        :id="`tab-${tb.id}`"
        :key="tb.id"
        ref="tabRefs"
        type="button"
        role="tab"
        class="editor__tab"
        :class="{ 'is-active': tab === tb.id }"
        :aria-selected="tab === tb.id"
        :aria-controls="`panel-${tb.id}`"
        :tabindex="tab === tb.id ? 0 : -1"
        @click="tab = tb.id"
        @keydown="onTabKey($event, i)"
      >
        {{ tb.label }}
      </button>
    </div>

    <div :id="`panel-${tab}`" class="editor__panel" role="tabpanel" :aria-labelledby="`tab-${tab}`">
      <div v-if="tab === 'hair'" class="editor__grid" role="radiogroup" :aria-label="t('editor.hairGroup')">
        <button
          v-for="h in AVATAR_HEADS"
          :key="h"
          type="button"
          role="radio"
          class="editor__option"
          :aria-checked="avatar.head === h"
          :aria-label="label(h)"
          @click="update({ head: h })"
        >
          <AvatarImage :avatar="thumb({ head: h })" size="3.6rem" :idle="false" />
        </button>
      </div>

      <div v-else-if="tab === 'extras'" class="editor__extras">
        <h3 class="hand">{{ t('editor.accessoriesTitle') }}</h3>
        <div class="editor__grid" role="radiogroup" :aria-label="t('editor.accessories')">
          <button
            v-for="a in [null, ...AVATAR_ACCESSORIES]"
            :key="a ?? 'none'"
            type="button"
            role="radio"
            class="editor__option"
            :aria-checked="(avatar.accessories ?? null) === a"
            :aria-label="a ? label(a) : t('editor.noAccessories')"
            @click="update({ accessories: a })"
          >
            <AvatarImage :avatar="thumb({ accessories: a })" size="3.6rem" :idle="false" />
          </button>
        </div>
        <h3 class="hand">{{ t('editor.facialHairTitle') }}</h3>
        <div class="editor__grid" role="radiogroup" :aria-label="t('editor.facialHair')">
          <button
            v-for="fh in [null, ...AVATAR_FACIAL_HAIR]"
            :key="fh ?? 'none'"
            type="button"
            role="radio"
            class="editor__option"
            :aria-checked="(avatar.facialHair ?? null) === fh"
            :aria-label="fh ? label(fh) : t('editor.noFacialHair')"
            @click="update({ facialHair: fh })"
          >
            <AvatarImage :avatar="thumb({ facialHair: fh })" size="3.6rem" :idle="false" />
          </button>
        </div>
      </div>

      <div v-else-if="tab === 'colours'" class="editor__colours">
        <fieldset
          v-for="group in [
            { key: 'skinColor', title: t('editor.skin'), list: SKIN_COLORS },
            { key: 'clothingColor', title: t('editor.clothes'), list: CLOTHING_COLORS },
            { key: 'backgroundColor', title: t('editor.background'), list: BACKGROUND_COLORS },
          ] as const"
          :key="group.key"
          class="editor__swatches"
        >
          <legend class="hand">{{ group.title }}</legend>
          <button
            v-for="c in group.list"
            :key="c"
            type="button"
            class="editor__swatch"
            :class="{ 'is-active': avatar[group.key] === c }"
            :style="{ background: `#${c}` }"
            :aria-label="`${group.title} #${c}`"
            :aria-pressed="avatar[group.key] === c"
            @click="update({ [group.key]: c })"
          />
        </fieldset>
      </div>

      <div v-else class="editor__photo">
        <template v-if="avatar.photoId">
          <p>{{ t('editor.photoIsFace') }}</p>
          <UiButton variant="secondary" size="sm" @click="update({ photoId: null })">{{
            t('editor.removePhoto')
          }}</UiButton>
        </template>
        <PhotoCropper v-else @uploaded="update({ photoId: $event })" @cancel="tab = 'hair'" />
      </div>
    </div>

    <UiButton block size="lg" :seed="62" @click="emit('done')">{{ t('editor.done') }}</UiButton>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.editor {
  // Preview, tabs and the button keep their size; the option panel takes the rest of the sheet and is the only
  // part that scrolls (the "Looks good!" button is always visible, nothing else moves by a few pixels).
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: clamp(f.space(2), 1.8dvh, f.space(4));
  min-height: 0;

  > :not(.editor__panel) {
    flex: none;
  }

  &__preview {
    display: grid;
    gap: clamp(f.space(1), 1dvh, f.space(2));
    justify-items: center;
  }

  &__pop {
    display: inline-block;
    animation: pop f.duration('base') f.ease('bounce');

    @include m.reduced-motion {
      animation: none;
    }
  }

  &__tabs {
    display: flex;
    gap: f.space(1);
  }

  &__tab {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 2.75rem;
    padding: 0 f.space(1);
    white-space: nowrap;
    font: inherit;
    font-size: clamp(0.8rem, 3.7vw, 1rem);
    color: f.c('text');
    cursor: pointer;
    background: transparent;
    border: 2px dashed transparent;
    border-radius: f.radius('blob');

    &.is-active {
      color: #22252b;
      background: var(--marker-yellow);
      border-color: f.c('line');
      border-style: solid;
    }

    @include m.focus-ring;
  }

  &__panel {
    flex: 1 1 auto;
    min-height: 7rem;
    padding: 4px; // room for focus rings and the hover tilt, so they never cause a sideways scroll
    margin: -4px;
    overflow: hidden auto;
    overscroll-behavior: contain;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(4.2rem, 1fr));
    gap: f.space(2);
  }

  &__option {
    display: grid;
    place-items: center;
    padding: f.space(1);
    cursor: pointer;
    background: transparent;
    border: 2px solid transparent;
    border-radius: 0.6rem;
    transition: transform f.duration('fast') f.ease('bounce');

    &:hover {
      transform: rotate(-3deg) scale(1.05);
    }

    &[aria-checked='true'] {
      background: var(--marker-yellow);
      border-color: f.c('line');
    }

    @include m.focus-ring;
  }

  &__extras h3 {
    margin: f.space(2) 0;
    font-size: f.font-size('lg');
  }

  &__swatches {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(2);
    padding: 0;
    margin: 0 0 f.space(3);
    border: 0;

    legend {
      margin-bottom: f.space(1);
      font-size: f.font-size('lg');
    }
  }

  &__swatch {
    width: 2.75rem;
    height: 2.75rem;
    cursor: pointer;
    border: 2px solid f.c('line');
    border-radius: 46% 54% 50% 50% / 52% 48%;
    transition: transform f.duration('fast') f.ease('bounce');

    &.is-active {
      box-shadow:
        0 0 0 3px f.c('surface'),
        0 0 0 6px f.c('line');
      transform: scale(1.1) rotate(-6deg);
    }

    @include m.focus-ring;
  }

  &__photo {
    display: grid;
    gap: f.space(3);
    justify-items: center;
    text-align: center;
  }
}

@keyframes pop {
  40% {
    transform: scale(1.08) rotate(-3deg);
  }
}
</style>
