<script setup lang="ts">
import {
  BRUSH_SIZES,
  DRAWING_LIMITS,
  ERASER,
  PALETTE,
  type DrawOp,
  type Point,
  type Stroke,
} from '#shared/schemas/drawing'

/**
 * The phone canvas. Pointer Events (touch, pen, mouse) with coalesced events for smooth lines; the page does not
 * scroll while drawing (touch-action: none). Points are normalised to 0..1, thinned by distance and sent
 * as batches every 50 ms; the stroke is drawn locally right away, so there is no perceived latency.
 *
 * Tools (step 13): pencil, bucket fill, eraser; undo and redo. Every tool has a button and a keyboard shortcut
 * matched by physical key (e.code), so it works with any layout: B pencil, F fill, E eraser, [ ] size,
 * Ctrl/⌘+Z undo, Ctrl/⌘+Shift+Z or Ctrl+Y redo.
 */
const props = defineProps<{ initial: Stroke[]; disabled?: boolean }>()
const emit = defineEmits<{ op: [op: DrawOp] }>()

const canvas = ref<HTMLCanvasElement | null>(null)
const strokes: Stroke[] = props.initial.map((s) => ({ ...s, points: [...s.points] }))
const strokeCount = ref(strokes.length)
type Tool = 'pen' | 'fill' | 'eraser'
const tool = ref<Tool>('pen')
const ink = ref<(typeof PALETTE)[number]>(PALETTE[0])
const width = ref<(typeof BRUSH_SIZES)[number]>(BRUSH_SIZES[1])
const confirmClear = ref(false)
const sizesOpen = ref(false)
/** Strokes taken back with undo, newest last; any new stroke, fill or clear forgets them. */
const redoStack: Stroke[] = []
const redoCount = ref(0)
const fillCount = () => strokes.filter((s) => s.kind === 'fill').length
function forgetRedo() {
  redoStack.length = 0
  redoCount.value = 0
}

let ctx: CanvasRenderingContext2D | null = null
let size = 0
let active: { pointerId: number; stroke: Stroke; startedAt: number; pending: Point[] } | null = null
let flushTimer: ReturnType<typeof setInterval> | undefined

const MIN_DIST = 0.0025
const round4 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10_000) / 10_000

function redraw() {
  if (!ctx || !canvas.value) return
  ;({ size } = fitCanvas(canvas.value))
  drawAll(ctx, strokes, size)
}

let resizeObserver: ResizeObserver | undefined
onMounted(() => {
  ctx = canvas.value!.getContext('2d')
  redraw()
  resizeObserver = new ResizeObserver(redraw)
  resizeObserver.observe(canvas.value!)
  flushTimer = setInterval(flush, 50)
})
onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  clearInterval(flushTimer)
  flush()
})

function toPoint(e: PointerEvent, startedAt: number): Point {
  const rect = canvas.value!.getBoundingClientRect()
  return [
    round4((e.clientX - rect.left) / rect.width),
    round4((e.clientY - rect.top) / rect.height),
    Math.round(e.timeStamp - startedAt),
  ]
}

function flush() {
  if (!active || active.pending.length === 0) return
  const { stroke, pending } = active
  for (let i = 0; i < pending.length; i += DRAWING_LIMITS.pointsPerBatch) {
    emit('op', {
      op: 'add',
      id: stroke.id,
      color: stroke.color,
      width: stroke.width,
      points: pending.slice(i, i + DRAWING_LIMITS.pointsPerBatch),
    })
  }
  active.pending = []
}

/** Sends a whole stroke (a redo) in batches, the same way it was drawn. */
function send(stroke: Stroke) {
  for (let i = 0; i < Math.max(1, stroke.points.length); i += DRAWING_LIMITS.pointsPerBatch) {
    emit('op', {
      op: 'add',
      id: stroke.id,
      ...(stroke.kind === 'fill' ? { kind: 'fill' as const } : {}),
      color: stroke.color,
      width: stroke.width,
      points: stroke.points.slice(i, i + DRAWING_LIMITS.pointsPerBatch),
    })
  }
}

const newId = () => Math.random().toString(36).slice(2, 10)

function onDown(e: PointerEvent) {
  sizesOpen.value = false
  if (props.disabled || active || e.button > 0) return
  if (strokes.length >= DRAWING_LIMITS.strokes) return
  if (tool.value === 'fill') {
    if (fillCount() >= DRAWING_LIMITS.fills || !ctx) return
    const [x, y] = toPoint(e, e.timeStamp)
    const fill: Stroke = {
      id: newId(),
      kind: 'fill',
      color: ink.value,
      width: BRUSH_SIZES[0],
      points: [[x, y, 0]],
    }
    strokes.push(fill)
    strokeCount.value = strokes.length
    forgetRedo()
    drawStroke(ctx, fill, size)
    send(fill)
    return
  }
  canvas.value!.setPointerCapture(e.pointerId)
  const stroke: Stroke = {
    id: newId(),
    color: tool.value === 'eraser' ? ERASER : ink.value,
    width: width.value,
    points: [],
  }
  forgetRedo()
  active = { pointerId: e.pointerId, stroke, startedAt: e.timeStamp, pending: [] }
  strokes.push(stroke)
  strokeCount.value = strokes.length
  addPoint(toPoint(e, e.timeStamp))
}

function addPoint(p: Point) {
  if (!active || !ctx) return
  const pts = active.stroke.points
  const last = pts.at(-1)
  if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < MIN_DIST) return
  if (pts.length >= DRAWING_LIMITS.pointsPerStroke) return
  pts.push(p)
  active.pending.push(p)
  drawStroke(ctx, active.stroke, size, Math.max(0, pts.length - 2))
}

function onMove(e: PointerEvent) {
  if (!active || e.pointerId !== active.pointerId) return
  const events = e.getCoalescedEvents?.() ?? [e]
  for (const ev of events.length ? events : [e]) addPoint(toPoint(ev, active.startedAt))
}

function onUp(e: PointerEvent) {
  if (!active || e.pointerId !== active.pointerId) return
  // The stroke ends exactly where the finger lifted (the release position is a real point; thinning drops it when it
  // equals the last move), so a shape closed by hand stays closed for the fill tool.
  if (e.type === 'pointerup') addPoint(toPoint(e, active.startedAt))
  flush()
  active = null
}

function undo() {
  if (props.disabled || active || strokes.length === 0) return
  redoStack.push(strokes.pop()!)
  redoCount.value = redoStack.length
  strokeCount.value = strokes.length
  emit('op', { op: 'undo' })
  redraw()
}

function redo() {
  if (props.disabled || active || redoStack.length === 0 || strokes.length >= DRAWING_LIMITS.strokes) return
  const stroke = redoStack.pop()!
  redoCount.value = redoStack.length
  strokes.push(stroke)
  strokeCount.value = strokes.length
  if (ctx) drawStroke(ctx, stroke, size)
  send(stroke)
}

function clear() {
  if (!confirmClear.value) {
    confirmClear.value = true
    setTimeout(() => (confirmClear.value = false), 2500)
    return
  }
  confirmClear.value = false
  strokes.length = 0
  strokeCount.value = 0
  forgetRedo()
  emit('op', { op: 'clear' })
  redraw()
}

function pickColor(c: (typeof PALETTE)[number]) {
  ink.value = c
  if (tool.value === 'eraser') tool.value = 'pen' // picking a colour means "draw with it"
}
function pickSize(w: (typeof BRUSH_SIZES)[number]) {
  width.value = w
  sizesOpen.value = false
}
function stepSize(by: 1 | -1) {
  const i = BRUSH_SIZES.indexOf(width.value) + by
  width.value = BRUSH_SIZES[Math.min(BRUSH_SIZES.length - 1, Math.max(0, i))]!
}

function onKey(e: KeyboardEvent) {
  if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return
  const mod = e.ctrlKey || e.metaKey
  if (mod && e.code === 'KeyZ') {
    e.preventDefault()
    if (e.shiftKey) redo()
    else undo()
    return
  }
  if (mod && e.code === 'KeyY') {
    e.preventDefault()
    redo()
    return
  }
  if (mod || e.altKey || e.repeat) return
  if (e.code === 'Escape') sizesOpen.value = false
  else if (e.code === 'KeyB') tool.value = 'pen'
  else if (e.code === 'KeyF') tool.value = 'fill'
  else if (e.code === 'KeyE') tool.value = 'eraser'
  else if (e.code === 'BracketLeft') stepSize(-1)
  else if (e.code === 'BracketRight') stepSize(1)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

/** Replaces the canvas content with the server's copy (after a reconnect). */
function reset(next: Stroke[]) {
  if (active) return
  strokes.length = 0
  strokes.push(...next.map((s) => ({ ...s, points: [...s.points] })))
  strokeCount.value = strokes.length
  forgetRedo()
  redraw()
}
defineExpose({ reset })

const { t } = useI18n()
const SIZE_NAMES = ['thin', 'medium', 'thick', 'huge'] as const
const TOOLS = [
  { id: 'pen', icon: '✏️', key: 'B' },
  { id: 'fill', icon: '🪣', key: 'F' },
  { id: 'eraser', icon: '🧽', key: 'E' },
] as const satisfies readonly { id: Tool; icon: string; key: string }[]
const colorNames = [
  'ink',
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
  'brown',
] as const
</script>

<template>
  <div class="draw" :class="{ 'is-disabled': disabled }">
    <div class="draw__stage">
      <div class="draw__paper">
        <canvas
          ref="canvas"
          class="draw__canvas"
          data-testid="draw-canvas"
          role="img"
          :aria-label="t('draw.canvas', { n: strokeCount })"
          @pointerdown="onDown"
          @pointermove="onMove"
          @pointerup="onUp"
          @pointercancel="onUp"
          @contextmenu.prevent
        />
        <Transition name="stamp">
          <div v-if="disabled" class="draw__stamp">
            <UiStamp>{{ t('draw.pencilsDown') }}</UiStamp>
          </div>
        </Transition>
      </div>
    </div>

    <div class="draw__tools" role="toolbar" :aria-label="t('draw.tools')">
      <div class="draw__palette" role="radiogroup" :aria-label="t('draw.colour')">
        <button
          v-for="(c, i) in PALETTE"
          :key="c"
          type="button"
          role="radio"
          class="draw__swatch"
          :style="{ '--swatch': c }"
          :aria-checked="ink === c"
          :aria-label="t(`draw.colors.${colorNames[i]!}`)"
          @click="pickColor(c)"
        />
      </div>
      <div class="draw__row">
        <!-- Brush size: one button, the four sizes pop up over the canvas (no layout change), [ and ] step through. -->
        <div class="draw__size-pick">
          <button
            type="button"
            class="draw__tool"
            :aria-label="t('draw.sizeNow', { size: t(`draw.${SIZE_NAMES[BRUSH_SIZES.indexOf(width)]!}`) })"
            :aria-expanded="sizesOpen"
            aria-haspopup="true"
            aria-keyshortcuts="BracketLeft BracketRight"
            data-testid="brush-size"
            @click="sizesOpen = !sizesOpen"
          >
            <span class="draw__dot" :style="{ '--d': `${6 + BRUSH_SIZES.indexOf(width) * 6}px` }" />
          </button>
          <Transition name="pop">
            <div v-if="sizesOpen" class="draw__sizes" role="radiogroup" :aria-label="t('draw.brush')">
              <button
                v-for="(w, i) in BRUSH_SIZES"
                :key="w"
                type="button"
                role="radio"
                class="draw__size"
                :aria-checked="width === w"
                :aria-label="t(`draw.${SIZE_NAMES[i]!}`)"
                @click="pickSize(w)"
              >
                <span class="draw__dot" :style="{ '--d': `${6 + i * 6}px` }" />
              </button>
            </div>
          </Transition>
        </div>
        <div class="draw__kinds" role="radiogroup" :aria-label="t('draw.tool')">
          <button
            v-for="k in TOOLS"
            :key="k.id"
            type="button"
            role="radio"
            class="draw__tool"
            :aria-checked="tool === k.id"
            :aria-label="t(`draw.${k.id}`)"
            :aria-keyshortcuts="k.key"
            :data-testid="`tool-${k.id}`"
            @click="tool = k.id"
          >
            {{ k.icon }}
          </button>
        </div>
        <button
          type="button"
          class="draw__tool"
          :aria-label="t('draw.undo')"
          aria-keyshortcuts="Control+Z Meta+Z"
          :disabled="strokeCount === 0"
          @click="undo"
        >
          ↶
        </button>
        <button
          type="button"
          class="draw__tool"
          :aria-label="t('draw.redo')"
          aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
          :disabled="redoCount === 0"
          @click="redo"
        >
          ↷
        </button>
        <button
          type="button"
          class="draw__tool draw__tool--clear"
          :class="{ 'is-armed': confirmClear }"
          :aria-label="confirmClear ? t('draw.clearConfirm') : t('draw.clear')"
          :disabled="strokeCount === 0"
          @click="clear"
        >
          {{ confirmClear ? t('draw.sure') : '🗑️' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.draw {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: clamp(f.space(1), 1.5dvh, f.space(3));
  min-width: 0;
  min-height: 0;

  // Takes all the height the tools leave; the square paper is as large as this space allows,
  // so canvas + tools always fit on one phone screen, whatever the address bar does.
  &__stage {
    display: grid;
    flex: 1 1 0;
    place-items: center;
    min-height: min(11rem, 60vw);
    container-type: size;
  }

  &__paper {
    position: relative;
    width: min(100cqw, 100cqh);
    aspect-ratio: 1;
    background: #fffdf8;
    border-radius: 4px;
    box-shadow:
      0 1px 0 f.c('line'),
      0 10px 24px -14px f.c('shadow');
  }

  // Out of the flow: the canvas bitmap (e.g. 878×878 px) must not stretch the paper, whose size comes from aspect-ratio.
  &__canvas {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    cursor: crosshair;
    user-select: none;
    -webkit-touch-callout: none;
  }

  &.is-disabled &__canvas {
    cursor: not-allowed;
    filter: saturate(0.6);
  }

  &__stamp {
    position: absolute;
    top: 40%;
    left: 50%;
    font-size: f.font-size('2xl');
    pointer-events: none;
    transform: translate(-50%, -50%);
  }

  &__tools {
    display: grid;
    gap: f.space(2);
  }

  &__palette {
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    gap: 4px;
  }

  &__swatch {
    aspect-ratio: 1;
    min-width: 0;
    min-height: min(2rem, 7.5vw); // ten swatches in one row even on a 320 px phone
    cursor: pointer;
    background: var(--swatch);
    border: 2px solid f.c('line');
    border-radius: 46% 54% 50% 50% / 52% 48%;
    transition: transform f.duration('fast') f.ease('bounce');

    &[aria-checked='true'] {
      box-shadow:
        0 0 0 2px f.c('surface'),
        0 0 0 4px f.c('line');
      transform: translateY(-3px) scale(1.12) rotate(-6deg);
    }

    @include m.focus-ring;
  }

  &__row {
    display: flex;
    gap: clamp(4px, 1.5vw, f.space(2));
    align-items: center;
    justify-content: space-between;
  }

  &__size-pick {
    position: relative;
  }

  // The sizes open above the button, over the canvas: nothing below or beside moves.
  &__sizes {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 0;
    z-index: 2;
    display: flex;
    gap: 4px;
    padding: 6px;
    background: f.c('surface');
    border: 2px solid f.c('line');
    border-radius: f.radius('lg');
    box-shadow: 0 6px 18px f.c('shadow');
  }

  &__kinds {
    display: flex;
    gap: 4px;
  }

  &__dot {
    display: block;
    width: var(--d);
    height: var(--d);
    background: currentcolor;
    border-radius: 50%;
  }

  &__size,
  &__tool {
    display: grid;
    place-items: center;

    // 44 px targets, a little smaller only on the narrowest phones so all seven fit in one row.
    min-width: clamp(2.25rem, 10.5vw, 2.75rem);
    height: clamp(2.25rem, 10.5vw, 2.75rem);
    font: inherit;
    font-size: 1.2rem;
    color: f.c('text');
    cursor: pointer;
    background: f.c('surface');
    border: 2px dashed f.c('line');
    border-radius: f.radius('blob');
    transition: transform f.duration('fast') f.ease('bounce');

    &[aria-checked='true'],
    &[aria-pressed='true'] {
      color: #22252b;
      background: var(--marker-yellow);
      border-style: solid;
      transform: rotate(-3deg);
    }

    &:disabled {
      cursor: default;
      opacity: 0.4;
    }

    @include m.focus-ring;
  }

  &__tool--clear.is-armed {
    padding: 0 f.space(2);
    font-size: f.font-size('sm');
    color: #fff;
    background: var(--marker-red);
    border-style: solid;
    animation: wiggle 0.3s 2;
  }
}

.pop-enter-active,
.pop-leave-active {
  transition:
    opacity f.duration('fast'),
    transform f.duration('fast') f.ease('bounce');
}

.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.95);
}

.stamp-enter-active {
  animation: stamp-in f.duration('slow') f.ease('bounce');
}

@keyframes stamp-in {
  from {
    opacity: 0;
    transform: translate(-50%, -50%) scale(2.5);
  }
}

@keyframes wiggle {
  25% {
    transform: rotate(-6deg);
  }

  75% {
    transform: rotate(6deg);
  }
}
</style>
