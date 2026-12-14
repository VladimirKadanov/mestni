/**
 * Every string the app shows, in Bulgarian (default) and English.
 *
 * `bg` is the source of truth: `en` must have exactly the same keys, which
 * the `Strings` type enforces at compile time. Plurals are `{ one, other }`
 * (Bulgarian and English both need only these two forms for counts).
 * `{name}` placeholders are filled by `t()`.
 */

export type Plural = { one: string; other: string };
type Five = readonly [string, string, string, string, string];
type Twelve = readonly [string, string, string, string, string, string, string, string, string, string, string, string];

const bg = {
  appName: 'Местни',
  tagline: 'Храна, оценена от хора, не от реклами.',

  tabs: {
    discover: 'Открий',
    search: 'Търси',
    map: 'Карта',
    profile: 'Профил',
  },

  common: {
    retry: 'Опитай пак',
    cancel: 'Отказ',
    save: 'Запази',
    close: 'Затвори',
    delete: 'Изтрий',
    back: 'Назад',
    loading: 'Зареждане…',
    all: 'Всички',
  },

  errors: {
    network: 'Няма връзка със сървъра. Провери интернета и опитай пак.',
    generic: 'Нещо се обърка. Опитай пак.',
    rateLimited: 'Твърде много опити. Изчакай малко и опитай пак.',
    notFound: 'Това място не е намерено.',
    unauthorized: 'Сесията ти изтече. Влез отново.',
    loadFailed: 'Не успяхме да заредим списъка.',
  },

  discover: {
    title: 'Къде да хапнем днес?',
    searchPlaceholder: 'Ресторант, механа, кафе…',
    topIn: 'Най-високо оценени в {city}',
    empty: 'Още няма места тук. Скоро добавяме още.',
    cityLabel: 'Град',
    cuisineLabel: 'Кухня',
  },

  search: {
    title: 'Търсене',
    fieldLabel: 'Търси място',
    placeholder: 'напр. Щастливеца или shtastlivetsa',
    hint: 'Пиши на кирилица или латиница. Намираме и с малки грешки.',
    noResults: 'Нищо не намерихме за „{q}“.',
    resultsIn: 'Резултати в {city}',
  },

  filters: {
    cuisineEmpty: 'Няма места с кухня „{cuisine}“ тук.',
    clearCuisine: 'Покажи всички кухни',
  },

  near: {
    toggle: 'Близо до мен',
    sortLabel: 'Подредба',
    top: 'Най-добри',
    radiusLabel: 'Разстояние от теб',
    within: 'До {distance} от теб',
    locating: 'Търсим къде си…',
    empty: 'Няма места до {distance} от теб.',
    widen: 'Търси до {distance}',
    deniedTitle: 'Нямаме достъп до местоположението ти',
    denied: 'За да покажем места наоколо, разреши достъп до местоположението. Ползваме го само докато приложението е отворено.',
    blocked: 'Достъпът до местоположението е изключен за Местни. Можеш да го разрешиш от настройките на телефона.',
    blockedWeb: 'Браузърът блокира достъпа до местоположението. Разреши го от настройките на сайта и опитай пак.',
    servicesOff: 'Местоположението на телефона е изключено. Включи го от настройките и опитай пак.',
    timeout: 'Не успяхме да те намерим навреме. Опитай пак, на открито става по-бързо.',
    unavailable: 'Това устройство не може да покаже местоположението си.',
    allow: 'Разреши достъп',
    openSettings: 'Към настройките',
  },

  map: {
    myLocation: 'Покажи къде съм',
    zoomIn: 'Показваме най-добрите {count} места. Приближи картата, за да видиш всички.',
    listTop: 'Показваме най-добрите {count} места наоколо.',
    none: 'Няма места в този район.',
    tooLarge: 'Приближи картата, за да видиш местата.',
    loading: 'Зареждаме места…',
    webNote: 'Картата е в приложението за iPhone и Android. Тук виждаш същите места като списък.',
    noKeyNote: 'Картата още не е настроена в тази версия. Ето местата като списък.',
    aroundCity: 'Места около центъра на {city}',
    aroundYou: 'Места около теб',
  },

  venue: {
    score: 'Оценка {score} от 5',
    noScore: 'Все още няма достатъчно ревюта',
    noScoreExplain: 'Оценката се показва, когато мястото събере достатъчно ревюта. Помогни с твоето.',
    reviews: { one: '{count} ревю', other: '{count} ревюта' } as Plural,
    writeReview: 'Напиши ревю',
    editReview: 'Редактирай ревюто си',
    yourReview: 'Твоето ревю',
    address: 'Адрес',
    phone: 'Телефон',
    website: 'Уебсайт',
    hours: 'Работно време',
    price: 'Цени',
    closed: 'Затворено завинаги',
    claimed: 'Проверено от собственика',
    reviewsTitle: 'Ревюта',
    noReviews: 'Още никой не е писал ревю. Бъди първият.',
    loadMore: 'Още ревюта',
    distance: '{distance} от теб',
    location: 'Местоположение',
    showOnMap: 'Покажи в приложението за карти',
    directions: 'Упътване',
    directionsValue: 'Как да стигна дотам',
  },

  rating: {
    labels: ['Слабо', 'Средно', 'Добро', 'Много добро', 'Изключително'] as Five,
    outOf: '{rating} от 5',
  },

  review: {
    titleNew: 'Ново ревю',
    titleEdit: 'Редактирай ревюто',
    ratingQuestion: 'Как беше?',
    ratingRequired: 'Избери оценка от 1 до 5.',
    visitedOn: 'Кога беше там?',
    today: 'Днес',
    yesterday: 'Вчера',
    earlierDay: 'Ден по-рано',
    laterDay: 'Ден по-късно',
    bodyLabel: 'Разкажи накратко (по желание)',
    bodyPlaceholder: 'Какво яде, как беше обслужването, би ли се върнал?',
    submit: 'Публикувай',
    update: 'Запази промените',
    delete: 'Изтрий ревюто',
    deleteConfirmTitle: 'Да изтрием ли ревюто?',
    deleteConfirmBody: 'Това не може да бъде отменено.',
    exists: 'Вече имаш ревю за това място. Можеш да го редактираш.',
    verified: 'Потвърдено посещение',
    report: 'Сигнал',
    anonymous: 'Потребител',
    authorReviews: { one: '{count} ревю', other: '{count} ревюта' } as Plural,
  },

  report: {
    title: 'Сигнал за ревю',
    question: 'Какъв е проблемът?',
    reasons: {
      spam: 'Спам или реклама',
      fake: 'Фалшиво ревю',
      offensive: 'Обидно съдържание',
      conflict_of_interest: 'Писано от собственик или конкурент',
      other: 'Друго',
    },
    noteLabel: 'Подробности (по желание)',
    send: 'Изпрати сигнала',
    thanks: 'Благодарим! Ще прегледаме ревюто.',
    already: 'Вече си подал сигнал за това ревю.',
    own: 'Не можеш да подадеш сигнал за собственото си ревю.',
  },

  auth: {
    title: 'Вход',
    intro: 'Въведи имейла си и ще ти изпратим 6-цифрен код. Без парола.',
    emailLabel: 'Имейл',
    emailPlaceholder: 'ime@primer.bg',
    emailInvalid: 'Провери имейла, нещо не е наред.',
    sendCode: 'Изпрати код',
    codeTitle: 'Провери пощата си',
    codeIntro: 'Изпратихме код на {email}. Валиден е 10 минути.',
    codeLabel: 'Код от имейла',
    verify: 'Влез',
    invalidCode: 'Кодът е грешен или е изтекъл.',
    attemptsExceeded: 'Твърде много грешни опити. Поискай нов код.',
    resend: 'Изпрати нов код',
    resendIn: 'Нов код след {seconds} с',
    changeEmail: 'Друг имейл',
    signInToReview: 'Влез, за да пишеш ревюта',
    signIn: 'Вход',
  },

  displayName: {
    title: 'Как да те наричаме?',
    intro: 'Името се показва до ревютата ти. Можеш да го смениш по всяко време.',
    label: 'Име',
    placeholder: 'напр. Мария от Лозенец',
    required: 'Напиши име.',
    continue: 'Продължи',
  },

  profile: {
    title: 'Профил',
    signedOutTitle: 'Твоите ревюта, на едно място',
    signedOutBody: 'Влез, за да пишеш ревюта и да помагаш на другите да намерят добра храна.',
    reviewCount: { one: '{count} ревю', other: '{count} ревюта' } as Plural,
    editName: 'Смени името',
    myReviews: 'Моите ревюта',
    noReviews: 'Още нямаш ревюта. Открий място и напиши първото си.',
    language: 'Език',
    signOut: 'Изход',
    deleteAccount: 'Изтрий профила',
    deleteConfirmTitle: 'Да изтрием ли профила?',
    deleteConfirmBody: 'Профилът и всичките ти ревюта ще бъдат изтрити завинаги.',
  },

  language: {
    bg: 'Български',
    en: 'English',
  },

  about: {
    title: 'За приложението',
    osm: '© сътрудници на OpenStreetMap',
    osmNote: 'Данните за местата идват от OpenStreetMap (лиценз ODbL).',
    version: 'Версия {version}',
  },

  dates: {
    today: 'днес',
    yesterday: 'вчера',
    daysAgo: { one: 'преди {count} ден', other: 'преди {count} дни' } as Plural,
    weeksAgo: { one: 'преди {count} седмица', other: 'преди {count} седмици' } as Plural,
    monthsAgo: { one: 'преди {count} месец', other: 'преди {count} месеца' } as Plural,
    yearsAgo: { one: 'преди {count} година', other: 'преди {count} години' } as Plural,
    visited: 'Посещение: {date}',
    months: [
      'януари', 'февруари', 'март', 'април', 'май', 'юни',
      'юли', 'август', 'септември', 'октомври', 'ноември', 'декември',
    ] as Twelve,
  },
};

export type Strings = typeof bg;

const en: Strings = {
  appName: 'Mestni',
  tagline: 'Food rated by people, not ads.',

  tabs: {
    discover: 'Discover',
    search: 'Search',
    map: 'Map',
    profile: 'Profile',
  },

  common: {
    retry: 'Try again',
    cancel: 'Cancel',
    save: 'Save',
    close: 'Close',
    delete: 'Delete',
    back: 'Back',
    loading: 'Loading…',
    all: 'All',
  },

  errors: {
    network: "Can't reach the server. Check your connection and try again.",
    generic: 'Something went wrong. Please try again.',
    rateLimited: 'Too many attempts. Wait a little and try again.',
    notFound: "We couldn't find this place.",
    unauthorized: 'Your session has expired. Please sign in again.',
    loadFailed: "We couldn't load the list.",
  },

  discover: {
    title: 'Where shall we eat today?',
    searchPlaceholder: 'Restaurant, mehana, café…',
    topIn: 'Top rated in {city}',
    empty: 'No places here yet. More are coming soon.',
    cityLabel: 'City',
    cuisineLabel: 'Cuisine',
  },

  search: {
    title: 'Search',
    fieldLabel: 'Search for a place',
    placeholder: 'e.g. Shtastlivetsa or Щастливеца',
    hint: 'Type in Latin or Cyrillic. Small typos are fine.',
    noResults: 'Nothing found for “{q}”.',
    resultsIn: 'Results in {city}',
  },

  filters: {
    cuisineEmpty: 'No “{cuisine}” places here.',
    clearCuisine: 'Show all cuisines',
  },

  near: {
    toggle: 'Near me',
    sortLabel: 'Sort',
    top: 'Top rated',
    radiusLabel: 'Distance from you',
    within: 'Within {distance} of you',
    locating: 'Finding your location…',
    empty: 'No places within {distance} of you.',
    widen: 'Search within {distance}',
    deniedTitle: "We can't see your location",
    denied: 'To show places around you, allow location access. We only use it while the app is open.',
    blocked: 'Location access is turned off for Mestni. You can allow it in your phone settings.',
    blockedWeb: 'Your browser is blocking location access. Allow it in the site settings and try again.',
    servicesOff: 'Location is turned off on your phone. Turn it on in settings and try again.',
    timeout: "We couldn't find you in time. Try again; it's quicker outdoors.",
    unavailable: "This device can't share its location.",
    allow: 'Allow access',
    openSettings: 'Open settings',
  },

  map: {
    myLocation: 'Show where I am',
    zoomIn: 'Showing the top {count} places. Zoom in to see them all.',
    listTop: 'Showing the top {count} places around.',
    none: 'No places in this area.',
    tooLarge: 'Zoom in to see places.',
    loading: 'Loading places…',
    webNote: 'The map is in the iPhone and Android app. Here you see the same places as a list.',
    noKeyNote: "The map isn't set up in this build yet. Here are the places as a list.",
    aroundCity: 'Places around central {city}',
    aroundYou: 'Places around you',
  },

  venue: {
    score: 'Score {score} out of 5',
    noScore: 'Not enough reviews yet',
    noScoreExplain: 'A score appears once a place has enough reviews. Yours helps.',
    reviews: { one: '{count} review', other: '{count} reviews' },
    writeReview: 'Write a review',
    editReview: 'Edit your review',
    yourReview: 'Your review',
    address: 'Address',
    phone: 'Phone',
    website: 'Website',
    hours: 'Opening hours',
    price: 'Prices',
    closed: 'Permanently closed',
    claimed: 'Verified by the owner',
    reviewsTitle: 'Reviews',
    noReviews: 'No reviews yet. Be the first.',
    loadMore: 'More reviews',
    distance: '{distance} away',
    location: 'Location',
    showOnMap: 'Show in your maps app',
    directions: 'Directions',
    directionsValue: 'How to get there',
  },

  rating: {
    labels: ['Poor', 'Fair', 'Good', 'Very good', 'Exceptional'],
    outOf: '{rating} out of 5',
  },

  review: {
    titleNew: 'New review',
    titleEdit: 'Edit review',
    ratingQuestion: 'How was it?',
    ratingRequired: 'Pick a rating from 1 to 5.',
    visitedOn: 'When did you go?',
    today: 'Today',
    yesterday: 'Yesterday',
    earlierDay: 'One day earlier',
    laterDay: 'One day later',
    bodyLabel: 'Tell us briefly (optional)',
    bodyPlaceholder: 'What did you eat, how was the service, would you go back?',
    submit: 'Publish',
    update: 'Save changes',
    delete: 'Delete review',
    deleteConfirmTitle: 'Delete this review?',
    deleteConfirmBody: "This can't be undone.",
    exists: 'You already reviewed this place. You can edit your review.',
    verified: 'Verified visit',
    report: 'Report',
    anonymous: 'Member',
    authorReviews: { one: '{count} review', other: '{count} reviews' },
  },

  report: {
    title: 'Report review',
    question: "What's wrong with it?",
    reasons: {
      spam: 'Spam or advertising',
      fake: 'Fake review',
      offensive: 'Offensive content',
      conflict_of_interest: 'Written by the owner or a competitor',
      other: 'Something else',
    },
    noteLabel: 'Details (optional)',
    send: 'Send report',
    thanks: "Thanks! We'll take a look at this review.",
    already: 'You already reported this review.',
    own: "You can't report your own review.",
  },

  auth: {
    title: 'Sign in',
    intro: "Enter your email and we'll send you a 6-digit code. No password.",
    emailLabel: 'Email',
    emailPlaceholder: 'name@example.com',
    emailInvalid: "That email doesn't look right.",
    sendCode: 'Send code',
    codeTitle: 'Check your email',
    codeIntro: 'We sent a code to {email}. It works for 10 minutes.',
    codeLabel: 'Code from the email',
    verify: 'Sign in',
    invalidCode: 'The code is wrong or has expired.',
    attemptsExceeded: 'Too many wrong attempts. Ask for a new code.',
    resend: 'Send a new code',
    resendIn: 'New code in {seconds} s',
    changeEmail: 'Use another email',
    signInToReview: 'Sign in to write reviews',
    signIn: 'Sign in',
  },

  displayName: {
    title: 'What should we call you?',
    intro: 'Your name appears next to your reviews. You can change it any time.',
    label: 'Name',
    placeholder: 'e.g. Maria from Lozenets',
    required: 'Please enter a name.',
    continue: 'Continue',
  },

  profile: {
    title: 'Profile',
    signedOutTitle: 'All your reviews in one place',
    signedOutBody: 'Sign in to write reviews and help others find good food.',
    reviewCount: { one: '{count} review', other: '{count} reviews' },
    editName: 'Change name',
    myReviews: 'My reviews',
    noReviews: 'No reviews yet. Find a place and write your first.',
    language: 'Language',
    signOut: 'Sign out',
    deleteAccount: 'Delete account',
    deleteConfirmTitle: 'Delete your account?',
    deleteConfirmBody: 'Your profile and all your reviews will be deleted for good.',
  },

  language: {
    bg: 'Български',
    en: 'English',
  },

  about: {
    title: 'About',
    osm: '© OpenStreetMap contributors',
    osmNote: 'Place data comes from OpenStreetMap (ODbL licence).',
    version: 'Version {version}',
  },

  dates: {
    today: 'today',
    yesterday: 'yesterday',
    daysAgo: { one: '{count} day ago', other: '{count} days ago' },
    weeksAgo: { one: '{count} week ago', other: '{count} weeks ago' },
    monthsAgo: { one: '{count} month ago', other: '{count} months ago' },
    yearsAgo: { one: '{count} year ago', other: '{count} years ago' },
    visited: 'Visited {date}',
    months: [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ],
  },
};

export type Locale = 'bg' | 'en';
export const LOCALES: readonly Locale[] = ['bg', 'en'];
export const strings: Record<Locale, Strings> = { bg, en };
