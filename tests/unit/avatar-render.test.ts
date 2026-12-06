import { describe, expect, it } from 'vitest'
import { AVATAR_HEADS, AVATAR_MOODS, type AvatarMood } from '#shared/schemas/avatar'
import { PHOTO_FACE_ELLIPSE, randomAvatar, renderAvatarSvg } from '../../app/utils/avatar'

const photoId = 'abcdef0123456789abcdef01'

describe('renderAvatarSvg', () => {
  it('renders every mood with a different face', () => {
    const avatar = randomAvatar(() => 0.42)
    const faces = new Set(Object.keys(AVATAR_MOODS).map((m) => renderAvatarSvg(avatar, m as AvatarMood)))
    expect(faces.size).toBe(Object.keys(AVATAR_MOODS).length)
  })

  it('replaces the drawn face by the photo for every head shape and keeps hair, glasses and beard', () => {
    for (const head of AVATAR_HEADS) {
      const svg = renderAvatarSvg({ seed: 's', head, accessories: 'glasses', facialHair: 'full', photoId })
      expect(svg).toContain(`href="/api/avatars/photos/${photoId}"`)
      expect(svg).toContain(`<g transform="translate(315 248)"></g>`) // face group emptied
      expect(svg).toContain(`rx="${PHOTO_FACE_ELLIPSE.rx}"`)
      // facial hair and accessories come after the photo, so they are drawn on top of it
      expect(svg.indexOf(photoId)).toBeLessThan(svg.lastIndexOf('<g transform="translate(203 303)">'))
    }
  })

  it('a photo face does not depend on the mood', () => {
    const avatar = { seed: 's', photoId }
    expect(renderAvatarSvg(avatar, 'happy')).toContain(photoId)
    expect(renderAvatarSvg(avatar, 'sad')).toContain(photoId)
  })
})

describe('partial avatars', () => {
  it('fills missing options from the seed, the same way every time, and keeps explicit "none"', async () => {
    const { completeAvatar } = await import('../../app/utils/avatar')
    const a = completeAvatar({ seed: 'bot-Ada 1' })
    expect(a).toEqual(completeAvatar({ seed: 'bot-Ada 1' }))
    expect(a.head && a.skinColor && a.clothingColor && a.backgroundColor).toBeTruthy()
    expect(completeAvatar({ seed: 'x', accessories: null }).accessories).toBeNull()
    expect(completeAvatar({ seed: 'x', head: a.head }).head).toBe(a.head)
  })
})
