/**
 * Страны пакета и их пирамиды по `league_id` базы sofifa (FC 26). В базе нет
 * страны лиги, поэтому соответствие задано здесь. Из дивизиона вылетает
 * столько клубов, сколько поднимается из следующего (`promote` плюс один при
 * плей-офф) — иначе игра не загрузит пакет.
 */
export interface DivisionRule {
  readonly leagueId: string;
  readonly promote: number;
  readonly relegate: number;
  readonly playoff: boolean;
}

export interface CountryRule {
  /** id страны; совпадает с id нации её игроков. */
  readonly id: string;
  /** Нация в базе — `nationality_name`. */
  readonly nationality: string;
  readonly divisions: readonly DivisionRule[];
}

const top = (leagueId: string): DivisionRule => ({ leagueId, promote: 0, relegate: 0, playoff: false });

export const COUNTRIES: readonly CountryRule[] = [
  {
    id: 'england',
    nationality: 'England',
    divisions: [
      { leagueId: '13', promote: 0, relegate: 3, playoff: false },
      { leagueId: '14', promote: 2, relegate: 3, playoff: true },
      { leagueId: '60', promote: 2, relegate: 4, playoff: true },
      { leagueId: '61', promote: 3, relegate: 0, playoff: true },
    ],
  },
  {
    id: 'germany',
    nationality: 'Germany',
    divisions: [
      { leagueId: '19', promote: 0, relegate: 2, playoff: false },
      { leagueId: '20', promote: 2, relegate: 2, playoff: false },
      { leagueId: '2076', promote: 2, relegate: 0, playoff: false },
    ],
  },
  {
    id: 'spain',
    nationality: 'Spain',
    divisions: [
      { leagueId: '53', promote: 0, relegate: 3, playoff: false },
      { leagueId: '54', promote: 2, relegate: 0, playoff: true },
    ],
  },
  {
    id: 'italy',
    nationality: 'Italy',
    divisions: [
      { leagueId: '31', promote: 0, relegate: 3, playoff: false },
      { leagueId: '32', promote: 2, relegate: 0, playoff: true },
    ],
  },
  {
    id: 'france',
    nationality: 'France',
    divisions: [
      { leagueId: '16', promote: 0, relegate: 2, playoff: false },
      { leagueId: '17', promote: 2, relegate: 0, playoff: false },
    ],
  },
  { id: 'netherlands', nationality: 'Netherlands', divisions: [top('10')] },
  { id: 'portugal', nationality: 'Portugal', divisions: [top('308')] },
  { id: 'belgium', nationality: 'Belgium', divisions: [top('4')] },
  { id: 'turkiye', nationality: 'Türkiye', divisions: [top('68')] },
  { id: 'scotland', nationality: 'Scotland', divisions: [top('50')] },
  { id: 'austria', nationality: 'Austria', divisions: [top('80')] },
  { id: 'switzerland', nationality: 'Switzerland', divisions: [top('189')] },
  { id: 'denmark', nationality: 'Denmark', divisions: [top('1')] },
  { id: 'norway', nationality: 'Norway', divisions: [top('41')] },
  { id: 'sweden', nationality: 'Sweden', divisions: [top('56')] },
  { id: 'poland', nationality: 'Poland', divisions: [top('66')] },
  { id: 'romania', nationality: 'Romania', divisions: [top('330')] },
  { id: 'saudi-arabia', nationality: 'Saudi Arabia', divisions: [top('350')] },
  { id: 'united-states', nationality: 'United States', divisions: [top('39')] },
  { id: 'argentina', nationality: 'Argentina', divisions: [top('353')] },
  { id: 'brazil', nationality: 'Brazil', divisions: [top('7')] },
  { id: 'korea-republic', nationality: 'Korea Republic', divisions: [top('83')] },
  { id: 'china-pr', nationality: 'China PR', divisions: [top('2012')] },
  { id: 'republic-of-ireland', nationality: 'Republic of Ireland', divisions: [top('65')] },
];

/**
 * Набор по умолчанию — все европейские страны базы: пять топ-лиг с их
 * пирамидами и высшие лиги остальных. Страны других континентов игра
 * отправила бы в еврокубки, поэтому они только по явному --countries.
 */
export const DEFAULT_COUNTRIES = [
  'england',
  'germany',
  'spain',
  'italy',
  'france',
  'netherlands',
  'portugal',
  'belgium',
  'turkiye',
  'scotland',
  'austria',
  'switzerland',
  'denmark',
  'norway',
  'sweden',
  'poland',
  'romania',
  'republic-of-ireland',
];
