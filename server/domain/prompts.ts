/** Built-in theme pack used when the host has not chosen another one. */
export const DEFAULT_PROMPTS = [
  'Cat astronaut',
  'A very tired robot',
  'Pizza with feelings',
  'Dragon at the dentist',
  'Haunted toaster',
  'Penguin on holiday',
  'Superhero grandma',
  'Snail in a race car',
  'The last day of exams',
  'A cloud that is angry',
  'Dinosaur learning to code',
  'Octopus DJ',
  'Vampire at the beach',
  'Banana in a tuxedo',
  'Alien tourist in Riga',
  'Coffee that needs coffee',
  'Shy volcano',
  'A ghost doing yoga',
  'Lazy unicorn',
  'Moon eating a cookie',
  'Knight vs. a bug',
  'Sloth delivering mail',
  'Rubber duck captain',
  'Hamster bodybuilder',
  'A wizard with Wi-Fi',
  'Cactus wanting a hug',
  'Bear doing homework',
  'Fish riding a bicycle',
  'Teacher on a skateboard',
  'Robot in love',
] as const

/** Picks an unused prompt; when all are used, starts over. `rng` returns [0, 1). */
export function pickPrompt(
  rng: () => number,
  used: readonly string[],
  pool: readonly string[] = DEFAULT_PROMPTS,
): string {
  const fresh = pool.filter((p) => !used.includes(p))
  const source = fresh.length > 0 ? fresh : pool
  const index = Math.min(Math.floor(rng() * source.length), source.length - 1)
  const prompt = source[index]
  if (prompt === undefined) throw new Error('Prompt pool is empty')
  return prompt
}
