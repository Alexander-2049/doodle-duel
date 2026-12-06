/** Live `prefers-reduced-motion` flag for script-driven animations (CSS uses the media query directly). */
export function useReducedMotion() {
  const reduced = ref(false)
  onMounted(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    reduced.value = mq.matches
    const update = () => (reduced.value = mq.matches)
    mq.addEventListener('change', update)
    onBeforeUnmount(() => mq.removeEventListener('change', update))
  })
  return reduced
}
