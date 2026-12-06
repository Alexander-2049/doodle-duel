/**
 * Picks the number of columns that makes `count` square tiles (plus a caption of `captionPx`) as large as possible
 * inside the container, for any aspect ratio of the host screen.
 */
export function useFitGrid(
  container: Ref<HTMLElement | null>,
  count: Ref<number>,
  options: { gap: number; captionPx: number },
) {
  const box = reactive({ width: 0, height: 0 })
  let observer: ResizeObserver | undefined
  onMounted(() => {
    observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      box.width = entry.contentRect.width
      box.height = entry.contentRect.height
    })
    if (container.value) observer.observe(container.value)
  })
  onBeforeUnmount(() => observer?.disconnect())

  return computed(() => {
    const n = Math.max(1, count.value)
    let best = { cols: 1, tile: 0 }
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols)
      const byWidth = (box.width - options.gap * (cols - 1)) / cols
      const byHeight = (box.height - options.gap * (rows - 1)) / rows - options.captionPx
      const tile = Math.floor(Math.min(byWidth, byHeight))
      if (tile > best.tile) best = { cols, tile }
    }
    return best
  })
}
