<script setup lang="ts">
useHead({ title: 'Styleguide · Doodle Duel' })

const markers = ['ink', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'brown']
const themeColors = [
  'bg',
  'surface',
  'surface-2',
  'text',
  'text-muted',
  'line',
  'accent',
  'accent-2',
  'highlight',
  'tape',
]

const nickname = ref('')
const nicknameError = computed(() =>
  nickname.value.length > 0 && nickname.value.trim().length < 2 ? 'At least 2 characters, please' : null,
)

// Looping demo timer for the pencil.
const total = 15_000
const remaining = ref(total)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  timer = setInterval(() => {
    remaining.value = remaining.value <= 0 ? total : remaining.value - 250
  }, 250)
})
onBeforeUnmount(() => clearInterval(timer))

const stampKey = ref(0)
const loading = ref(false)
function fakeLoad() {
  loading.value = true
  setTimeout(() => (loading.value = false), 1500)
}
</script>

<template>
  <div class="sg">
    <h1>Styleguide</h1>
    <p>
      The sketchbook design system: SCSS tokens → CSS custom properties → components. Toggle the theme in the
      header to see the <em>chalkboard</em> variant.
    </p>

    <section class="sg__section">
      <h2>Marker colours</h2>
      <ul class="sg__swatches">
        <li v-for="(m, i) in markers" :key="m">
          <UiCard padding="sm" :tilt="seededBetween(m, -3, 3)" :curl="false">
            <span class="sg__swatch" :style="{ background: `var(--marker-${m})` }" />
            <code>--marker-{{ m }}</code>
            <span class="visually-hidden">swatch {{ i + 1 }}</span>
          </UiCard>
        </li>
      </ul>
    </section>

    <section class="sg__section">
      <h2>Theme colours</h2>
      <ul class="sg__chips">
        <li v-for="c in themeColors" :key="c">
          <span class="sg__chip" :style="{ background: `var(--c-${c})` }" />
          <code>--c-{{ c }}</code>
        </li>
      </ul>
    </section>

    <section class="sg__section">
      <h2>Typography</h2>
      <p class="hand sg__hand">
        Caveat: hand-written headings &amp; labels (ĀāČčĒēĢģĪīĶķĻļŅņŠšŪūŽž, Кириллица)
      </p>
      <p>Nunito: readable UI text. The quick brown fox jumps over the lazy dog. 0123456789</p>
      <h1>Heading 1</h1>
      <h2>Heading 2</h2>
      <h3>Heading 3</h3>
    </section>

    <section class="sg__section">
      <h2>Buttons</h2>
      <div class="sg__row">
        <UiButton :seed="1">Primary</UiButton>
        <UiButton variant="secondary" :seed="2">Secondary</UiButton>
        <UiButton variant="ghost">Ghost</UiButton>
        <UiButton variant="danger" :seed="4">Danger</UiButton>
        <UiButton :seed="5" :loading="loading" @click="fakeLoad">Click to load</UiButton>
        <UiButton :seed="6" disabled>Disabled</UiButton>
      </div>
      <div class="sg__row">
        <UiButton size="sm" :seed="7">Small</UiButton>
        <UiButton size="lg" :seed="8">Large</UiButton>
      </div>
    </section>

    <section class="sg__section sg__grid">
      <div>
        <h2>Inputs</h2>
        <UiInput
          v-model="nickname"
          label="Your nickname"
          :maxlength="16"
          :error="nicknameError"
          hint="2–16 characters"
        />
      </div>
      <div>
        <h2>Pencil timer</h2>
        <UiPencilTimer :remaining-ms="remaining" :total-ms="total" />
        <p class="sg__note">Wears down with time; the last 5 seconds pulse.</p>
      </div>
    </section>

    <section class="sg__section">
      <h2>Cards, stickers &amp; stamps</h2>
      <div class="sg__cards">
        <UiCard taped :tilt="-1.5">
          <h3>Taped card</h3>
          <p>Hover me: the corner curls.</p>
        </UiCard>
        <UiCard :tilt="1.2">
          <h3>Stickers</h3>
          <div class="sg__row">
            <UiSticker>new!</UiSticker>
            <UiSticker color="var(--marker-teal)" :tilt="3">voter</UiSticker>
            <UiSticker color="var(--marker-pink)" :tilt="-2">spectator</UiSticker>
          </div>
        </UiCard>
        <UiCard :tilt="-0.6">
          <h3>Stamp</h3>
          <div class="sg__stamp">
            <UiStamp :key="stampKey">100%</UiStamp>
          </div>
          <UiButton size="sm" variant="secondary" :seed="9" @click="stampKey++">Stamp again</UiButton>
        </UiCard>
      </div>
    </section>

    <section class="sg__section">
      <h2>Host screen layout</h2>
      <p>
        The projector layout adapts to the aspect ratio of the host screen:
        <NuxtLink to="/styleguide/host">open the host layout demo</NuxtLink> and resize the window.
      </p>
    </section>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.sg {
  display: grid;
  gap: f.space(6);

  &__section {
    display: grid;
    gap: f.space(4);
  }

  h2 {
    margin: 0;
  }

  &__swatches {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: f.space(4);
    padding: 0;
    list-style: none;
  }

  &__swatch {
    display: block;
    height: 3.5rem;
    margin-bottom: f.space(2);
    border-radius: f.radius('blob');
  }

  &__chips {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(4);
    padding: 0;
    list-style: none;

    li {
      display: flex;
      gap: f.space(2);
      align-items: center;
    }
  }

  &__chip {
    width: 1.75rem;
    height: 1.75rem;
    border: 2px solid f.c('line');
    border-radius: 50%;
  }

  &__hand {
    font-size: f.font-size('xl');
  }

  &__row {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(4);
    align-items: center;
  }

  &__grid {
    grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
    gap: f.space(6);
  }

  &__cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: f.space(6);
    padding-top: f.space(4);
  }

  &__stamp {
    display: grid;
    place-items: center;
    min-height: 5rem;
  }

  &__note {
    font-size: f.font-size('sm');
    color: f.c('text-muted');
  }
}
</style>
