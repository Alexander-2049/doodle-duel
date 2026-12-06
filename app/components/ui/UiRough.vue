<script setup lang="ts">
import rough from 'roughjs'

/**
 * Hand-drawn outline (rough.js) that stretches over its parent.
 * The path is generated without DOM access, so it renders during SSR too; after mount it is
 * regenerated for the real aspect ratio of the element.
 */
const props = withDefaults(
  defineProps<{
    shape?: 'rect' | 'ellipse' | 'underline'
    seed?: number
    roughness?: number
    strokeWidth?: number
    stroke?: string
    fill?: string
    fillStyle?: 'solid' | 'hachure' | 'zigzag' | 'cross-hatch' | 'dots'
    /** Initial width/height ratio before the element is measured. */
    ratio?: number
  }>(),
  {
    shape: 'rect',
    seed: 1,
    roughness: 1.2,
    strokeWidth: 2,
    stroke: 'var(--c-line)',
    fill: undefined,
    fillStyle: 'hachure',
    ratio: 3,
  },
)

const root = ref<SVGSVGElement | null>(null)
const measuredRatio = ref<number | null>(null)
const H = 100

const width = computed(() => Math.round(H * (measuredRatio.value ?? props.ratio)))

const paths = computed(() => {
  const gen = rough.generator()
  const w = width.value
  const pad = 4
  const options = {
    seed: props.seed,
    roughness: props.roughness,
    bowing: 1.2,
    strokeWidth: props.strokeWidth,
    // Markers keep the colours apart: CSS variables are applied through `style` below,
    // because SVG presentation attributes do not resolve var().
    stroke: 'STROKE',
    fill: props.fill ? 'FILL' : undefined,
    fillStyle: props.fillStyle,
    hachureGap: 7,
    fillWeight: 1.2,
  }
  const drawable =
    props.shape === 'ellipse'
      ? gen.ellipse(w / 2, H / 2, w - pad * 2, H - pad * 2, options)
      : props.shape === 'underline'
        ? gen.line(pad, H - pad * 2, w - pad, H - pad * 3, options)
        : gen.rectangle(pad, pad, w - pad * 2, H - pad * 2, options)
  const color = (value: string | undefined) =>
    value === 'STROKE' ? props.stroke : value === 'FILL' ? (props.fill ?? 'none') : 'none'
  return gen.toPaths(drawable).map((p) => ({
    d: p.d,
    stroke: color(p.stroke),
    fill: color(p.fill),
    strokeWidth: p.strokeWidth,
  }))
})

let observer: ResizeObserver | null = null
onMounted(() => {
  const el = root.value?.parentElement
  if (!el) return
  const update = () => {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) measuredRatio.value = Math.round((r.width / r.height) * 10) / 10
  }
  observer = new ResizeObserver(update)
  observer.observe(el)
  update()
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <svg
    ref="root"
    class="ui-rough"
    :viewBox="`0 0 ${width} ${H}`"
    preserveAspectRatio="none"
    aria-hidden="true"
    focusable="false"
  >
    <path
      v-for="(p, i) in paths"
      :key="i"
      :d="p.d"
      :style="{ stroke: p.stroke, fill: p.fill, strokeWidth: p.strokeWidth }"
      vector-effect="non-scaling-stroke"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>

<style scoped lang="scss">
.ui-rough {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
</style>
