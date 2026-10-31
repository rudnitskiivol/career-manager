/**
 * Плитка следующего матча в хабе: эмблемы «против», турнир и дата, а под ней
 * полоса ближайших семи дней с отметками туров и кубка — как календарь над
 * кнопкой «Продолжить» в консольном карьерном режиме.
 */
import type { Club, ClubId, SeasonState } from '@core/index';
import {
  calendarDate,
  cupRounds,
  managedDivision,
  nextCupTie,
  nextFixtureFor,
  weekday,
} from '@core/index';
import { crestStyle } from '../crest.ts';
import { cupRoundLabel, dayMonth, WEEKDAY_SHORT } from '../format.ts';
import { Crest } from './Crest.tsx';

const DAYS_SHOWN = 7;

interface Upcoming {
  readonly date: number;
  readonly homeId: ClubId;
  readonly awayId: ClubId;
  readonly title: string;
}

/** Ближайший матч клуба: тур лиги или кубок, что раньше. */
function upcoming(season: SeasonState, clubId: ClubId): Upcoming | undefined {
  const league = nextFixtureFor(season, clubId);
  const cup = nextCupTie(season.cup, clubId);
  const options: Upcoming[] = [];
  if (league !== undefined) {
    options.push({ ...league, title: `${managedDivision(season).name} · тур ${league.round}` });
  }
  if (cup !== undefined) {
    options.push({ ...cup, title: `Кубок · ${cupRoundLabel(cup.round, cupRounds(season.world.clubs.length))}` });
  }
  return options.sort((a, b) => a.date - b.date)[0];
}

function Side({ club, note }: { readonly club: Club | undefined; readonly note: string }): React.JSX.Element {
  return (
    <div className="hero__side">
      {club !== undefined && <Crest club={club} size={72} />}
      <span>{club?.name ?? '—'}</span>
      <small>{note}</small>
    </div>
  );
}

export function NextMatch({ season, clubId }: { readonly season: SeasonState; readonly clubId: ClubId }): React.JSX.Element {
  const clubs = season.world.clubs;
  const match = upcoming(season, clubId);
  const home = clubs.find((club) => club.id === match?.homeId);
  const away = clubs.find((club) => club.id === match?.awayId);
  const leagueDays = new Set(
    season.fixtures
      .filter((fixture) => fixture.homeId === clubId || fixture.awayId === clubId)
      .map((fixture) => fixture.date),
  );
  const cupDays = new Set(
    season.cup.ties.filter((tie) => tie.homeId === clubId || tie.awayId === clubId).map((tie) => tie.date),
  );
  const days = Array.from({ length: DAYS_SHOWN }, (_, index) => season.date + index);
  // Цвета эмблем подсвечивают свою половину плитки: матч узнаётся по клубам.
  const glow = {
    '--hero-home': home === undefined ? undefined : crestStyle(home.id, home.shortName).primary,
    '--hero-away': away === undefined ? undefined : crestStyle(away.id, away.shortName).primary,
  } as React.CSSProperties;

  return (
    <section className="hero" aria-label="Следующий матч" style={glow}>
      <p className="hero__kicker">
        Следующий матч{match === undefined ? '' : ` · ${match.title} · ${dayMonth(match.date)}`}
      </p>
      {match === undefined ? (
        <p className="screen-header__note">Матчей в сезоне больше нет</p>
      ) : (
        <div className="hero__match">
          <Side club={home} note={home?.id === clubId ? 'Ваш клуб · дома' : 'Хозяева'} />
          <span className="hero__vs">VS</span>
          <Side club={away} note={away?.id === clubId ? 'Ваш клуб · в гостях' : 'Гости'} />
        </div>
      )}
      <ol className="days" aria-label="Ближайшие дни">
        {days.map((day) => (
          <li key={day} className="days__day" data-today={day === season.date}>
            <span>{WEEKDAY_SHORT[weekday(day)]}</span>
            <strong>{calendarDate(day).day}</strong>
            <span className={cupDays.has(day) ? 'days__mark days__mark--cup' : 'days__mark'}>
              {leagueDays.has(day) ? 'Матч' : cupDays.has(day) ? 'Кубок' : ''}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
