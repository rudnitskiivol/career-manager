/**
 * Нации для пакета из базы EA FC: русское название и упрощённый флаг по
 * названию нации в базе. Флаг укладывается в узоры игры (полосы, кресты,
 * диагональ) — гербы и звёзды не рисуются. Нация без записи получает
 * английское название и цвета от хэша имени.
 */
import type { FlagPattern } from '../../src/core/index.ts';

export interface NationStyle {
  readonly name: string;
  readonly colors: readonly string[];
  readonly pattern: FlagPattern;
}

const W = '#ffffff';
const RED = '#d52b1e';
const BLUE = '#0039a6';
const NAVY = '#012169';
const GREEN = '#009b3a';
const YELLOW = '#fcd116';
const BLACK = '#000000';
const SKY = '#74acdf';
const ORANGE = '#ff8200';

const h = (colors: readonly string[]): Omit<NationStyle, 'name'> => ({ colors, pattern: 'horizontal' });
const v = (colors: readonly string[]): Omit<NationStyle, 'name'> => ({ colors, pattern: 'vertical' });
const n = (colors: readonly string[]): Omit<NationStyle, 'name'> => ({ colors, pattern: 'nordic' });
const x = (colors: readonly string[]): Omit<NationStyle, 'name'> => ({ colors, pattern: 'cross' });
const o = (colors: readonly string[]): Omit<NationStyle, 'name'> => ({ colors, pattern: 'disc' });
const d = (colors: readonly string[]): Omit<NationStyle, 'name'> => ({ colors, pattern: 'diagonal' });

const TABLE: Record<string, readonly [string, Omit<NationStyle, 'name'>]> = {
  England: ['Англия', x([W, '#ce1124'])],
  Germany: ['Германия', h([BLACK, '#dd0000', '#ffce00'])],
  Argentina: ['Аргентина', h([SKY, W, SKY])],
  Spain: ['Испания', h(['#aa151b', '#f1bf00', '#aa151b'])],
  France: ['Франция', v(['#002654', W, '#ce1126'])],
  Brazil: ['Бразилия', d([GREEN, '#fedf00'])],
  Italy: ['Италия', v(['#009246', W, '#ce2b37'])],
  Netherlands: ['Нидерланды', h(['#ae1c28', W, '#21468b'])],
  Norway: ['Норвегия', n(['#ba0c2f', W, '#00205b'])],
  'United States': ['США', h(['#b22234', W, '#3c3b6e'])],
  'Korea Republic': ['Южная Корея', h([W, '#cd2e3a', '#0047a0'])],
  Sweden: ['Швеция', n(['#006aa7', '#fecc00'])],
  'China PR': ['Китай', h(['#ee1c25', '#ffff00'])],
  Denmark: ['Дания', n(['#c8102e', W])],
  'Republic of Ireland': ['Ирландия', v(['#169b62', W, ORANGE])],
  'Saudi Arabia': ['Саудовская Аравия', h(['#006c35', W])],
  Portugal: ['Португалия', v(['#046a38', '#da291c'])],
  Poland: ['Польша', h([W, '#dc143c'])],
  Belgium: ['Бельгия', v([BLACK, '#fdda24', '#ef3340'])],
  Australia: ['Австралия', d([NAVY, '#e4002b'])],
  India: ['Индия', h(['#ff9933', W, '#138808'])],
  Romania: ['Румыния', v(['#002b7f', '#fcd116', '#ce1126'])],
  Austria: ['Австрия', h(['#ed2939', W, '#ed2939'])],
  'Türkiye': ['Турция', h(['#e30a17', W])],
  Scotland: ['Шотландия', d(['#005eb8', W])],
  Uruguay: ['Уругвай', h([W, '#0038a8', W])],
  Switzerland: ['Швейцария', x(['#da291c', W])],
  Colombia: ['Колумбия', h(['#fcd116', '#003893', '#ce1126'])],
  Chile: ['Чили', h([W, '#d52b1e'])],
  Croatia: ['Хорватия', h(['#ff0000', W, '#171796'])],
  Paraguay: ['Парагвай', h(['#d52b1e', W, '#0038a8'])],
  Nigeria: ['Нигерия', v(['#008751', W, '#008751'])],
  "Côte d'Ivoire": ['Кот-д’Ивуар', v([ORANGE, W, '#009e60'])],
  Wales: ['Уэльс', h([W, '#00b140'])],
  Morocco: ['Марокко', h(['#c1272d', '#006233', '#c1272d'])],
  Senegal: ['Сенегал', v(['#00853f', '#fdef42', '#e31b23'])],
  Ghana: ['Гана', h(['#ce1126', '#fcd116', '#006b3f'])],
  Ecuador: ['Эквадор', h(['#ffdd00', '#034ea2', '#ed1c24'])],
  Serbia: ['Сербия', h(['#c6363c', '#0c4076', W])],
  Venezuela: ['Венесуэла', h(['#ffcc00', '#00247d', '#cf142b'])],
  Peru: ['Перу', v(['#d91023', W, '#d91023'])],
  Greece: ['Греция', n(['#0d5eaf', W])],
  Japan: ['Япония', o([W, '#bc002d'])],
  Ukraine: ['Украина', h(['#0057b7', '#ffd700'])],
  Czechia: ['Чехия', d([W, '#d7141a', '#11457e'])],
  Canada: ['Канада', v(['#d80621', W, '#d80621'])],
  Finland: ['Финляндия', n([W, '#002f6c'])],
  Cameroon: ['Камерун', v(['#007a5e', '#ce1126', '#fcd116'])],
  'Northern Ireland': ['Северная Ирландия', x([W, '#cc0000'])],
  Bolivia: ['Боливия', h(['#d52b1e', '#f9e300', '#007934'])],
  Mali: ['Мали', v(['#14b53a', '#fcd116', '#ce1126'])],
  Kosovo: ['Косово', h(['#244aa5', '#d0a650', '#244aa5'])],
  'Bosnia and Herzegovina': ['Босния и Герцеговина', d(['#002395', '#fecb00'])],
  Hungary: ['Венгрия', h(['#ce2939', W, '#477050'])],
  Iceland: ['Исландия', n(['#02529c', W, '#dc1e35'])],
  Algeria: ['Алжир', v(['#006233', W])],
  Albania: ['Албания', h(['#e41e20', BLACK, '#e41e20'])],
  Slovakia: ['Словакия', h([W, '#0b4ea2', '#ee1c25'])],
  'New Zealand': ['Новая Зеландия', d(['#00247d', '#cc142b'])],
  Slovenia: ['Словения', h([W, '#005ce6', '#ed1c24'])],
  'Congo DR': ['ДР Конго', d(['#007fff', '#f7d618', '#ce1021'])],
  Mexico: ['Мексика', v(['#006847', W, '#ce1126'])],
  Jamaica: ['Ямайка', d(['#009b3a', BLACK, '#fed100'])],
  Gambia: ['Гамбия', h(['#ce1126', '#0c1c8c', '#3a7728'])],
  Guinea: ['Гвинея', v(['#ce1126', '#fcd116', '#009460'])],
  Georgia: ['Грузия', x([W, '#ff0000'])],
  Tunisia: ['Тунис', o(['#e70013', '#e70013', W])],
  Suriname: ['Суринам', h(['#377e3f', '#b40a2d', '#377e3f'])],
  Angola: ['Ангола', h(['#cc092f', BLACK])],
  Qatar: ['Катар', v([W, '#8a1538'])],
  'Cabo Verde': ['Кабо-Верде', h(['#003893', W, '#cf2027'])],
  'Burkina Faso': ['Буркина-Фасо', h(['#ef2b2d', '#009e49'])],
  Cyprus: ['Кипр', h([W, '#d57800', W])],
  Montenegro: ['Черногория', h(['#c40308', '#d4af3a', '#c40308'])],
  'Guinea-Bissau': ['Гвинея-Бисау', v(['#ce1126', '#fcd116', '#009e49'])],
  Bulgaria: ['Болгария', h([W, '#00966e', '#d62612'])],
  Israel: ['Израиль', h(['#0038b8', W, '#0038b8'])],
  Togo: ['Того', h(['#006a4e', '#ffce00', '#006a4e'])],
  Russia: ['Россия', h([W, BLUE, RED])],
  'North Macedonia': ['Северная Македония', o(['#d20000', '#ffe600'])],
  'Sierra Leone': ['Сьерра-Леоне', h(['#1eb53a', W, '#0072c6'])],
  Zimbabwe: ['Зимбабве', h(['#006400', '#ffd200', '#d40000'])],
  'South Africa': ['ЮАР', d(['#007a4d', '#ffb612', '#de3831'])],
  Congo: ['Конго', d(['#009543', '#fbde4a', '#dc241f'])],
  Luxembourg: ['Люксембург', h(['#ed2939', W, '#00a1de'])],
  Panama: ['Панама', d([W, '#da121a', '#072357'])],
  Curacao: ['Кюрасао', h(['#002b7f', '#f9e814', '#002b7f'])],
  Azerbaijan: ['Азербайджан', h(['#00b5e2', '#ef3340', '#509e2f'])],
  Haiti: ['Гаити', h(['#00209f', '#d21034'])],
  Indonesia: ['Индонезия', h(['#ce1126', W])],
  Syria: ['Сирия', h(['#ce1126', W, BLACK])],
  Iraq: ['Ирак', h(['#ce1126', W, BLACK])],
  Comoros: ['Коморы', h(['#ffd100', W, '#3a75c4'])],
  'Costa Rica': ['Коста-Рика', h(['#002b7f', '#ce1126', '#002b7f'])],
  Kenya: ['Кения', h([BLACK, '#bb0000', '#006600'])],
  Honduras: ['Гондурас', h(['#0073cf', W, '#0073cf'])],
  'Equatorial Guinea': ['Экваториальная Гвинея', h(['#3e9a00', W, '#e32118'])],
  'United Arab Emirates': ['ОАЭ', h(['#00732f', W, BLACK])],
  Egypt: ['Египет', h(['#ce1126', W, BLACK])],
  Gabon: ['Габон', h(['#009e60', '#fcd116', '#3a75c4'])],
  Mauritania: ['Мавритания', h(['#d01c1f', '#00a95c', '#d01c1f'])],
  Lithuania: ['Литва', h(['#fdb913', '#006a44', '#c1272d'])],
  Armenia: ['Армения', h(['#d90012', '#0033a0', '#f2a800'])],
  Estonia: ['Эстония', h(['#0072ce', BLACK, W])],
  Latvia: ['Латвия', h(['#9e3039', W, '#9e3039'])],
  Iran: ['Иран', h(['#239f40', W, '#da0000'])],
  Belarus: ['Беларусь', h(['#c8313e', '#4aa657'])],
  Moldova: ['Молдова', v(['#0046ae', '#ffd200', '#cc092f'])],
  Malta: ['Мальта', v([W, '#cf142b'])],
  'Faroe Islands': ['Фарерские острова', n([W, '#0065bd', '#ef303e'])],
  Uzbekistan: ['Узбекистан', h(['#0099b5', W, '#1eb53a'])],
  Zambia: ['Замбия', v(['#198a00', '#de2010', BLACK])],
};

/** id нации в пакете: латиница, цифры и дефис из названия базы. */
export function nationId(source: string): string {
  return source
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function hash(text: string): number {
  let value = 2166136261;
  for (const char of text) {
    value = Math.imul(value ^ (char.codePointAt(0) as number), 16777619) >>> 0;
  }
  return value;
}

const FALLBACK_COLORS = [RED, BLUE, GREEN, YELLOW, BLACK, W, '#7a1f3d', '#00843d', '#ff6f00', '#1e88e5'];

export function nationStyle(source: string): NationStyle {
  const known = TABLE[source];
  if (known !== undefined) {
    return { name: known[0], ...known[1] };
  }
  const seed = hash(source);
  const first = FALLBACK_COLORS[seed % FALLBACK_COLORS.length] as string;
  let second = FALLBACK_COLORS[(seed >>> 8) % FALLBACK_COLORS.length] as string;
  if (second === first) {
    second = first === W ? RED : W;
  }
  return { name: source, colors: [first, second], pattern: (seed >>> 16) % 2 === 0 ? 'horizontal' : 'vertical' };
}
