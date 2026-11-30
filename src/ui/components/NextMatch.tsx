/**
 * Плитка следующего матча в хабе: эмблемы «против», турнир и дата, а под ней
 * полоса ближайших семи дней с отметками туров, плей-офф, кубков и еврокубков — как календарь над
 * кнопкой «Продолжить» в консольном карьерном режиме.
 */
import type { Club, ClubId, EuropeNames, SeasonState } from '@core/index';
import { calendarDate, weekday } from '@core/index';
import { crestStyle } from '../crest.ts';
import { dayMonth, weekdayShort } from '../format.ts';
import type { CompetitionKind } from '../competitions.ts';
import { clubMatches } from '../competitions.ts';
import { Crest } from './Crest.tsx';
import { useI18n } from '../i18n/index.ts';

const DAYS_SHOWN = 7;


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
  const { t } = useI18n();
  const dayLabel = (kind: CompetitionKind | undefined) => (kind === undefined ? '' : t(`hub.day.${kind}`));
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
    <section className="hero" aria-label={t('hub.next.title')} style={glow}>
      <p className="hero__kicker">
        {match === undefined
          ? t('hub.next.title')
          : t('hub.next.kicker', { title: match.title, date: dayMonth(match.date) })}
      </p>
      {match === undefined ? (
        <p className="screen-header__note">{t('hub.next.none')}</p>
      ) : (
        <div className="hero__match">
          <Side club={home} note={home?.id === clubId ? t('hub.next.ownHome') : t('hub.next.home')} />
          <span className="hero__vs">{t('hub.next.vs')}</span>
          <Side club={away} note={away?.id === clubId ? t('hub.next.ownAway') : t('hub.next.away')} />
        </div>
      )}
      <ol className="days" aria-label={t('hub.next.days')}>
        {days.map((day) => (
          <li key={day} className="days__day" data-today={day === season.date}>
            <span>{weekdayShort(weekday(day))}</span>
            <strong>{calendarDate(day).day}</strong>
            <span className={dayMark(byDay.get(day)?.kind)}>{dayLabel(byDay.get(day)?.kind)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
