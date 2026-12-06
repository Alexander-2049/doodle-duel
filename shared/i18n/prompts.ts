import type { Locale } from './locales'

/**
 * The built-in theme pack in every language. The server works with the English text (it is the prompt's id in
 * rooms and the database); each screen shows it in its own language via `localizePrompt`.
 */
export const BUILT_IN_PROMPTS = [
  { en: 'Cat astronaut', lv: 'Kaķis astronauts', ru: 'Кот-астронавт' },
  { en: 'A very tired robot', lv: 'Ļoti noguris robots', ru: 'Очень уставший робот' },
  { en: 'Pizza with feelings', lv: 'Pica ar jūtām', ru: 'Пицца с чувствами' },
  { en: 'Dragon at the dentist', lv: 'Pūķis pie zobārsta', ru: 'Дракон у стоматолога' },
  { en: 'Haunted toaster', lv: 'Spoku tosteris', ru: 'Тостер с привидением' },
  { en: 'Penguin on holiday', lv: 'Pingvīns atvaļinājumā', ru: 'Пингвин в отпуске' },
  { en: 'Superhero grandma', lv: 'Vecmāmiņa supervaronis', ru: 'Бабушка-супергерой' },
  { en: 'Snail in a race car', lv: 'Gliemezis sacīkšu auto', ru: 'Улитка в гоночной машине' },
  { en: 'The last day of exams', lv: 'Pēdējā eksāmenu diena', ru: 'Последний день сессии' },
  { en: 'A cloud that is angry', lv: 'Dusmīgs mākonis', ru: 'Сердитое облако' },
  {
    en: 'Dinosaur learning to code',
    lv: 'Dinozaurs mācās programmēt',
    ru: 'Динозавр учится программировать',
  },
  { en: 'Octopus DJ', lv: 'Astoņkājis dīdžejs', ru: 'Осьминог-диджей' },
  { en: 'Vampire at the beach', lv: 'Vampīrs pludmalē', ru: 'Вампир на пляже' },
  { en: 'Banana in a tuxedo', lv: 'Banāns smokingā', ru: 'Банан в смокинге' },
  { en: 'Alien tourist in Riga', lv: 'Citplanētietis tūrists Rīgā', ru: 'Инопланетянин-турист в Риге' },
  { en: 'Coffee that needs coffee', lv: 'Kafija, kurai vajag kafiju', ru: 'Кофе, которому нужен кофе' },
  { en: 'Shy volcano', lv: 'Kautrīgs vulkāns', ru: 'Застенчивый вулкан' },
  { en: 'A ghost doing yoga', lv: 'Spoks nodarbojas ar jogu', ru: 'Привидение занимается йогой' },
  { en: 'Lazy unicorn', lv: 'Slinks vienradzis', ru: 'Ленивый единорог' },
  { en: 'Moon eating a cookie', lv: 'Mēness ēd cepumu', ru: 'Луна ест печенье' },
  { en: 'Knight vs. a bug', lv: 'Bruņinieks pret kukaini', ru: 'Рыцарь против бага' },
  { en: 'Sloth delivering mail', lv: 'Sliņķis piegādā pastu', ru: 'Ленивец разносит почту' },
  { en: 'Rubber duck captain', lv: 'Gumijas pīlīte kapteinis', ru: 'Резиновая уточка-капитан' },
  { en: 'Hamster bodybuilder', lv: 'Kāmis kultūrists', ru: 'Хомяк-бодибилдер' },
  { en: 'A wizard with Wi-Fi', lv: 'Burvis ar Wi-Fi', ru: 'Волшебник с Wi-Fi' },
  { en: 'Cactus wanting a hug', lv: 'Kaktuss, kurš grib apskāvienu', ru: 'Кактус, который хочет обнимашек' },
  { en: 'Bear doing homework', lv: 'Lācis pilda mājasdarbus', ru: 'Медведь делает домашку' },
  { en: 'Fish riding a bicycle', lv: 'Zivs brauc ar velosipēdu', ru: 'Рыба на велосипеде' },
  { en: 'Teacher on a skateboard', lv: 'Skolotājs uz skeitborda', ru: 'Учитель на скейтборде' },
  { en: 'Robot in love', lv: 'Iemīlējies robots', ru: 'Влюблённый робот' },
] as const satisfies readonly Record<Locale, string>[]

const byEnglish = new Map<string, Record<Locale, string>>(BUILT_IN_PROMPTS.map((p) => [p.en, p]))

/** The prompt in `locale`; prompts from other packs (written by people) are shown as they are. */
export function localizePrompt(prompt: string | null | undefined, locale: Locale): string {
  if (!prompt) return ''
  return byEnglish.get(prompt)?.[locale] ?? prompt
}
