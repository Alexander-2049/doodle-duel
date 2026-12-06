<script setup lang="ts">
import type { LiveDrawing } from '~/composables/useLiveDrawings'

/**
 * A live thumbnail of one player's drawing. Repaints incrementally: only points that arrived since the last
 * paint are drawn; an undo/clear (fewer strokes, or a changed stroke) triggers a full repaint.
 */
const props = defineProps<{ drawing: LiveDrawing | undefined }>()

const canvas = ref<HTMLCanvasElement | null>(null)
let ctx: CanvasRenderingContext2D | null = null
let size = 0
let painted: { id: string; points: number }[] = []

function full() {
  if (!ctx || !canvas.value) return
  ;({ size } = fitCanvas(canvas.value))
  const strokes = props.drawing?.strokes ?? []
  drawAll(ctx, strokes, size)
  painted = strokes.map((s) => ({ id: s.id, points: s.points.length }))
}

function incremental() {
  if (!ctx) return
  const strokes = props.drawing?.strokes ?? []
  const consistent =
    painted.length <= strokes.length &&
    painted.every((p, i) => strokes[i]?.id === p.id && strokes[i]!.points.length >= p.points)
  if (!consistent) return full()
  strokes.forEach((s, i) => {
    const done = painted[i]?.points ?? 0
    if (s.points.length > done) drawStroke(ctx!, s, size, Math.max(0, done - 1))
    painted[i] = { id: s.id, points: s.points.length }
  })
}

let observer: ResizeObserver | undefined
let frame = 0
onMounted(() => {
  ctx = canvas.value!.getContext('2d')
  full()
  observer = new ResizeObserver(() => full())
  observer.observe(canvas.value!)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frame)
})
watch(
  () => props.drawing?.version,
  () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(incremental) // at most one paint per frame
  },
)
</script>

<template>
  <canvas ref="canvas" class="thumb" aria-hidden="true" />
</template>

<style scoped lang="scss">
.thumb {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  background: #fffdf8;
}
</style>
