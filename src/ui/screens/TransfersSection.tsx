/** Раздел «Трансферы»: поиск, трансферный центр, скауты рынка, свободные агенты, история сделок. */
import type { Club, Player } from '@core/index';
import { daysLeftInWindow, playerEstimate, scoutedSearch, windowAt } from '@core/index';
import type { CarouselCard } from '../components/Carousel.tsx';
import { Carousel } from '../components/Carousel.tsx';
import { Portrait } from '../components/Identity.tsx';
import { money, positionLabel, rangeText } from '../format.ts';
import { shortName } from '../names.ts';
import { ratingColor } from '../rating.ts';
import type { GameApi } from '../state/game.ts';
import { EMPTY_SEARCH, lineOf, marketFilter, setSearch, useSearch } from '../state/search.ts';
import { useI18n } from '../i18n/index.ts';

export function TransfersSection({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const search = useSearch();
  const clubs = season.world.clubs;
  const byId = new Map(clubs.map((club) => [club.id, club]));
  const owner = new Map<string, { readonly player: Player; readonly club: Club }>();
  for (const club of clubs) {
    for (const player of club.squad) {
      owner.set(player.id, { player, club });
    }
  }
  const window = windowAt(season.date);
  const daysLeft = daysLeftInWindow(season.date);
  const found = scoutedSearch(season, marketFilter(search)).length;
  const shortlist = season.shortlist.flatMap((id) => {
    const row = owner.get(id);
    return row === undefined || row.club.id === clubId ? [] : [row];
  });
  const scouts = season.scouting.scouts;
  const busy = scouts.filter((scout) => scout.playerId !== undefined).length;
  const lines = { gk: 0, def: 0, mid: 0, att: 0 };
  for (const agent of season.freeAgents) {
    lines[lineOf(agent.player.position)] += 1;
  }
  const deals = season.transfer.deals.filter((deal) => deal.fromClubId === clubId || deal.toClubId === clubId);
  const bought = deals.filter((deal) => deal.toClubId === clubId).length;
  const incoming = season.transfer.incoming.length;
  const any = t('shell.transfers.any');

  const cards: CarouselCard[] = [
    {
      id: 'search',
      title: t('nav.screen.search'),
      status:
        window === 'closed'
          ? t('shell.transfers.closed')
          : daysLeft <= 1
            ? t('shell.transfers.deadline')
            : t('shell.transfers.open', { count: daysLeft }),
      tone: window === 'closed' ? 'warn' : 'acc',
      enter: t('shell.enter', { screen: t('nav.screen.search').toLowerCase() }),
      onEnter: () => {
        if (search.status === 'free') setSearch({ status: 'willing' });
        game.openScreen('search');
      },
      body: (
        <>
          <span className="ctiles">
            <span className="ctile">
              <span className="ctile__value">
                {search.position === undefined ? any : positionLabel(search.position)}
              </span>
              <span className="ctile__label">{t('shell.transfers.position')}</span>
            </span>
            <span className="ctile">
              <span className="ctile__value">
                {search.minAge === undefined && search.maxAge === undefined
                  ? any
                  : t('shell.transfers.ages', {
                      from: search.minAge ?? 16,
                      to: search.maxAge ?? 40,
                    })}
              </span>
              <span className="ctile__label">{t('shell.transfers.age')}</span>
            </span>
            <span className="ctile">
              <span className="ctile__value">
                {search.minOverall === undefined ? any : t('shell.transfers.from', { value: search.minOverall })}
              </span>
              <span className="ctile__label">{t('shell.transfers.rating')}</span>
            </span>
            <span className="ctile">
              <span className="ctile__value">{search.maxPrice === undefined ? any : money(search.maxPrice)}</span>
              <span className="ctile__label">{t('shell.transfers.price')}</span>
            </span>
          </span>
          <span className="cfoot">{t('shell.transfers.found', { count: found })}</span>
        </>
      ),
    },
    {
      id: 'hub',
      title: t('nav.screen.transferHub'),
      status:
        incoming > 0
          ? t('shell.transfers.incoming', { count: incoming })
          : t('shell.transfers.shortlist', { count: shortlist.length }),
      tone: incoming > 0 ? 'warn' : 'acc',
      enter: t('shell.enter', {
        screen: t('nav.screen.transferHub').toLowerCase(),
      }),
      onEnter: () => game.openScreen('transferHub'),
      body:
        shortlist.length === 0 ? (
          <span className="cfoot">{t('shell.transfers.shortlistEmpty')}</span>
        ) : (
          shortlist.slice(0, 4).map(({ player, club }) => {
            const estimate = playerEstimate(season, player.id);
            const overall = estimate === undefined ? String(player.overall) : rangeText(estimate.overall);
            return (
              <span key={player.id} className="cline">
                <Portrait player={player} club={club} size={42} />
                <span className="cline__main">
                  <span>{shortName(player.name)}</span>
                  <span className="cline__sub">
                    {t('shell.transfers.known', {
                      position: positionLabel(player.position),
                      age: player.age,
                      pct: estimate?.pct ?? 100,
                    })}
                  </span>
                </span>
                <b
                  className="ovr"
                  style={{
                    color: ratingColor(estimate?.overall.low ?? player.overall),
                  }}
                >
                  {overall}
                </b>
              </span>
            );
          })
        ),
    },
    {
      id: 'scouts',
      title: t('nav.screen.scouts'),
      status: t('shell.transfers.scouts', { count: scouts.length, busy }),
      enter: t('shell.enter', { screen: t('nav.screen.scouts').toLowerCase() }),
      onEnter: () => game.openScreen('scouts'),
      body:
        scouts.length === 0 ? (
          <span className="cfoot">{t('shell.transfers.noScouts')}</span>
        ) : (
          scouts.map((scout) => {
            const target = scout.playerId === undefined ? undefined : owner.get(scout.playerId)?.player;
            const pct = scout.playerId === undefined ? 0 : (playerEstimate(season, scout.playerId)?.pct ?? 0);
            return (
              <span key={scout.id} className="cbox">
                <span className="cbar__head">
                  <b>{scout.name}</b>
                  <span className="stars">{'★'.repeat(scout.level) + '☆'.repeat(5 - scout.level)}</span>
                </span>
                <span className="cline__sub">
                  {target === undefined
                    ? t('shell.transfers.scoutFree')
                    : t('shell.transfers.scoutTask', {
                        player: shortName(target.name),
                        pct,
                      })}
                </span>
                <span className="bar">
                  <i style={{ width: `${pct}%` }} />
                </span>
              </span>
            );
          })
        ),
    },
    {
      id: 'free',
      title: t('shell.transfers.agents'),
      status: t('shell.transfers.agentsCount', {
        count: season.freeAgents.length,
      }),
      enter: t('shell.enter', {
        screen: t('shell.transfers.agents').toLowerCase(),
      }),
      onEnter: () => {
        // Свободных агентов немного: фильтры прошлого поиска спрятали бы их.
        setSearch({ ...EMPTY_SEARCH, status: 'free' });
        game.openScreen('results');
      },
      body: (['gk', 'def', 'mid', 'att'] as const).map((line) => (
        <span key={line} className="cline">
          <span>{t(`shell.line.${line}`)}</span>
          <b>{lines[line]}</b>
        </span>
      )),
    },
    {
      id: 'history',
      title: t('shell.transfers.history'),
      status: t('shell.transfers.deals', {
        bought,
        sold: deals.length - bought,
      }),
      tone: deals.length === 0 ? 'mut' : 'acc',
      enter: t('shell.enter', {
        screen: t('shell.transfers.history').toLowerCase(),
      }),
      onEnter: () => game.openScreen('transferHub', 'history'),
      body: [...deals]
        .reverse()
        .slice(0, 5)
        .map((deal) => {
          const incomingDeal = deal.toClubId === clubId;
          const other = byId.get(incomingDeal ? deal.fromClubId : deal.toClubId);
          return (
            <span key={`${deal.playerId}-${deal.day}`} className="cline">
              <span className="cline__main">
                <span>{shortName(deal.playerName)}</span>
                <span className="cline__sub">
                  {incomingDeal
                    ? t('shell.transfers.fromClub', {
                        club: other?.shortName ?? '',
                      })
                    : t('shell.transfers.to', { club: other?.shortName ?? '' })}
                </span>
              </span>
              <b className={incomingDeal ? 'bad' : 'acc'}>
                {incomingDeal ? `−${money(deal.fee)}` : `+${money(deal.fee)}`}
              </b>
            </span>
          );
        }),
    },
  ];
  return <Carousel label={t('nav.section.transfers')} cards={cards} />;
}
