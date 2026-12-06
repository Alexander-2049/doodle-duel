export type ThemeName = 'paper' | 'chalkboard'

/**
 * Light "paper" / dark "chalkboard" theme. Stored in a cookie so SSR renders the right theme
 * immediately (no flash). Without a cookie the OS preference applies via CSS.
 */
export function useTheme() {
  const cookie = useCookie<ThemeName | null>('dd-theme', {
    default: () => null,
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  })

  const prefersDark = import.meta.client ? window.matchMedia('(prefers-color-scheme: dark)').matches : false
  const theme = computed<ThemeName>(() => cookie.value ?? (prefersDark ? 'chalkboard' : 'paper'))

  function toggle() {
    cookie.value = theme.value === 'paper' ? 'chalkboard' : 'paper'
  }

  return { theme, explicit: computed(() => cookie.value), toggle }
}

/** Applies the explicit theme to <html data-theme>; call once in app.vue. */
export function useThemeHead() {
  const { explicit } = useTheme()
  useHead({ htmlAttrs: { 'data-theme': () => explicit.value ?? undefined } })
}
