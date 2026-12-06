/**
 * Minimal nickname filter for a projector shown to a whole lecture hall.
 * Normalises look-alike characters before checking a small blocklist (EN/RU/LV).
 * Not a full moderation system (see spec non-goals); the host can still hide content.
 */
const BLOCKLIST = [
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'dick',
  'pussy',
  'nigg',
  'fag',
  'whore',
  'slut',
  'rape',
  'nazi',
  'hitler',
  'хуй',
  'хуе',
  'пизд',
  'ёба',
  'бляд',
  'блят',
  'сука',
  'мудак',
  'пидор',
  'шлюх',
  'pizd',
  'pidar',
  'mudak',
]

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
}

export function normalizeForFilter(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[013457@$!]/g, (ch) => LEET[ch] ?? ch)
    .replace(/[^\p{L}]/gu, '')
}

export function isNicknameAllowed(nickname: string): boolean {
  const n = normalizeForFilter(nickname)
  return !BLOCKLIST.some((bad) => n.includes(normalizeForFilter(bad)))
}
