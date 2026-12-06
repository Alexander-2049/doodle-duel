/**
 * Room codes are short, easy to read aloud and to type on a phone.
 * Ambiguous characters (0/O, 1/I/L) are excluded.
 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_LENGTH = 5

/** `rng` must return a float in [0, 1); it is injected so the domain stays deterministic in tests. */
export function generateRoomCode(rng: () => number, length = ROOM_CODE_LENGTH): string {
  let code = ''
  for (let i = 0; i < length; i++) {
    const index = Math.min(Math.floor(rng() * ROOM_CODE_ALPHABET.length), ROOM_CODE_ALPHABET.length - 1)
    code += ROOM_CODE_ALPHABET.charAt(index)
  }
  return code
}

export function isValidRoomCode(value: string): boolean {
  if (value.length !== ROOM_CODE_LENGTH) return false
  for (const ch of value) if (!ROOM_CODE_ALPHABET.includes(ch)) return false
  return true
}

/** Normalises user input: removes whitespace and dashes, upper-cases. */
export function normalizeRoomCode(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase()
}
