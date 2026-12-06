import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { InvalidPhotoError, normalizeAvatarPhoto } from '../../server/media/avatar-photo'

/** A 1200×800 JPEG with EXIF (camera, GPS-ish comment) and orientation 6 (rotated 90°). */
async function jpegWithExif(): Promise<Buffer> {
  return sharp({ create: { width: 1200, height: 800, channels: 3, background: '#c86' } })
    .jpeg()
    .withExif({ IFD0: { Make: 'SecretPhone', Model: 'X1', ImageDescription: 'GPS 56.95,24.10 home' } })
    .withMetadata({ orientation: 6 })
    .toBuffer()
}

describe('normalizeAvatarPhoto', () => {
  it('produces a 256×256 WebP without any metadata', async () => {
    const input = await jpegWithExif()
    const inMeta = await sharp(input).metadata()
    expect(inMeta.exif).toBeDefined()

    const { data } = await normalizeAvatarPhoto(input)
    const meta = await sharp(data).metadata()
    expect(meta).toMatchObject({ format: 'webp', width: 256, height: 256 })
    expect(meta.exif).toBeUndefined()
    expect(meta.icc).toBeUndefined()
    expect(data.includes(Buffer.from('SecretPhone'))).toBe(false)
    expect(data.length).toBeLessThan(20_000)
  })

  it('accepts PNG and WebP too', async () => {
    for (const fmt of ['png', 'webp'] as const) {
      const blank = sharp({ create: { width: 300, height: 500, channels: 4, background: '#38a' } })
      const input = await (fmt === 'png' ? blank.png() : blank.webp()).toBuffer()
      await expect(normalizeAvatarPhoto(input)).resolves.toMatchObject({ width: 256, height: 256 })
    }
  })

  it('rejects files that are not images, whatever their name says', async () => {
    await expect(normalizeAvatarPhoto(Buffer.from('<svg onload="alert(1)"></svg>'))).rejects.toBeInstanceOf(
      InvalidPhotoError,
    )
    await expect(
      normalizeAvatarPhoto(Buffer.from('MZ\x90\x00 definitely not a jpeg')),
    ).rejects.toBeInstanceOf(InvalidPhotoError)
  })
})
