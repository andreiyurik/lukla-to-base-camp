export const TILE = 40;
export const PIXELS_PER_METRE = 0.55;
export const BASE_ALTITUDE = 2860;
export const ROUTE_KILOMETRES = 62;
export const STONE_OFFSET = 3500;
export const START_OFFSET = 330;

export const BALANCE = {
  walkSpeed: 112,
  runSpeed: 218,
  oxygen: {
    walkDrain: [0.95, 1.55],
    runDrain: [4.6, 4.6],
    standRecovery: [1.8, -0.9],
    crouchRecovery: [4.4, -2.1],
    breathCycle: 9,
    breathComplete: 12,
    withoutThermos: 0.7,
    shelterBonus: 1.6,
    suffocationSeconds: 5,
  },
  stamina: { run: 8.5, walk: 2, stand: 6, crouch: 11, axe: 14, throw: 7, poles: 1 },
  load: { speed: 0.75, oxygen: 1.2, stamina: 1.3, axe: 1.2 },
  tea: { sips: 5, oxygen: 10, seconds: 5, cooldown: 20 },
  dexamethasone: { count: 3, seconds: 90, oxygen: 60, drain: 0.5, partialAbove: 50 },
  phone: { drainPerSecond: 1 / 60, callSeconds: 10, arrivalSeconds: 5 },
  startMoney: 3500,
};

export const DIFFICULTIES = {
  trek: { name: 'Поход', hint: 'Воздуха больше, видения слабее, вдох прощает ошибки', drain: 0.8, damage: 0.65, interval: 1.4, earlyRelease: 0.3 },
  survival: { name: 'Выживание', hint: 'Гора такая, какая есть', drain: 1.15, damage: 1.25, interval: 0.85, earlyRelease: 0 },
};

export const FALSE_SIGNS = ['Лукла', 'Домой', 'Намче Базар', 'Вниз', 'Ты здесь'];

export const VISION_THOUGHTS = {
  silhouette: 'Там никого не было. Там не могло никого быть.',
  sign: 'Этой деревни здесь нет. Я прошёл её много дней назад.',
  trader: 'Ни лавки, ни торговца. Я говорил со снегом.',
  whisper: ['Кто-то назвал меня по имени.', '«Присядь. Поспи немного».', 'Они говорят на языке, который я почти понимаю.'],
};

export const ZONES = [
  {
    id: 'lukla', name: 'Лукла', altitude: 2860, length: 4000, safeLength: 1560, signal: 3,
    shop: true, elder: false, job: { to: 1, reward: 800 },
    gnomes: null, yeti: false, snow: 0, snowfall: 0, fog: 0.12, wind: 0.1, gusts: false,
    trees: 0.9, biome: 'forest', sky: ['#41669c', '#c9a99a', '#f7d2a2'], light: '#ffe3c0', glow: 0.7, night: 0,
    features: [{ kind: 'bridge', at: 2720, columns: 16 }],
    intro: 'Двенадцать дней до камня. Главное — не торопиться.',
  },
  {
    id: 'phakding', name: 'Пакдинг', altitude: 2610, length: 5000, safeLength: 1240, signal: 0,
    shop: false, elder: false, job: null,
    gnomes: { below: 45, onlyRunning: true, group: [1, 3], damage: 2, opacity: 0.6 }, yeti: false,
    snow: 0, snowfall: 0, fog: 0.2, wind: 0.12, gusts: false,
    trees: 1, biome: 'forest', sky: ['#4a89b3', '#b5d2d6', '#e8ead9'], light: '#fdf6de', glow: 0, night: 0,
    features: [{ kind: 'bridge', at: 1840, columns: 24 }, { kind: 'bridge', at: 3560, columns: 26 }],
    intro: 'Река шумит так громко, что в ней слышатся голоса.',
  },
  {
    id: 'namche', name: 'Намче Базар', altitude: 3440, length: 5200, safeLength: 1500, signal: 3,
    shop: true, elder: true, job: { to: 3, reward: 1000 },
    gnomes: { below: 30, group: [2, 4], damage: 4, opacity: 0.85 }, yeti: false,
    snow: 0.08, snowfall: 0.05, fog: 0.15, wind: 0.25, gusts: false,
    trees: 0.55, biome: 'forest', sky: ['#2f6ca8', '#9cc3dc', '#e6ecec'], light: '#fffaf0', glow: 0, night: 0,
    features: [{ kind: 'stairs', at: 1720, columns: 22 }, { kind: 'bridge', at: 3000, columns: 24 }, { kind: 'stairs', at: 4200, columns: 14 }],
    intro: 'Воздух стал тоньше. Каждая ступень теперь отдельное решение.',
  },
  {
    id: 'tengboche', name: 'Тенгбоче', altitude: 3867, length: 5200, safeLength: 1560, signal: 2,
    shop: true, elder: true, job: { to: 4, reward: 1100 },
    gnomes: { below: 30, group: [3, 5], damage: 5, opacity: 1 }, yeti: false,
    snow: 0.4, snowfall: 0.35, fog: 0.25, wind: 0.35, gusts: false,
    trees: 0.4, biome: 'forest', sky: ['#39477f', '#cf8068', '#ffc079'], light: '#ffc890', glow: 1, night: 0.12,
    features: [{ kind: 'bridge', at: 2700, columns: 18 }],
    intro: 'Монахи говорят: гора показывает то, что ты принёс с собой.',
  },
  {
    id: 'dingboche', name: 'Дингбоче', altitude: 4410, length: 5200, safeLength: 1500, signal: 0,
    shop: true, elder: false, job: { to: 5, reward: 1300 },
    gnomes: { below: 30, group: [3, 5], damage: 6, opacity: 1 }, yeti: false,
    snow: 0.5, snowfall: 0.4, fog: 0.2, wind: 0.8, gusts: true,
    trees: 0, biome: 'rock', sky: ['#2f5f97', '#94b4cd', '#d6e0e6'], light: '#f6f8ff', glow: 0, night: 0,
    features: [{ kind: 'ladder', at: 3300, columns: 4 }],
    intro: 'Деревья кончились. Прятаться от ветра теперь можно только за камнями.',
  },
  {
    id: 'lobuche', name: 'Лобуче', altitude: 4940, length: 5000, safeLength: 1240, signal: 0,
    shop: true, elder: false, job: { to: 6, reward: 1400 },
    gnomes: { below: 30, group: [3, 6], damage: 7, opacity: 1 }, yeti: true,
    snow: 0.8, snowfall: 0.95, fog: 0.6, wind: 0.75, gusts: true,
    trees: 0, biome: 'rock', sky: ['#39465d', '#74839a', '#a3b0bd'], light: '#c6d2e6', glow: 0, night: 0.42,
    features: [{ kind: 'ladder', at: 2050, columns: 4 }, { kind: 'ladder', at: 2900, columns: 5 }, { kind: 'ladder', at: 3900, columns: 4 }],
    intro: 'Здесь стоят каменные пирамиды тем, кто не вернулся.',
  },
  {
    id: 'gorakshep', name: 'Горак Шеп', altitude: 5164, length: 4800, safeLength: 1400, signal: 1, unstableSignal: true,
    shop: true, elder: true, job: { to: 7, reward: 1500 },
    gnomes: { below: 30, group: [4, 6], damage: 7, opacity: 1 }, yeti: true,
    snow: 0.55, snowfall: 0.5, fog: 0.4, wind: 0.7, gusts: true,
    trees: 0, biome: 'rock', dunes: true, sky: ['#050a1a', '#0e1935', '#243a63'], light: '#c3cff0', glow: 0, night: 1,
    features: [{ kind: 'ladder', at: 3100, columns: 4 }],
    intro: 'Последняя крыша перед камнем. Дальше только лёд.',
  },
  {
    id: 'basecamp', name: 'Базовый лагерь', altitude: 5364, length: 4400, safeLength: 700, signal: 0,
    shop: false, elder: false, job: null,
    gnomes: { below: 30, group: [4, 6], damage: 7, opacity: 1 }, yeti: true,
    snow: 1, snowfall: 0.45, fog: 0.3, wind: 0.6, gusts: true,
    trees: 0, biome: 'rock', sky: ['#3f659f', '#e2a48f', '#ffdca9'], light: '#ffe6c8', glow: 1, night: 0,
    features: [{ kind: 'ladder', at: 1300, columns: 4 }, { kind: 'ladder', at: 2100, columns: 5 }],
    intro: 'Где-то впереди, за льдом, хлопают флаги.',
  },
];

export const SHOP_ITEMS = [
  { id: 'tea', name: 'Горячий чай', price: 200, effect: 'Полный термос и +10% кислорода за 5 с' },
  { id: 'dalbhat', name: 'Дал бхат с супом', price: 500, effect: '+30% сил, +20% здоровья, немного кислорода' },
  { id: 'chocolate', name: 'Шоколад', price: 150, effect: '+15% сил, 25 с бежать легче' },
];

export const RIDDLES = {
  namche: {
    reward: 300,
    variants: [
      {
        question: 'Верхушка Эвереста надела белую шапку из облаков, а в долине тихо. Что она говорит путнику?',
        options: ['Наверху ураганный ветер', 'Завтра будет тепло', 'Там кто-то развёл костёр', 'Гора спит, можно идти'],
        answer: 0,
      },
      {
        question: 'Пять цветов на одной верёвке: синий, белый, красный, зелёный, жёлтый. Что они значат?',
        options: ['Пять вершин Непала', 'Небо, воздух, огонь, вода, земля', 'Пять дней пути', 'Пять родов шерпов'],
        answer: 1,
      },
    ],
  },
  tengboche: {
    reward: 500,
    variants: [
      {
        question: 'На уровне моря кислорода в воздухе 21%. А сколько процентов его в воздухе базового лагеря?',
        options: ['Около 10%', 'Около 15%', 'Тот же 21%, но давление вдвое ниже', 'Кислорода там нет'],
        answer: 2,
      },
      {
        question: 'Моё имя носят носильщики и проводники, но я не профессия. Что значит слово «шерпа»?',
        options: ['Сильный человек', 'Несущий груз', 'Живущий в снегу', 'Люди с востока'],
        answer: 3,
      },
    ],
  },
  gorakshep: {
    reward: 700,
    variants: [
      {
        question: 'Голова раскалывается, ноги чужие, в снегу кто-то копает. Какое лекарство от горы самое верное?',
        options: ['Спуститься вниз', 'Идти быстрее', 'Крепко уснуть', 'Выпить холодной воды'],
        answer: 0,
      },
      {
        question: 'Непальцы зовут её Сагарматха. Как её зовут по-тибетски?',
        options: ['Аннапурна', 'Джомолунгма', 'Ама-Даблам', 'Канченджанга'],
        answer: 1,
      },
    ],
  },
};

export const FINALE_LINES = [
  'Ты стоишь у камня, к которому шёл двенадцать дней.',
  'Тот самый камень с надписью «Everest Base Camp». Тот, у которого фотографируются все, кто дошёл.',
  'Ты кладёшь ладонь на холодный камень. В голове — тишина. Боль в висках уходит.',
  'Ты слышишь собственное дыхание — ровное, спокойное.',
  'Ты не покорил гору. Ты просто дошёл.',
  'И этого достаточно.',
];

export const PAGES = {
  lukla: '12 апреля 1998. Самолёт сел, и все захлопали. Я не хлопал, я смотрел вверх. Сыну сказал: через две недели вернусь и покажу фотографию у камня.',
  phakding: 'Портер смеётся над моим рюкзаком. «Бистари, бистари», говорит. Медленно, медленно. Я не умею. Тогда я запел ту песню, под которую засыпал сын. С ней дышится ровнее.',
  namche: 'Болит голова. Решил, что это от чая. Ночью по крыше лоджа кто-то ходил. Маленькими шагами.',
  tengboche: 'Монах спросил, зачем мне наверх. Я ответил: чтобы сын гордился. Он сказал, что это тяжёлый груз. Тяжелее рюкзака.',
  dingboche: 'Они теперь идут рядом и не прячутся. Стучат кирками в такт моему пульсу. Если дышать ровно, стук стихает. Запомни это, если читаешь.',
  lobuche: 'Видел Большого. Он не злой. Он стоит там, где кончается воздух, и ждёт тех, кто спешит.',
  gorakshep: 'До камня три часа. Сижу и не могу встать. Завтра поверну вниз. Сын, фотографии не будет. Но я вернусь домой, а это выше любой горы.',
};

export const PROLOGUE = [
  { place: 'father', seconds: 8, text: 'Весной 1998 года отец ушёл к Эвересту. До камня ему оставалось три часа.' },
  { place: 'father', eyes: true, seconds: 8, text: 'Он никогда не рассказывал, почему повернул назад. Только просил закрывать окна на ночь.' },
  { place: 'stone', seconds: 8, text: 'Всю жизнь он рисовал один и тот же камень. И маленьких людей вокруг него.' },
  { place: 'monastery', seconds: 8.5, text: 'Этой зимой отца не стало. В кармане его старой куртки лежал билет до Луклы. На моё имя.' },
  { place: 'lukla', seconds: 9, text: 'Семь страниц его дневника остались на тропе. Я иду за ними. И за тем, до чего он не дошёл.' },
];

export const LEGENDS = {
  namche: ['Маленькие каменщики', 'Когда гору поднимали, позвали маленьких каменщиков. Гору закончили, а сказать им об этом забыли. Вот они и стучат до сих пор. Работают там, где человеку уже нечем дышать.'],
  tengboche: ['Большой', 'Большой был первым, кто дошёл доверху. Он так спешил, что оставил своё дыхание внизу. С тех пор ходит и слушает чужое. Дыши ровно, и он поймёт, что оно не его.'],
  gorakshep: ['Человек, который сидел', 'Был здесь один, давно. Сидел на твоём месте трое суток. Каждое утро надевал рюкзак и каждое утро снимал. Уходя, попросил: придёт мой сын, скажи ему, что камень никуда не денется.'],
};

export const PORTER_TALK = {
  lukla: '«Страницы? Бережём. Каждую весну кладём под камни у тропы, чтобы не унесло. Он так просил».',
  phakding: '«Яков пропускай. Як не умеет ходить назад».',
  namche: '«Видел человечков? Значит, пора сесть и подышать. Мы все их видели».',
  tengboche: '«Твой отец пел, когда шёл. Плохо пел. Яки его любили».',
  dingboche: '«Загудит склон — не беги вниз. Беги за камень и садись».',
  lobuche: '«Пирамиды не трогай. У каждой есть имя».',
  gorakshep: '«Фонарь гаснет не от холода. Он гаснет от твоего дыхания».',
  basecamp: '«Слышишь флаги? Тогда ты уже почти там».',
};

export const PAGES_FINALE_LINE = 'В кармане семь страниц. Ты кладёшь их под камень. Теперь отец тоже дошёл.';

export const LOW_OXYGEN_THOUGHTS = [
  'Кто-то стучит под снегом. Тук. Тук.',
  'Почему следов больше, чем моих ног?',
  'Они маленькие. Они просто работают. Не смотри на них.',
  'Я уже проходил этот камень. Или он прошёл меня?',
  'Дыши. Вдох. Выдох. Это всё не настоящее.',
];

export const YETI_THOUGHTS = [
  'Это ветер. Только ветер умеет быть таким большим.',
  'Шерпы говорили не смотреть ему в глаза.',
  'Он не догоняет. Он ждёт, пока я перестану дышать.',
];
