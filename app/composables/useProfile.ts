import type { AvatarConfig } from '#shared/schemas/avatar'
import { AvatarConfigSchema } from '#shared/schemas/avatar'
import type { ParticipantRole } from '#shared/schemas/room'

interface Profile {
  nickname: string
  role: ParticipantRole
  avatar: AvatarConfig
}

const KEY = 'dd-profile'

/**
 * The player's nickname, role and avatar, remembered in this browser (spec §4: "a saved avatar is reused").
 * Kept in a cookie (not localStorage) so the server renders the join form with them: no swap after hydration.
 * The random avatar of a first visit is made once in `useState`, which travels from the server to the client.
 */
export function useProfile() {
  const cookie = useCookie<Partial<Profile> | null>(KEY, {
    default: () => null,
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  })
  const profile = useState<Profile | null>('profile', () => null)

  function load(): Profile {
    if (profile.value) return profile.value
    let stored: Partial<Profile> = cookie.value ?? {}
    // One-time move of profiles saved before the cookie existed.
    if (!cookie.value && import.meta.client) {
      try {
        stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Profile>
      } catch {
        stored = {}
      }
    }
    const avatar = AvatarConfigSchema.safeParse(stored.avatar)
    profile.value = {
      nickname: typeof stored.nickname === 'string' ? stored.nickname.slice(0, 64) : '',
      role: stored.role === 'voter' || stored.role === 'spectator' ? stored.role : 'player',
      avatar: avatar.success ? avatar.data : randomAvatar(),
    }
    return profile.value
  }

  function save(patch: Partial<Profile>) {
    profile.value = { ...load(), ...patch }
    cookie.value = profile.value
  }

  return { profile, load, save }
}
