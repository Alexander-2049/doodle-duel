import type { Locale } from './locales'

type Prompt = Record<Locale, string>

/** Built-in theme packs (spec AC5.3), in every language. */
const CLASSIC = [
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
] as const satisfies readonly Prompt[]

const ANIMALS = [
  { en: 'Giraffe in a lift', lv: 'Žirafe liftā', ru: 'Жираф в лифте' },
  { en: 'Owl reading the news', lv: 'Pūce lasa ziņas', ru: 'Сова читает новости' },
  { en: 'Crocodile at the hairdresser', lv: 'Krokodils pie friziera', ru: 'Крокодил у парикмахера' },
  { en: 'Hedgehog with balloons', lv: 'Ezis ar baloniem', ru: 'Ёжик с воздушными шариками' },
  { en: 'Elephant on a tightrope', lv: 'Zilonis uz virves', ru: 'Слон на канате' },
  { en: 'Fox playing chess', lv: 'Lapsa spēlē šahu', ru: 'Лиса играет в шахматы' },
  { en: 'Turtle in a hurry', lv: 'Bruņurupucis steidzas', ru: 'Черепаха торопится' },
  { en: 'Frog king', lv: 'Varžu karalis', ru: 'Лягушка-король' },
  { en: 'Panda chef', lv: 'Panda pavārs', ru: 'Панда-повар' },
  { en: 'Squirrel with a backpack', lv: 'Vāvere ar mugursomu', ru: 'Белка с рюкзаком' },
  { en: 'Dog walking its human', lv: 'Suns pastaigājas ar savu cilvēku', ru: 'Собака выгуливает человека' },
  { en: 'Whale in a bathtub', lv: 'Valis vannā', ru: 'Кит в ванне' },
] as const satisfies readonly Prompt[]

const CAMPUS = [
  { en: 'Deadline at midnight', lv: 'Termiņš pusnaktī', ru: 'Дедлайн в полночь' },
  { en: 'Coffee machine queue', lv: 'Rinda pie kafijas automāta', ru: 'Очередь к кофейному автомату' },
  { en: 'Sleeping in the lecture', lv: 'Guļ lekcijā', ru: 'Сон на лекции' },
  { en: 'The Wi-Fi is down', lv: 'Wi-Fi nestrādā', ru: 'Wi-Fi не работает' },
  {
    en: 'Group project, one worker',
    lv: 'Grupas projekts, strādā viens',
    ru: 'Групповой проект, работает один',
  },
  { en: 'Printer says no', lv: 'Printeris saka nē', ru: 'Принтер говорит «нет»' },
  { en: 'Exam with no pen', lv: 'Eksāmens bez pildspalvas', ru: 'Экзамен без ручки' },
  {
    en: 'Student kitchen at 3 a.m.',
    lv: 'Kopmītņu virtuve trijos naktī',
    ru: 'Кухня в общежитии в 3 часа ночи',
  },
  { en: 'Bug in production', lv: 'Kļūda produkcijā', ru: 'Баг в продакшене' },
  { en: 'Library silence', lv: 'Bibliotēkas klusums', ru: 'Тишина в библиотеке' },
  { en: 'Graduation hat flying', lv: 'Izlaiduma cepure lido', ru: 'Летящая выпускная шапочка' },
  { en: 'Presentation, laptop dies', lv: 'Prezentācija, dators izslēdzas', ru: 'Презентация, а ноутбук сел' },
] as const satisfies readonly Prompt[]

export const BUILT_IN_PACKS = [
  { id: 'classic', name: { en: 'Classic', lv: 'Klasika', ru: 'Классика' }, prompts: CLASSIC },
  { id: 'animals', name: { en: 'Animals', lv: 'Dzīvnieki', ru: 'Животные' }, prompts: ANIMALS },
  {
    id: 'campus',
    name: { en: 'Student life', lv: 'Studentu dzīve', ru: 'Студенческая жизнь' },
    prompts: CAMPUS,
  },
] as const satisfies readonly { id: string; name: Prompt; prompts: readonly Prompt[] }[]

export type BuiltInPackId = (typeof BUILT_IN_PACKS)[number]['id']
export const DEFAULT_PACK_ID: BuiltInPackId = 'classic'

/**
 * Every built-in prompt in every language. The server works with the English text (it is the prompt's id in rooms and
 * the database); each screen shows it in its own language via `localizePrompt`.
 */
export const BUILT_IN_PROMPTS: readonly Prompt[] = BUILT_IN_PACKS.flatMap((p): readonly Prompt[] => p.prompts)

const byEnglish = new Map<string, Record<Locale, string>>(BUILT_IN_PROMPTS.map((p) => [p.en, p]))

/** The prompt in `locale`; prompts from other packs (written by people) are shown as they are. */
export function localizePrompt(prompt: string | null | undefined, locale: Locale): string {
  if (!prompt) return ''
  return byEnglish.get(prompt)?.[locale] ?? prompt
}
