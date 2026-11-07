/**
 * Плитка следующего матча в хабе: эмблемы «против», турнир и дата, а под ней
 * полоса ближайших семи дней с отметками туров, плей-офф, кубков и еврокубков — как календарь над
 * кнопкой «Продолжить» в консольном карьерном режиме.
 */
import type { Club, ClubId, EuropeNames, SeasonState } from '@core/index';
import { calendarDate, weekday } from '@core/index';
import { crestStyle } from '../crest.ts';
import { dayMonth, WEEKDAY_SHORT } from '../format.ts';
import type { CompetitionKind } from '../competitions.ts';
import { clubMatches } from '../competitions.ts';
import { Crest } from './Crest.tsx';

const DAYS_SHOWN = 7;

const DAY_LABELS: Record<CompetitionKind | 'none', string> = {
  none: '',
  league: 'Матч',
  playoff: 'Плей-офф',
  cup: 'Кубок',
  'league-cup': 'К. лиги',
  euro: 'Европа',
};

function dayMark(kind: CompetitionKind | undefined): string {
  return kind === undefined || kind === 'league' ? 'days__mark' : 'days__mark days__mark--cup';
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

export function NextMatch({
  season,
  clubId,
  europe,
}: {
  readonly season: SeasonState;
  readonly clubId: ClubId;
  readonly europe: EuropeNames;
}): React.JSX.Element {
  const clubs = season.world.clubs;
  const matches = clubMatches(season, clubId, europe);
  const match = matches.find((one) => one.result === undefined);
  const home = clubs.find((club) => club.id === match?.homeId);
  const away = clubs.find((club) => club.id === match?.awayId);
  const byDay = new Map(matches.map((one) => [one.date, one]));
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
            <span className={dayMark(byDay.get(day)?.kind)}>{DAY_LABELS[byDay.get(day)?.kind ?? 'none']}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
