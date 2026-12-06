<script setup lang="ts">
import { gsap } from 'gsap'
import type { LeaderRow } from '#shared/schemas/game'
import type { PublicParticipant } from '#shared/schemas/room'

/**
 * Animated leaderboard. Rows first appear in the previous order, then glide to the new one (FLIP),
 * scores count up and "+N" chips pop. Rare events decorate rows:
 * - dethroned: the crown slips off the old leader, flies along an arc and lands on the new one;
 * - tie for first: both leaders wear a crown and get a "tie!" sticker;
 * - comeback: the row gets speed lines and a "COMEBACK!" stamp.
 */
const props = withDefaults(
  defineProps<{
    rows: LeaderRow[]
    participants: PublicParticipant[]
    dethroned?: { from: string; to: string } | null
    comebacks?: string[]
    tie?: string[]
    maxRows?: number
    /** Skip the "previous order first" step (e.g. on reload). */
    instant?: boolean
  }>(),
  { dethroned: null, comebacks: () => [], tie: () => [], maxRows: 8, instant: false },
)
const emit = defineEmits<{ settled: [] }>()

const reduced = useReducedMotion()
const root = ref<HTMLElement | null>(null)
const byId = computed(() => new Map(props.participants.map((p) => [p.id, p])))

/** Phase 1: previous order and scores; phase 2: final order with counted-up scores. */
const settled = ref(props.instant)
const order = computed(() => {
  const rows = [...props.rows]
  if (!settled.value) {
    rows.sort((a, b) => (a.prevRank ?? 999) - (b.prevRank ?? 999) || b.score - b.delta - (a.score - a.delta))
  }
  return rows.slice(0, visibleRows.value)
})

/** As many rows as fit the space the screen gives the leaderboard (never more than maxRows). */
const fit = ref(props.maxRows)
const visibleRows = computed(() => Math.max(1, Math.min(props.maxRows, fit.value)))
const hidden = computed(() => Math.max(0, props.rows.length - visibleRows.value))
let fitObserver: ResizeObserver | undefined
function measure() {
  const el = root.value
  const row = el?.querySelector<HTMLElement>('.lb__row')
  if (!el || !row) return
  const gap = 8
  const more = props.rows.length > 1 ? 32 : 0 // room for the "+ N more" line
  const rows = Math.floor((el.clientHeight - more + gap) / (row.offsetHeight + gap))
  if (rows > 0 && rows !== fit.value) fit.value = rows
}
onMounted(() => {
  fitObserver = new ResizeObserver(measure)
  if (root.value) fitObserver.observe(root.value)
  nextTick(measure)
})
onBeforeUnmount(() => fitObserver?.disconnect())

const shownScore = reactive<Record<string, number>>({})
const crowned = ref<Set<string>>(new Set())
const showEvents = ref(props.instant)

function initialCrowns() {
  // Before the reorder the old leader wears the crown (if there was one).
  const leader = props.dethroned?.from
  crowned.value = new Set(
    leader
      ? [leader]
      : props.rows.filter((r) => r.rank === 1 && r.score > 0 && r.prevRank === 1).map((r) => r.participantId),
  )
}
function finalCrowns() {
  crowned.value = new Set(props.rows.filter((r) => r.rank === 1 && r.score > 0).map((r) => r.participantId))
}

let timeline: gsap.core.Timeline | null = null

async function flyCrown(from: string, to: string) {
  const el = root.value
  const a = el?.querySelector<HTMLElement>(`[data-row="${from}"] .lb__crown-slot`)
  const b = el?.querySelector<HTMLElement>(`[data-row="${to}"] .lb__crown-slot`)
  if (!el || !a || !b) return finalCrowns()
  const ra = a.getBoundingClientRect()
  const rb = b.getBoundingClientRect()
  const crown = document.createElement('span')
  crown.textContent = '👑'
  crown.className = 'lb-flying-crown'
  crown.setAttribute('aria-hidden', 'true')
  Object.assign(crown.style, {
    left: `${ra.left}px`,
    top: `${ra.top}px`,
    width: `${ra.width}px`,
    height: `${ra.height}px`,
  })
  document.body.append(crown)
  crowned.value = new Set() // the crown left the old leader
  const dx = rb.left - ra.left
  const dy = rb.top - ra.top
  // The arc peaks above both rows but never leaves the screen.
  const peak = Math.max(8, Math.min(ra.top, rb.top) - 90) - ra.top
  await new Promise<void>((resolve) => {
    gsap
      .timeline({ onComplete: resolve })
      .to(crown, { rotation: -35, y: 10, duration: 0.35, ease: 'power2.in' }) // slips off
      .to(crown, {
        x: dx / 2 + 60,
        y: peak,
        rotation: 200,
        scale: 2.2,
        duration: 0.7,
        ease: 'power2.out',
      })
      .to(crown, { x: dx, y: dy, rotation: 360, scale: 1, duration: 0.55, ease: 'bounce.out' })
  })
  crown.remove()
  finalCrowns()
}

async function play() {
  for (const r of props.rows) shownScore[r.participantId] = props.instant ? r.score : r.score - r.delta
  if (props.instant || reduced.value) {
    settled.value = true
    for (const r of props.rows) shownScore[r.participantId] = r.score
    finalCrowns()
    showEvents.value = true
    emit('settled')
    return
  }
  initialCrowns()
  await new Promise((r) => setTimeout(r, 900))
  // Scores count up, then rows move.
  const counter = Object.fromEntries(props.rows.map((r) => [r.participantId, r.score - r.delta]))
  timeline = gsap.timeline()
  timeline.to(counter, {
    ...Object.fromEntries(props.rows.map((r) => [r.participantId, r.score])),
    duration: 1,
    ease: 'power1.out',
    onUpdate: () => {
      for (const id of Object.keys(counter)) shownScore[id] = Math.round(counter[id]!)
    },
  })
  await timeline.then()
  settled.value = true
  await new Promise((r) => setTimeout(r, 750)) // FLIP move duration
  if (props.dethroned) await flyCrown(props.dethroned.from, props.dethroned.to)
  else finalCrowns()
  showEvents.value = true
  emit('settled')
}

onMounted(play)
onBeforeUnmount(() => timeline?.kill())

const moodOf = (id: string) => {
  if (props.dethroned?.from === id && showEvents.value) return 'shocked' as const
  if (crowned.value.has(id)) return 'ecstatic' as const
  const row = props.rows.find((r) => r.participantId === id)
  return row && row.delta > 0 ? ('happy' as const) : ('neutral' as const)
}
const { t } = useI18n()
</script>

<template>
  <div ref="root" class="lb" data-testid="leaderboard">
    <TransitionGroup tag="ol" name="lb" class="lb__list">
      <li
        v-for="row in order"
        :key="row.participantId"
        :data-row="row.participantId"
        class="lb__row"
        :class="{
          'is-leader': crowned.has(row.participantId),
          'is-comeback': showEvents && comebacks.includes(row.participantId),
        }"
        :aria-label="
          t('board.row', {
            place: settled ? row.rank : (row.prevRank ?? '–'),
            name: byId.get(row.participantId)?.nickname ?? '?',
            n: row.score,
          })
        "
      >
        <span class="lb__rank hand">{{ settled ? row.rank : (row.prevRank ?? '–') }}</span>
        <span class="lb__who">
          <span class="lb__crown-slot" aria-hidden="true">
            <Transition name="crown"
              ><span v-if="crowned.has(row.participantId)" class="lb__crown">👑</span></Transition
            >
          </span>
          <AvatarImage
            v-if="byId.get(row.participantId)"
            :avatar="byId.get(row.participantId)!.avatar"
            :mood="moodOf(row.participantId)"
            size="1.7em"
          />
          <span class="lb__name hand">{{ byId.get(row.participantId)?.nickname ?? t('board.someone') }}</span>
          <UiStamp v-if="showEvents && comebacks.includes(row.participantId)" class="lb__stamp" :tilt="-8">{{
            t('board.comeback')
          }}</UiStamp>
          <UiStamp
            v-if="showEvents && tie.includes(row.participantId)"
            class="lb__stamp"
            color="var(--marker-blue)"
            :tilt="6"
            >{{ t('board.tie') }}</UiStamp
          >
        </span>
        <span class="lb__score">
          <Transition name="chip">
            <span v-if="row.delta > 0 && !settled" class="lb__delta">+{{ row.delta }}</span>
          </Transition>
          <strong>{{ shownScore[row.participantId] ?? row.score }}</strong>
        </span>
      </li>
    </TransitionGroup>
    <p v-if="hidden" class="lb__more">{{ t('board.more', { n: hidden }) }}</p>
  </div>
</template>

<style lang="scss">
@use 'functions' as f;

// The flying crown lives in <body> (outside the scoped tree) for the length of the animation.
.lb-flying-crown {
  position: fixed;
  z-index: f.z('celebration');
  display: grid;
  place-items: center;
  font-size: clamp(1.4rem, 3.5vmin, 2.4rem);
  pointer-events: none;
}
</style>

<style scoped lang="scss">
@use 'functions' as f;

.lb {
  height: 100%;
  overflow: hidden;
  container-type: inline-size;

  &__list {
    position: relative;
    display: grid;
    gap: f.space(2);
    padding: 0;
    margin: 0;
    list-style: none;
  }

  &__row {
    position: relative;
    display: grid;
    grid-template-columns: 2.2em minmax(0, 1fr) auto;
    gap: f.space(3);
    align-items: center;
    padding: f.space(1) f.space(3);
    font-size: clamp(1rem, 5.4cqi, 2rem);
    background: f.c('surface');
    border: 2px solid f.c('line');
    border-radius: f.radius('blob');
    box-shadow: 0 8px 16px -12px f.c('shadow');

    &.is-leader {
      background: color-mix(in srgb, var(--marker-yellow) 30%, transparent);
    }

    &.is-comeback::before {
      // speed lines
      position: absolute;
      inset: 15% auto 15% -2.5em;
      width: 2.2em;
      content: '';
      background: repeating-linear-gradient(180deg, f.c('line') 0 2px, transparent 2px 7px);
      opacity: 0.6;
      animation: speed f.duration('epic') f.ease('standard') both;
    }
  }

  &__rank {
    font-size: 1.3em;
    text-align: center;
  }

  &__who {
    position: relative;
    display: flex;
    gap: f.space(2);
    align-items: center;
    min-width: 0;
  }

  &__crown-slot {
    position: absolute;
    top: -0.95em;
    left: 0.1em;
    z-index: f.z('raised');
    display: grid;
    place-items: center;
    width: 1.4em;
    height: 1.4em;
    font-size: 1.3em;
    rotate: -18deg;
  }

  &__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__stamp {
    flex: none;
    font-size: 0.7em;
  }

  &__score {
    display: flex;
    gap: f.space(2);
    align-items: center;
    font-variant-numeric: tabular-nums;

    strong {
      min-width: 3.5ch;
      text-align: right;
    }
  }

  &__delta {
    padding: 0 0.4em;
    font-size: 0.8em;
    font-weight: 700;
    color: #22252b;
    background: var(--marker-green);
    border-radius: f.radius('blob');
  }

  &__more {
    margin: f.space(2) 0 0;
    color: f.c('text-muted');
    text-align: center;
  }
}

.lb-move {
  transition: transform 700ms f.ease('emphasized');
}

.lb-enter-active {
  transition:
    opacity f.duration('slow') f.ease('standard'),
    transform f.duration('slow') f.ease('bounce');
}

.lb-enter-from {
  opacity: 0;
  transform: translateX(-2rem);
}

.crown-enter-active {
  animation: crown-drop f.duration('slow') f.ease('bounce');
}

.crown-leave-active {
  transition: opacity f.duration('fast');
}

.crown-leave-to {
  opacity: 0;
}

.chip-enter-active {
  animation: crown-drop f.duration('base') f.ease('bounce');
}

.chip-leave-active {
  transition:
    opacity f.duration('base'),
    transform f.duration('base');
}

.chip-leave-to {
  opacity: 0;
  transform: translateY(-1rem);
}

@keyframes crown-drop {
  from {
    opacity: 0;
    transform: translateY(-1em) scale(1.6);
  }
}

@keyframes speed {
  from {
    opacity: 0;
    transform: translateX(2em) scaleX(0.2);
  }
}
</style>
