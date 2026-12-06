import type { AvatarConfig } from '#shared/schemas/avatar'
import { AvatarConfigSchema } from '#shared/schemas/avatar'
import type { ParticipantRole } from '#shared/schemas/room'

interface Profile {
  nickname: string
  role: ParticipantRole
  avatar: AvatarConfig
}

const KEY = 'dd-profile'

/** The player's nickname, role and avatar, remembered in this browser (spec §4: "a saved avatar is reused"). */
export function useProfile() {
  const profile = useState<Profile | null>('profile', () => null)

  function load(): Profile {
    if (profile.value) return profile.value
    let stored: Partial<Profile>
    try {
      stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Profile>
    } catch {
      stored = {}
    }
    const avatar = AvatarConfigSchema.safeParse(stored.avatar)
    profile.value = {
      nickname: typeof stored.nickname === 'string' ? stored.nickname : '',
      role: stored.role === 'voter' || stored.role === 'spectator' ? stored.role : 'player',
      avatar: avatar.success ? avatar.data : randomAvatar(),
    }
    return profile.value
  }

  function save(patch: Partial<Profile>) {
    profile.value = { ...load(), ...patch }
    localStorage.setItem(KEY, JSON.stringify(profile.value))
  }

  return { profile, load, save }
}
