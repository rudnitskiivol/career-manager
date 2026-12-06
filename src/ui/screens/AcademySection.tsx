/** Раздел «Академия»: молодёжный состав, молодёжные скауты, отчёты скаутов. */
import type { Club, Prospect } from '@core/index';
import { ACADEMY_CAPACITY, academyPlayers, onMission, scoutReports } from '@core/index';
import type { CarouselCard } from '../components/Carousel.tsx';
import { Carousel } from '../components/Carousel.tsx';
import { Flag, Portrait, useFlag } from '../components/Identity.tsx';
import { positionLabel } from '../format.ts';
import { nameParts, shortName } from '../names.ts';
import { ratingColor } from '../rating.ts';
import type { GameApi } from '../state/game.ts';
import { useI18n } from '../i18n/index.ts';

/** Потенциал юниора: диапазон до полной разведки. */
export function potentialRange(prospect: Prospect): string {
  return prospect.potentialLow === prospect.potentialHigh
    ? String(prospect.potentialLow)
    : `${prospect.potentialLow}–${prospect.potentialHigh}`;
}

function NationName({ nation }: { readonly nation: string }): React.JSX.Element {
  return <>{useFlag(nation).name}</>;
}

export function AcademySection({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const club = season.world.clubs.find((item) => item.id === clubId) as Club;
  const academy = season.academy;
  const players = academyPlayers(academy);
  const best = [...players].sort((a, b) => b.potentialHigh - a.potentialHigh)[0];
  const reports = scoutReports(academy);
  const busy = academy.scouts.filter((scout) => onMission(scout, season.date)).length;
  const bestName = best === undefined ? undefined : nameParts(best.player.name);

  const cards: CarouselCard[] = [
    {
      id: 'youth',
      title: t('nav.screen.youthSquad'),
      status:
        best === undefined
          ? t('shell.academy.empty')
          : t('shell.academy.players', {
              count: players.length,
              capacity: ACADEMY_CAPACITY,
            }),
      tone: best === undefined ? 'mut' : 'acc',
      enter: t('shell.enter', {
        screen: t('nav.screen.youthSquad').toLowerCase(),
      }),
      onEnter: () => game.openScreen('youthSquad'),
      body:
        best === undefined || bestName === undefined ? (
          <span className="cfoot">{t('shell.academy.emptyNote')}</span>
        ) : (
          <>
            <span className="chero">
              <Portrait player={best.player} club={club} size={72} />
              <span className="dim">{bestName.first}</span>
              <span className="chero__last">{bestName.last}</span>
            </span>
            <span className="cstats">
              <span>
                <span className="dim">{t('shell.academy.pos')}</span>
                <b>{positionLabel(best.player.position)}</b>
              </span>
              <span>
                <span className="dim">{t('shell.academy.age')}</span>
                <b>{best.player.age}</b>
              </span>
              <span>
                <span className="dim">{t('shell.academy.potential')}</span>
                <b style={{ color: ratingColor(best.potentialLow) }}>{potentialRange(best)}</b>
              </span>
              <span className="ring" style={{ color: ratingColor(best.player.overall) }}>
                <span>{best.player.overall}</span>
              </span>
            </span>
          </>
        ),
    },
    {
      id: 'scouts',
      title: t('nav.screen.youthScouts'),
      status: t('shell.academy.scouts', { busy, count: academy.scouts.length }),
      tone: academy.scouts.length === 0 ? 'mut' : 'acc',
      enter: t('shell.enter', {
        screen: t('nav.screen.youthScouts').toLowerCase(),
      }),
      onEnter: () => game.openScreen('youthScouts'),
      body: academy.scouts.map((scout) => {
        const away = scout.mission !== undefined && onMission(scout, season.date);
        return (
          <span key={scout.id} className="cline">
            <Flag
              nationality={away && scout.mission !== undefined ? scout.mission.nation : scout.nationality}
              size={18}
            />
            <span className="cline__main">
              <span>{scout.name}</span>
              <span className="stars">{'★'.repeat(scout.judgement) + '☆'.repeat(5 - scout.judgement)}</span>
            </span>
            <span className={away ? 'cline__side' : 'cline__side warn'}>
              {away && scout.mission !== undefined ? (
                <>
                  <NationName nation={scout.mission.nation} />
                  {' · '}
                  {t('shell.days', {
                    count: Math.max(0, scout.mission.endDay - season.date),
                  })}
                </>
              ) : (
                t('shell.academy.free')
              )}
            </span>
          </span>
        );
      }),
    },
    {
      id: 'reports',
      title: t('shell.academy.reports'),
      status: reports.length === 0 ? t('shell.academy.noReports') : t('shell.academy.found', { count: reports.length }),
      tone: reports.length === 0 ? 'mut' : 'warn',
      enter: t('shell.enter', {
        screen: t('shell.academy.reports').toLowerCase(),
      }),
      onEnter: () => game.openScreen('youthScouts', 'reports'),
      body: reports.slice(0, 4).map((one) => (
        <span key={one.player.id} className="cline">
          <Portrait player={one.player} club={undefined} size={40} />
          <span className="cline__main">
            <span>{shortName(one.player.name)}</span>
            <span className="cline__sub">
              {t('shell.posAge', {
                position: positionLabel(one.player.position),
                age: one.player.age,
              })}
            </span>
          </span>
          <b style={{ color: ratingColor(one.potentialLow) }}>{potentialRange(one)}</b>
        </span>
      )),
    },
  ];
  return <Carousel label={t('nav.section.academy')} cards={cards} />;
}
