<script setup lang="ts">
import type { GalleryDrawing, Game } from '#shared/schemas/gallery'

/**
 * Gallery of one game (spec J4): drawings by round with stroke-by-stroke replay, filters by round and author
 * (kept in the URL, so a filtered view can be shared), numbers from aggregation pipelines, host moderation.
 */
const route = useRoute()
const router = useRouter()
const id = computed(() => String(route.params.id))
const { t, prompt: localizedPrompt, locale, errorText } = useI18n()

const { data: game, error, refresh: refreshGame } = await useFetch<Game>(() => `/api/games/${id.value}`)
useHead({ title: () => t('gallery.pageTitle', { code: game.value?.code ?? '' }) })

const round = computed(() => {
  const n = Number(route.query.round)
  return Number.isInteger(n) && n > 0 ? n : undefined
})
const author = computed(() => (typeof route.query.author === 'string' ? route.query.author : undefined))
const { data: drawings, status: loadStatus } = await useFetch<GalleryDrawing[]>(
  () => `/api/games/${id.value}/drawings`,
  { query: { round, author }, default: () => [] },
)

// Telephone games: the chains, with every drawing of the game (filters do not apply to chains). Fetched with the
// page (also on the server), so the chains render complete in the first frame.
const { data: allDrawings } = await useFetch<GalleryDrawing[]>(() => `/api/games/${id.value}/drawings`, {
  default: () => [],
  immediate: !!game.value?.chains.length,
  key: `chains-${id.value}`,
})
const drawingAt = (step: number, authorId: string) =>
  allDrawings.value.find((d) => d.round === step && d.participantId === authorId)

function setFilter(next: { round?: number; author?: string }) {
  const merged: Record<string, unknown> = { ...route.query, ...next }
  const query = Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined)) as Record<
    string,
    string
  >
  void router.replace({ query })
}

const players = computed(() => new Map((game.value?.players ?? []).map((p) => [p.id, p])))
const promptOf = (r: number) => localizedPrompt(game.value?.rounds.find((x) => x.round === r)?.prompt ?? '')
const nameOf = (pid: string) => players.value.get(pid)?.nickname ?? t('board.someone')
const date = computed(() =>
  game.value
    ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'long', timeStyle: 'short' }).format(
        game.value.createdAt,
      )
    : '',
)
const statsByPlayer = computed(
  () => new Map((game.value?.stats.perPlayer ?? []).map((p) => [p.participantId, p])),
)
const ranked = computed(() =>
  [...(game.value?.players ?? [])].sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname)),
)

// ---- Replay sheet ----------------------------------------------------------
const selected = ref<GalleryDrawing | null>(null)
const sheetOpen = computed({
  get: () => selected.value !== null,
  set: (v) => {
    if (!v) selected.value = null
  },
})
const replayKey = ref(0)
function openDrawing(d: GalleryDrawing) {
  selected.value = d
  replayKey.value++
}

// ---- Moderation (host only) ------------------------------------------------
const moderation = useModeration(id)
async function toggleHidden(d: GalleryDrawing) {
  const hidden = !d.hidden
  if (await moderation.setHidden(d.round, d.participantId, hidden)) {
    drawings.value = drawings.value.map((x) => (x === d ? { ...x, hidden } : x))
    if (selected.value === d) selected.value = { ...d, hidden }
    void refreshGame()
  }
}
</script>

<template>
  <div class="gallery">
    <UiCard v-if="error" taped class="gallery__missing">
      <h1>{{ t('gallery.notFound') }}</h1>
      <p>{{ errorText({ code: 'game_not_found', message: t('gallery.notFoundText') }) }}</p>
      <NuxtLink to="/">{{ t('room.backHome') }}</NuxtLink>
    </UiCard>

    <template v-else-if="game">
      <header class="gallery__head">
        <h1 class="gallery__title hand">{{ t('gallery.title') }}</h1>
        <p class="gallery__meta">
          {{ t('gallery.subtitle', { code: game.code, date }) }}
          · <NuxtLink to="/stats">{{ t('gallery.siteStats') }}</NuxtLink>
        </p>
        <p v-if="game.status !== 'finished'" class="gallery__running hand">{{ t('gallery.running') }}</p>
      </header>

      <section class="gallery__numbers" :aria-label="t('gallery.numbers')">
        <UiCard
          v-for="(n, key) in {
            drawings: game.stats.drawings,
            votes: game.stats.votes,
            strokes: game.stats.strokes,
          }"
          :key="key"
          padding="sm"
          class="gallery__number"
          :tilt="key === 'votes' ? 1.5 : -1"
        >
          <strong>{{ n }}</strong>
          <span class="hand">{{ t(`gallery.stat.${key}`, { n }) }}</span>
        </UiCard>
        <UiCard
          v-if="game.stats.closestDuel"
          padding="sm"
          class="gallery__number gallery__closest"
          :tilt="0.8"
        >
          <strong>{{ game.stats.closestDuel.votesA }} : {{ game.stats.closestDuel.votesB }}</strong>
          <span class="hand">{{ t('gallery.closest') }}</span>
          <button
            type="button"
            class="gallery__step"
            @click="setFilter({ round: game.stats.closestDuel.round, author: undefined })"
          >
            {{
              t('gallery.closestText', {
                a: nameOf(game.stats.closestDuel.a),
                b: nameOf(game.stats.closestDuel.b),
                round: game.stats.closestDuel.round,
              })
            }}
          </button>
        </UiCard>
      </section>

      <div class="gallery__tables">
        <section class="gallery__table-wrap">
          <h2 class="gallery__h2 hand">{{ t('gallery.rounds') }}</h2>
          <table class="gallery__table" data-testid="rounds-table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">{{ t('gallery.prompt') }}</th>
                <th scope="col" class="num">{{ t('gallery.stat.drawings', { n: 2 }) }}</th>
                <th scope="col" class="num">{{ t('gallery.stat.votes', { n: 2 }) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="r in game.stats.perRound"
                :key="r.round"
                :class="{ 'is-current': round === r.round }"
              >
                <td>{{ r.round }}</td>
                <td>
                  <button
                    type="button"
                    class="gallery__step"
                    :aria-pressed="round === r.round"
                    @click="setFilter({ round: round === r.round ? undefined : r.round })"
                  >
                    {{ promptOf(r.round) }}
                  </button>
                </td>
                <td class="num">{{ r.drawings }}</td>
                <td class="num">{{ r.votes }}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="gallery__table-wrap">
          <h2 class="gallery__h2 hand">{{ t('gallery.players') }}</h2>
          <table class="gallery__table" data-testid="players-table">
            <thead>
              <tr>
                <th scope="col">{{ t('gallery.player') }}</th>
                <th scope="col" class="num">{{ t('gallery.points') }}</th>
                <th scope="col" class="num">{{ t('gallery.winsCol') }}</th>
                <th scope="col" class="num">{{ t('gallery.judgedCol') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in ranked" :key="p.id" :class="{ 'is-current': author === p.id }">
                <td>
                  <button
                    type="button"
                    class="gallery__link gallery__who"
                    :aria-pressed="author === p.id"
                    @click="setFilter({ author: author === p.id ? undefined : p.id })"
                  >
                    <AvatarImage :avatar="p.avatar" size="1.8rem" :idle="false" />
                    {{ p.nickname }}
                  </button>
                </td>
                <td class="num">{{ p.score }}</td>
                <td class="num">{{ statsByPlayer.get(p.id)?.wins ?? 0 }}</td>
                <td class="num">{{ statsByPlayer.get(p.id)?.judged ?? 0 }}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>

      <nav class="gallery__filters" :aria-label="t('gallery.filters')">
        <div
          v-if="game.rounds.length"
          class="gallery__chips"
          role="group"
          :aria-label="t('gallery.filterRound')"
        >
          <button
            type="button"
            class="chip"
            :aria-pressed="round === undefined"
            @click="setFilter({ round: undefined })"
          >
            {{ t('gallery.allRounds') }}
          </button>
          <button
            v-for="r in game.rounds"
            :key="r.round"
            type="button"
            class="chip"
            :aria-pressed="round === r.round"
            :title="promptOf(r.round)"
            @click="setFilter({ round: r.round })"
          >
            {{ t('gallery.roundN', { round: r.round }) }}
          </button>
        </div>
        <button v-if="author" type="button" class="chip is-on" @click="setFilter({ author: undefined })">
          {{ nameOf(author) }} ✕
        </button>
      </nav>

      <section v-if="game.chains.length" class="gallery__chains" data-testid="gallery-chains">
        <h2 class="gallery__h2 hand">{{ t('gallery.chains') }}</h2>
        <ol class="gallery__chain-list">
          <li v-for="c in game.chains" :key="c.id" class="gallery__chain">
            <p class="gallery__chain-title hand">
              {{ t('tel.chainOf', { n: c.id + 1, total: game.chains.length }) }}
            </p>
            <ol class="gallery__steps">
              <li class="gallery__step gallery__step--prompt">
                <span class="hand">{{ t('tel.secretPrompt') }}</span>
                <strong>{{ localizedPrompt(c.prompt) }}</strong>
              </li>
              <li v-for="e in c.entries" :key="e.step" class="gallery__step">
                <button
                  v-if="e.kind === 'draw' && drawingAt(e.step, e.authorId)"
                  type="button"
                  class="gallery__open"
                  :aria-label="t('tel.drawingBy', { name: nameOf(e.authorId) })"
                  @click="openDrawing(drawingAt(e.step, e.authorId)!)"
                >
                  <DrawingReplay :strokes="drawingAt(e.step, e.authorId)!.strokes" />
                </button>
                <span v-else-if="e.kind === 'draw'" class="gallery__nothing">{{
                  t('tel.nothingDrawn')
                }}</span>
                <strong v-else class="hand">“{{ e.text ?? t('tel.noGuess') }}”</strong>
                <span class="gallery__by">
                  {{ nameOf(e.authorId) }}<template v-if="e.likes"> · ❤️ {{ e.likes }}</template>
                </span>
              </li>
            </ol>
          </li>
        </ol>
      </section>

      <p v-if="round" class="gallery__prompt hand">{{ promptOf(round) }}</p>

      <p v-if="loadStatus === 'pending' && drawings.length === 0" class="gallery__empty hand">
        {{ t('room.loading') }}
      </p>
      <p v-else-if="drawings.length === 0" class="gallery__empty hand">{{ t('gallery.empty') }}</p>
      <TransitionGroup v-else tag="ul" name="gallery" class="gallery__grid" data-testid="gallery-grid">
        <li
          v-for="(d, i) in drawings"
          :key="`${d.round}:${d.participantId}`"
          class="gallery__item"
          :class="{ 'is-hidden': d.hidden }"
          :style="{
            '--tilt': `${seededBetween(d.participantId + d.round, -2, 2)}deg`,
            '--i': Math.min(i, 12),
          }"
        >
          <button
            type="button"
            class="gallery__open"
            :aria-label="t('gallery.open', { name: nameOf(d.participantId), round: d.round })"
            @click="openDrawing(d)"
          >
            <DrawingReplay
              :strokes="d.strokes"
              :label="t('results.drawingOf', { name: nameOf(d.participantId) })"
            />
            <span v-if="d.hidden" class="hidden-note hand">🙈 {{ t('moderation.hidden') }}</span>
          </button>
          <div class="gallery__caption">
            <AvatarImage
              v-if="players.get(d.participantId)"
              :avatar="players.get(d.participantId)!.avatar"
              size="1.9rem"
              :idle="false"
            />
            <span class="gallery__name hand">{{ nameOf(d.participantId) }}</span>
            <span v-if="!round" class="gallery__round">#{{ d.round }}</span>
            <span v-if="d.wins > 0" class="gallery__wins">🏆 {{ t('results.wins', { n: d.wins }) }}</span>
          </div>
        </li>
      </TransitionGroup>

      <UiSheet v-model:open="sheetOpen" :title="selected ? promptOf(selected.round) : ''">
        <div v-if="selected" class="replay" data-testid="replay">
          <p class="replay__by hand">
            {{ t('results.drawingOf', { name: nameOf(selected.participantId) }) }} ·
            {{ t('gallery.roundN', { round: selected.round }) }}
          </p>
          <div class="replay__paper" :class="{ 'is-hidden': selected.hidden }">
            <DrawingReplay :key="replayKey" :strokes="selected.strokes" replay :duration-ms="4000" />
          </div>
          <p v-if="selected.hidden" class="replay__note">{{ t('gallery.hiddenNote') }}</p>
          <div class="replay__actions">
            <UiButton variant="secondary" @click="replayKey++">{{ t('gallery.replay') }}</UiButton>
            <UiButton
              v-if="game.isHost"
              variant="ghost"
              :loading="moderation.busy.value.size > 0"
              data-testid="gallery-moderate"
              @click="toggleHidden(selected)"
            >
              {{ selected.hidden ? t('gallery.showAgain') : t('gallery.hideIt') }}
            </UiButton>
          </div>
          <p v-if="moderation.failed.value" class="replay__note" role="alert">{{ t('moderation.failed') }}</p>
        </div>
      </UiSheet>
    </template>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.gallery {
  display: grid;
  gap: f.space(5);
  width: 100%;
  max-width: 72rem;
  margin-inline: auto;

  &__title {
    margin: 0;
    font-size: f.font-size('3xl');
  }

  &__meta,
  &__running {
    margin: 0;
    color: f.c('text-muted');
  }

  &__numbers {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    gap: f.space(3);
    align-items: start;
  }

  &__number {
    display: grid;
    gap: f.space(1);
    justify-items: start;

    strong {
      font-size: f.font-size('2xl');
      font-variant-numeric: tabular-nums;
    }

    span {
      font-size: f.font-size('lg');
    }
  }

  &__closest {
    grid-column: span 2;

    @media (width < 30rem) {
      grid-column: auto;
    }
  }

  &__tables {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
    gap: f.space(5);
  }

  &__table-wrap {
    min-width: 0;
    overflow-x: auto;
  }

  &__h2 {
    margin: 0 0 f.space(2);
    font-size: f.font-size('xl');
  }

  &__table {
    width: 100%;
    border-collapse: collapse;

    th,
    td {
      padding: 0.35rem 0.5rem;
      text-align: left;
      border-bottom: 1px dashed color-mix(in srgb, f.c('line') 35%, transparent);
    }

    th {
      font-size: f.font-size('sm');
      font-weight: 600;
      color: f.c('text-muted');
    }

    .num {
      font-variant-numeric: tabular-nums;
      text-align: right;
    }

    tr.is-current td {
      background: f.c('highlight');
    }
  }

  &__link {
    padding: 0;
    font: inherit;
    color: inherit;
    text-align: left;
    text-decoration: underline dotted;
    text-underline-offset: 3px;
    cursor: pointer;
    background: none;
    border: 0;
  }

  &__who {
    display: inline-flex;
    gap: 0.4rem;
    align-items: center;
    text-decoration: none;
  }

  &__filters {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(2);
    align-items: center;
    justify-content: space-between;
  }

  &__chips {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(2);
  }

  &__prompt {
    margin: 0;
    font-size: f.font-size('2xl');
    text-align: center;
  }

  &__empty {
    margin: f.space(6) 0;
    font-size: f.font-size('xl');
    color: f.c('text-muted');
    text-align: center;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 9.5rem), 1fr));
    gap: f.space(5);
    padding: 0;
    margin: 0;
    list-style: none;
  }

  &__item {
    display: grid;
    gap: f.space(1);
    transform: rotate(var(--tilt));
    transition: transform f.duration('base') f.ease('bounce');

    &:hover,
    &:focus-within {
      transform: rotate(0deg) scale(1.03);
    }
  }

  &__open {
    position: relative;
    display: block;
    width: 100%;
    padding: 6px;
    cursor: zoom-in;
    background: #fffdf8;
    border: 0;
    box-shadow: 0 10px 20px -12px f.c('shadow');

    @include m.tape(-3deg, 3.5rem);
  }

  &__caption {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }

  &__name {
    font-size: f.font-size('lg');
  }

  &__round,
  &__wins {
    font-size: f.font-size('sm');
    color: f.c('text-muted');
  }

  &__wins {
    margin-left: auto;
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

  &[aria-pressed='true'],
  &.is-on {
    font-weight: 600;
    background: var(--marker-yellow);
    border-style: solid;
  }
}

.replay {
  display: grid;
  gap: f.space(3);

  &__by {
    margin: 0;
    font-size: f.font-size('lg');
  }

  &__paper {
    position: relative;
    width: min(100%, 60dvh);
    padding: 6px;
    margin-inline: auto;
    background: #fffdf8;
    box-shadow: 0 10px 20px -12px f.c('shadow');
  }

  &__note {
    margin: 0;
    color: f.c('text-muted');
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(3);
    justify-content: center;
  }
}

.is-hidden :deep(canvas) {
  filter: blur(10px) grayscale(1);
  opacity: 0.4;
}

.hidden-note {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 1.2rem;
  color: #5d6068;
  pointer-events: none;
}

.gallery-enter-active {
  transition:
    opacity f.duration('slow'),
    transform f.duration('slow') f.ease('bounce');
  transition-delay: calc(var(--i) * 40ms);
}

.gallery-enter-from {
  opacity: 0;
  transform: translateY(12px) rotate(var(--tilt));
}

.gallery-leave-active {
  display: none;
}

@media (prefers-reduced-motion: reduce) {
  .gallery-enter-active,
  .gallery__item {
    transition: none;
  }
}

.gallery__chains {
  display: grid;
  gap: f.space(3);
  margin-block: f.space(4);
}

.gallery__chain-list,
.gallery__steps {
  padding: 0;
  margin: 0;
  list-style: none;
}

.gallery__chain-list {
  display: grid;
  gap: f.space(4);
}

.gallery__chain-title {
  margin: 0 0 f.space(1);
}

.gallery__steps {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
  gap: f.space(2);
}

.gallery__step {
  display: grid;
  gap: f.space(1);
  align-content: start;
  padding: f.space(2);
  overflow-wrap: anywhere;
  background: f.c('surface');
  border: 2px solid f.c('line');
  border-radius: f.radius('md');

  &--prompt {
    color: #22252b;
    background: var(--marker-yellow);
  }
}

.gallery__by,
.gallery__nothing {
  font-size: f.font-size('sm');
}
</style>
