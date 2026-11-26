/**
 * Тексты писем. Ядро хранит в письме коды и ссылки, здесь из них собираются
 * тема и текст: клуб и матч берутся из сезона, имя игрока — из самого письма.
 */
import type { CupState, EuropeNames, Letter, MailCategory, SeasonState } from '@core/index';
import {
  allDivisions,
  euroFormat,
  isAwaitingReply,
  isDecidingLeg,
  PLEDGE_ROUNDS,
  PLEDGE_STARTS,
  tieLegs,
  tieWinner,
} from '@core/index';
import type { EuroMatch } from './europe.ts';
import { bracketStage, DEFAULT_EURO_NAMES, euroMatches, euroStageLabel, euroZone, STAGE_LABELS } from './europe.ts';
import {
  careerEventLabel,
  dayMonth,
  departureLabel,
  money,
  plural,
  positionLabel,
  ratingText,
  score,
} from './format.ts';

export const CATEGORY_LABELS: Record<MailCategory, string> = {
  board: 'Совет',
  transfers: 'Трансферы',
  squad: 'Состав',
  league: 'Лига',
};

export interface LetterText {
  readonly subject: string;
  readonly body: string;
}

const WINDOW_NAMES = { summer: 'летнее', winter: 'зимнее', closed: 'трансферное' } as const;

export function letterText(letter: Letter, season: SeasonState, europe: EuropeNames = DEFAULT_EURO_NAMES): LetterText {
  const club = (id: string | undefined) =>
    season.world.clubs.find((one) => one.id === id)?.name ?? id ?? '';
  const player = letter.playerName ?? letter.playerId ?? '';
  const value = letter.value ?? 0;
  const window = WINDOW_NAMES[letter.window ?? 'closed'];
  // Срок упоминается, только пока на письмо ещё можно ответить.
  const deadline = (tail: string) =>
    isAwaitingReply(letter) ? ` Ответить нужно до ${dayMonth(letter.dueDay ?? letter.day)}${tail}.` : '';

  switch (letter.kind) {
    case 'offer-received':
      return {
        subject: `${club(letter.clubId)} хочет купить игрока: ${player}`,
        body: `${club(letter.clubId)} предлагает ${money(value)} за игрока ${player}.${deadline(' — после этого предложение снимается')}`,
      };
    case 'window-opened':
      return {
        subject: `Открылось ${window} трансферное окно`,
        body: `Окно открыто ${value} ${plural(value, 'день', 'дня', 'дней')}: можно покупать, продавать и брать в аренду.`,
      };
    case 'window-deadline':
      return {
        subject: `Последний день: ${window} окно закрывается`,
        body: 'Сегодня последний день трансферного окна. Неотвеченные предложения после него снимаются.',
      };
    case 'window-closed':
      return {
        subject: `Закрылось ${window} окно`,
        body: 'Переходы до следующего окна невозможны.',
      };
    case 'player-injured':
      return {
        subject: `Травма: ${player}`,
        body: `${player} выбывает на ${value} ${plural(value, 'день', 'дня', 'дней')}.`,
      };
    case 'player-recovered':
      return {
        subject: `${player} снова в строю`,
        body: `${player} восстановился после травмы и готов играть.`,
      };
    case 'player-suspended':
      return {
        subject: `Дисквалификация: ${player}`,
        body: `${player} пропустит ${value} ${plural(value, 'матч', 'матча', 'матчей')}.`,
      };
    case 'player-departed':
      return {
        subject: `${player} покинул клуб`,
        body: `${player}: ${letter.departure === undefined ? 'ушёл' : departureLabel(letter.departure)}.`,
      };
    case 'contracts-expiring':
      return {
        subject: `Истекают контракты: ${value}`,
        body: `У ${value} ${plural(value, 'игрока', 'игроков', 'игроков')} контракт заканчивается этим летом. С сегодняшнего дня другие клубы могут договориться с ними о бесплатном переходе — продлите нужных в разделе «Состав».`,
      };
    case 'pre-contract':
      return {
        subject: `${player} уйдёт в ${club(letter.clubId)}`,
        body: `${club(letter.clubId)} договорился с игроком ${player} о бесплатном переходе: его контракт истекает, и летом он уйдёт. Продлить его уже нельзя.`,
      };
    case 'player-retiring':
      return {
        subject: `${player} завершит карьеру летом`,
        body: `${player} (${value}) объявил, что после сезона заканчивает играть. Он доиграет сезон за клуб, но продать его уже нельзя — пора искать замену.`,
      };
    case 'transfer-request':
      return {
        subject: `${player} просит трансфер`,
        body: `${player} несчастлив в клубе (мораль ${value}) и хочет уйти. Продлевать контракт он не станет, а другие клубы знают, что его можно купить дешевле. Поднять настроение помогут игровое время и победы.`,
      };
    case 'player-request':
      return {
        subject: `${player} просит места в составе`,
        body: `${player} недоволен игровым временем (мораль ${value}). Пообещайте место — он воспрянет, но слово придётся сдержать: ${PLEDGE_STARTS} матча в старте за ${PLEDGE_ROUNDS} туров. Отказ или молчание ударят по морали.${deadline('')}`,
      };
    case 'pledge-kept':
      return {
        subject: `${player}: обещание выполнено`,
        body: `${player} получил обещанное игровое время и доволен.`,
      };
    case 'pledge-broken':
      return {
        subject: `${player}: обещание нарушено`,
        body: `${player} так и не получил обещанного места в составе. Мораль резко упала.`,
      };
    case 'press-conference': {
      const fixture = season.fixtures.find((one) => one.id === letter.fixtureId);
      const line =
        fixture === undefined
          ? club(letter.clubId)
          : `${club(fixture.homeId)} — ${club(fixture.awayId)} ${score(fixture.result)}`;
      return {
        subject: `Пресс-конференция: ${line}`,
        body: `Журналисты ждут комментария после матча ${line}. Похвала команде, требование большего или молчание по-разному отзовутся в раздевалке и у совета.${deadline('')}`,
      };
    }
    case 'cup-result': {
      const cup = cupOfTie(season, letter.fixtureId);
      const tie = cup?.ties.find((one) => one.id === letter.fixtureId);
      const line =
        tie === undefined
          ? club(letter.clubId)
          : `${club(tie.homeId)} — ${club(tie.awayId)} ${score(tie.result)}${
              tie.penalties === undefined ? '' : ` (пен. ${tie.penalties.home}:${tie.penalties.away})`
            }`;
      const won = value === 1;
      const final = tie !== undefined && cup?.winnerId !== undefined && tie.winnerId === cup.winnerId;
      return {
        subject: `Кубок: ${won ? (final ? 'трофей наш!' : 'проходим дальше') : 'вылет'} — ${line}`,
        body: won
          ? final
            ? `Финал выигран: ${line}. Кубок едет в клуб.`
            : `Матч кубка: ${line}. Ждём жребия следующего раунда.`
          : `Матч кубка: ${line}. Борьба за трофей в этом сезоне окончена.`,
      };
    }
    case 'cup-draw': {
      const tie = cupOfTie(season, letter.fixtureId)?.ties.find((one) => one.id === letter.fixtureId);
      return {
        subject: `Жребий кубка: ${club(letter.clubId)}`,
        body: `Соперник в кубке — ${club(letter.clubId)}${tie === undefined ? '' : `, ${dayMonth(tie.date)}`}.`,
      };
    }
    case 'euro-result': {
      const match = euroMatchOf(season, letter.fixtureId);
      if (match === undefined) {
        return { subject: `Еврокубок: матч с ${club(letter.clubId)}`, body: 'Матч прошлого сезона.' };
      }
      const { kind, cup, fixture } = match;
      const name = europe[kind];
      const line = `${club(fixture.homeId)} — ${club(fixture.awayId)} ${score(fixture.result)}${
        fixture.penalties === undefined ? '' : ` (пен. ${fixture.penalties.home}:${fixture.penalties.away})`
      }`;
      return {
        subject: `${name}: ${line}`,
        body: `${capitalized(euroStageLabel(cup, fixture))}: ${line}. ${euroOutcome(match, season.managedClubId)}`.trim(),
      };
    }
    case 'euro-draw': {
      const match = euroMatchOf(season, letter.fixtureId);
      const name = match === undefined ? 'Еврокубок' : europe[match.kind];
      const stage = match === undefined ? 'следующая стадия' : euroStageLabel(match.cup, match.fixture).replace(/, первый матч$/, '');
      return {
        subject: `${name}: соперник — ${club(letter.clubId)}`,
        body: `${capitalized(stage)}: соперник — ${club(letter.clubId)}${
          match === undefined ? '' : `, первый матч ${dayMonth(match.fixture.date)}`
        }.`,
      };
    }
    case 'match-result': {
      const fixture = season.fixtures.find((one) => one.id === letter.fixtureId);
      const line =
        fixture === undefined
          ? club(letter.clubId)
          : `${club(fixture.homeId)} — ${club(fixture.awayId)} ${score(fixture.result)}`;
      const bestId = fixture?.playerOfMatch;
      const best = fixture?.ratings?.find((one) => one.playerId === bestId);
      const names = new Map(
        season.world.clubs.flatMap((one) => one.squad.map((p) => [p.id, p.name] as const)),
      );
      const star =
        bestId === undefined
          ? ''
          : ` Игрок матча — ${names.get(bestId) ?? bestId}${best === undefined ? '' : ` (${ratingText(best.rating)})`}.`;
      return { subject: line, body: `Тур ${fixture?.round ?? ''}: ${line}.${star}` };
    }
    case 'season-summary':
      return {
        subject: 'Итоги сезона',
        body: `Чемпион — ${club(letter.clubId)}. Ваш клуб занял ${value}-е место.`,
      };
    case 'development-summary': {
      const growth = season.history.at(-1)?.growth ?? [];
      const down = growth.filter((one) => one.after < one.before).length;
      const best = growth[0];
      const worst = growth.at(-1);
      const line = (one: { playerName: string; before: number; after: number } | undefined) =>
        one === undefined ? '' : `${one.playerName} ${one.before} → ${one.after}`;
      return {
        subject: 'Итоги развития за межсезонье',
        body: `Прибавили ${value}, сдали ${down}. Лучший рост: ${line(best)}. Сильнее всех сдал: ${line(worst)}. Подробно — в разделе «Сезон».`,
      };
    }
    case 'division-move': {
      // К моменту письма клуб уже в новом дивизионе: название берётся из мира.
      const division = allDivisions(season.world).find((one) => one.clubIds.includes(letter.clubId ?? ''));
      const where = division === undefined ? '' : ` В новом сезоне — ${division.name}.`;
      return value > 0
        ? { subject: `Повышение: ${club(letter.clubId)} идёт наверх`, body: `${club(letter.clubId)} завоевал повышение в классе.${where}` }
        : { subject: `Вылет: ${club(letter.clubId)} опускается`, body: `${club(letter.clubId)} покидает дивизион.${where}` };
    }
    case 'playoff-draw': {
      const fixture = season.fixtures.find((one) => one.id === letter.fixtureId);
      const stage = value === 2 ? 'финал' : 'полуфинал';
      return {
        subject: `Плей-офф: ${stage} против ${club(letter.clubId)}`,
        body: `${stage[0]?.toUpperCase() ?? ''}${stage.slice(1)} плей-офф за путёвку наверх — ${club(letter.clubId)}${fixture === undefined ? '' : `, ${dayMonth(fixture.date)}, ${fixture.homeId === season.managedClubId ? 'дома' : 'в гостях'}`}.`,
      };
    }
    case 'playoff-result': {
      const fixture = season.fixtures.find((one) => one.id === letter.fixtureId);
      const line =
        fixture === undefined
          ? club(letter.clubId)
          : `${club(fixture.homeId)} — ${club(fixture.awayId)} ${score(fixture.result)}${
              fixture.penalties === undefined ? '' : ` (пен. ${fixture.penalties.home}:${fixture.penalties.away})`
            }`;
      const final = fixture?.round === 2;
      const won = value === 1;
      return {
        subject: `Плей-офф: ${won ? (final ? 'повышение!' : 'выходим в финал') : 'вылет из плей-офф'} — ${line}`,
        body: won
          ? final
            ? `Финал плей-офф выигран: ${line}. В новом сезоне клуб играет дивизионом выше.`
            : `Полуфинал плей-офф: ${line}. Впереди финал за путёвку наверх.`
          : `Плей-офф: ${line}. Путёвку наверх в этом сезоне взять не удалось.`,
      };
    }
    case 'objective-set':
      return {
        subject: `Задача совета: место не ниже ${value}-го`,
        body: `Совет ${club(letter.clubId)} ждёт по итогам сезона место не ниже ${value}-го.${goalsNote(season)}`,
      };
    case 'career-event':
      return {
        subject: `Совет: ${letter.careerEvent === undefined ? 'решение' : careerEventLabel(letter.careerEvent)}`,
        body: `${club(letter.clubId)}. Доверие совета: ${value}.`,
      };
    case 'job-offer':
      return {
        subject: `Предложение работы: ${club(letter.clubId)}`,
        body: `${club(letter.clubId)} приглашает вас главным тренером. Задача — место не ниже ${value}-го.${deadline('')}`,
      };
    case 'scout-report':
      return {
        subject: `Отчёт скаута: ${value} ${plural(value, 'талант', 'таланта', 'талантов')}`,
        body: `Скаут прислал отчёт о ${value} ${plural(value, 'молодом игроке', 'молодых игроках', 'молодых игроках')}. Решите в разделе «Академия», кого подписать: через 30 дней находки уйдут к другим.`,
      };
    case 'release-clause':
      return {
        subject: `${player} ушёл по отступным`,
        body: `${club(letter.clubId)} заплатил отступные ${money(value)} — ${player} перешёл, не спрашивая клуб.`,
      };
    case 'scout-player':
      return {
        subject: `Отчёт скаута: ${player}`,
        body: `Скаут закончил отчёт по игроку ${player} (${club(letter.clubId)}): сила, потенциал и атрибуты теперь известны точно.`,
      };
    case 'dev-position':
      return {
        subject: `${player} освоил новую позицию`,
        body: `По плану развития ${player} освоил позицию «${positionLabel(letter.position ?? 'CM')}»: теперь она знакомая, штраф за неё меньше. Сделать её основной можно в карточке игрока.`,
      };
    case 'academy-left':
      return {
        subject: `${player} покинул академию`,
        body: `${player} вырос из академии, так и не получив места в основе, и ушёл.`,
      };
  }
}

const RESOLUTION_LABELS = {
  accepted: 'принято',
  rejected: 'отклонено',
  expired: 'просрочено',
} as const;

/** Статус письма со сроком: ждёт ответа, принято, отклонено, просрочено. */
export function letterStatus(letter: Letter): string | undefined {
  if (letter.resolution !== undefined) {
    return RESOLUTION_LABELS[letter.resolution];
  }
  return letter.dueDay === undefined ? undefined : `ответить до ${dayMonth(letter.dueDay)}`;
}

/** Кубок, в котором сыграна пара письма: у каждой страны свои кубки. */
function cupOfTie(season: SeasonState, tieId: string | undefined): CupState | undefined {
  return season.cups.find((cup) => cup.ties.some((tie) => tie.id === tieId));
}

function euroMatchOf(season: SeasonState, fixtureId: string | undefined): EuroMatch | undefined {
  return euroMatches(season.europe).find((match) => match.fixture.id === fixtureId);
}

/** Что матч значит для клуба: итог пары, этапа лиги или ничего особого. */
function euroOutcome({ cup, fixture }: EuroMatch, clubId: string): string {
  if (isDecidingLeg(cup, fixture)) {
    const winner = tieWinner(tieLegs(cup, fixture));
    if (fixture.neutral === true) {
      return winner === clubId ? 'Трофей наш!' : 'Финал проигран.';
    }
    return winner === clubId ? 'Клуб проходит дальше.' : 'Клуб выбывает из турнира.';
  }
  // Последний тур этапа лиги: посев уже известен, и место решает судьбу клуба.
  const position = fixture.competitionId === cup.id ? (cup.seeds?.indexOf(clubId) ?? -1) + 1 : 0;
  if (position === 0 || !euroFormat(cup.entrants.length).leaguePhase) {
    return '';
  }
  const zone = euroZone(cup, position);
  const verdict = zone === 'direct' ? `клуб выходит сразу в ${STAGE_LABELS[bracketStage(cup)]}` : zone === 'playoff' ? 'клуб сыграет в стыках' : 'клуб выбывает';
  return `Этап лиги окончен: ${position}-е место, ${verdict}.`;
}

function capitalized(text: string): string {
  return `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`;
}

/** Упоминание дополнительных задач совета в письме о задачах сезона. */
function goalsNote(season: SeasonState): string {
  const count = season.career.objective.goals?.length ?? 0;
  return count === 0
    ? ''
    : ` Ещё ${count} ${plural(count, 'задача', 'задачи', 'задач')} — в разделе «Совет»: от них тоже зависит доверие.`;
}
