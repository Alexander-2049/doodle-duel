<script setup lang="ts">
import type { Stroke } from '#shared/schemas/drawing'

/**
 * Renders a finished drawing. With `replay`, the strokes are redrawn in the order and rhythm they were drawn,
 * compressed into `durationMs` (pauses between strokes are shortened). Reduced motion → drawn at once.
 */
const props = withDefaults(
  defineProps<{ strokes: readonly Stroke[]; replay?: boolean; durationMs?: number; label?: string }>(),
  { replay: false, durationMs: 2500, label: undefined },
)
const emit = defineEmits<{ done: [] }>()

const canvas = ref<HTMLCanvasElement | null>(null)
const reduced = useReducedMotion()
let ctx: CanvasRenderingContext2D | null = null
let frame = 0

/** Timeline: each point gets a start time; strokes follow each other with a short gap. */
function timeline(strokes: readonly Stroke[]) {
  const gap = 60
  let t = 0
  const marks: number[][] = []
  for (const s of strokes) {
    const first = s.points[0]?.[2] ?? 0
    marks.push(s.points.map((p) => t + (p[2] - first)))
    t += Math.max(0, (s.points.at(-1)?.[2] ?? first) - first) + gap
  }
  return { marks, total: Math.max(1, t) }
}

function paint() {
  cancelAnimationFrame(frame)
  if (!ctx || !canvas.value) return
  const { size } = fitCanvas(canvas.value)
  if (!props.replay || reduced.value || props.strokes.length === 0) {
    drawAll(ctx, props.strokes, size)
    emit('done')
    return
  }
  const { marks, total } = timeline(props.strokes)
  const scale = total / props.durationMs
  const drawn = props.strokes.map(() => 0)
  clearCanvas(ctx, size)
  // Finished strokes are painted once onto an offscreen copy ("base"); a frame is the base plus the stroke that is
  // still growing. Strokes finish in order, and a bucket fill (a full flood fill) then runs once, not every frame.
  const base = document.createElement('canvas')
  base.width = canvas.value.width
  base.height = canvas.value.height
  const baseCtx = base.getContext('2d')!
  baseCtx.setTransform(ctx.getTransform())
  clearCanvas(baseCtx, size)
  let baseDone = 0
  const started = performance.now()
  const tick = (nowMs: number) => {
    const t = (nowMs - started) * scale
    let grew = false
    props.strokes.forEach((_, i) => {
      const upTo = marks[i]!.findLastIndex((m) => m <= t) + 1
      if (upTo > drawn[i]!) {
        drawn[i] = upTo
        grew = true
      }
    })
    // Repaint the whole frame: a half-drawn stroke ends in a straight tail that turns into a curve once more
    // points arrive, so painting only the new part would leave the old tails behind.
    if (grew) {
      while (baseDone < props.strokes.length && drawn[baseDone] === props.strokes[baseDone]!.points.length) {
        drawStroke(baseCtx, props.strokes[baseDone]!, size)
        baseDone++
      }
      const transform = ctx!.getTransform()
      ctx!.setTransform(1, 0, 0, 1, 0, 0)
      ctx!.drawImage(base, 0, 0)
      ctx!.setTransform(transform)
      for (let i = baseDone; i < props.strokes.length; i++) {
        const s = props.strokes[i]!
        if (drawn[i]! > 0) drawStroke(ctx!, { ...s, points: s.points.slice(0, drawn[i]) }, size)
      }
    }
    if (t < total) frame = requestAnimationFrame(tick)
    else emit('done')
  }
  frame = requestAnimationFrame(tick)
}

let observer: ResizeObserver | undefined
let lastWidth = 0
onMounted(() => {
  ctx = canvas.value!.getContext('2d')
  lastWidth = canvas.value!.clientWidth
  paint()
  observer = new ResizeObserver(() => {
    // Repaint only when the size really changed (a replay restarts otherwise).
    if (canvas.value && canvas.value.clientWidth !== lastWidth) {
      lastWidth = canvas.value.clientWidth
      if (!props.replay) paint()
      else if (ctx) drawAll(ctx, props.strokes, fitCanvas(canvas.value).size)
    }
  })
  observer.observe(canvas.value!)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frame)
})
watch(() => props.strokes, paint)
</script>

<template>
  <canvas
    ref="canvas"
    class="replay"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="!label"
  />
</template>

<style scoped lang="scss">
.replay {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  background: #fffdf8;
}
</style>
