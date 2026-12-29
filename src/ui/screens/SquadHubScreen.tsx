/**
 * «Игроки» (Squad Hub FC): слева список клуба, вид меняется подвкладками
 * L1/R1 — обзор, атрибуты, статистика, контракты. Выбранная строка
 * раскрывает под собой меню действий тремя группами, справа — карточка
 * выбранного игрока. Кнопок в строках нет, как в FC.
 */
import { Fragment, useEffect, useState } from 'react';
import type { AttributeKey, Club, Player, Position, SquadRole, TransferState } from '@core/index';
import {
  ATTRIBUTE_KEYS,
  averageRating,
  dressingRoom,
  expectedRole,
  integrationOf,
  isExpiring,
  preContractOf,
  resolveBench,
  resolveLineup,
} from '@core/index';
import { Flag, Portrait, ShirtNumber, useFlag } from '../components/Identity.tsx';
import { PlayerLink } from '../components/PlayerLink.tsx';
import { ScreenHeader } from '../components/Shell.tsx';
import { attributeLabel, integrationPct, listedText, money, moraleTone, offersText, positionLabel, ratingText, traitLabel } from '../format.ts';
import { nameParts } from '../names.ts';
import { matchRatingColor, panelAttributes, ratingColor } from '../rating.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { useI18n } from '../i18n/index.ts';

type View = 'overview' | 'attributes' | 'stats' | 'contracts';
const VIEWS: readonly View[] = ['overview', 'attributes', 'stats', 'contracts'];

/** Линия позиции для счётчиков в шапке, как ATT · MID · DEF · GK. */
type Line = 'att' | 'mid' | 'def' | 'gk';
const LINE_OF: Readonly<Record<Position, Line>> = {
  GK: 'gk',
  CB: 'def',
  LB: 'def',
  RB: 'def',
  DM: 'mid',
  CM: 'mid',
  AM: 'mid',
  LW: 'att',
  RW: 'att',
  ST: 'att',
};
const LINES: readonly Line[] = ['att', 'def', 'mid', 'gk'];
const POSITION_ORDER: readonly Position[] = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'];

/** Роль по контракту, без неё — та, на которую игрок рассчитывает в клубе. */
export function roleOf(player: Player, club: Club): SquadRole {
  return player.contract.role ?? expectedRole(player, club);
}

/** Тренд формы стрелкой, как в FC. */
function formTrend(form: number): 'up' | 'flat' | 'down' {
  return form > 0 ? 'up' : form < 0 ? 'down' : 'flat';
}

const FORM_GLYPH = { up: '↗', flat: '→', down: '↘' } as const;

function Side({
  club,
  player,
  transfer,
}: {
  readonly club: Club;
  readonly player: Player;
  readonly transfer: TransferState;
}): React.JSX.Element {
  const { t } = useI18n();
  const nation = useFlag(player.nationality);
  const { first, last } = nameParts(player.name);
  const trend = formTrend(player.form);
  const mood = moraleTone(player.morale);
  const status =
    player.injuryDaysLeft > 0
      ? t('player.status.injury', { count: player.injuryDaysLeft })
      : player.suspendedMatches > 0
        ? t('player.status.suspended', { count: player.suspendedMatches })
        : t('player.status.fit');
  const keys = panelAttributes(player.position);
  return (
    <aside className="panel hub-side" aria-label={t('squadHub.selected')}>
      <div className="hub-side__head">
        <Portrait player={player} club={club} size={84} />
        <span className="hub-side__name">
          <span className="hx hub-side__ovr">
            <b className="rchip" style={{ background: ratingColor(player.overall) }}>
              {player.overall}
            </b>{' '}
            {positionLabel(player.position)}
          </span>
          <span className="mut">{first}</span>
          <span className="hx hub-side__last">
            <Flag nationality={player.nationality} size={18} />
            {last}
          </span>
        </span>
      </div>
      <div className="hub-side__rows">
        <span className="prow">
          <span className="mut">{t('player.ageLabel')}</span>
          <b>{t('player.age', { count: player.age })}</b>
        </span>
        <span className="prow">
          <span className="mut">{t('squadHub.nation')}</span>
          <b>{nation.name}</b>
        </span>
        <span className="prow">
          <span className="mut">{t('player.contract')}</span>
          <b>{t('player.untilValue', { season: player.contract.untilSeason })}</b>
        </span>
        <span className="prow">
          <span className="mut">{t('player.value')}</span>
          <b>{money(player.value)}</b>
        </span>
      </div>
      <h3 className="hub-side__title">{t('player.status')}</h3>
      <div className="hub-side__grid">
        <span className="prow">
          <span className="mut">{t('squadHub.statusLabel')}</span>
          <b className={player.injuryDaysLeft > 0 || player.suspendedMatches > 0 ? 'bad' : undefined}>{status}</b>
        </span>
        <span className="prow">
          <span className="mut">{t('squad.fitness')}</span>
          <b>{t('squad.percent', { value: player.fitness })}</b>
        </span>
        <span className="prow">
          <span className="mut">{t('squad.role')}</span>
          <b>{t(`player.role.${roleOf(player, club)}`)}</b>
        </span>
        <span className="prow">
          <span className="mut">{t('squad.morale')}</span>
          <b data-tone={mood}>{t(`squadHub.mood.${mood}`)}</b>
        </span>
        <span className="prow">
          <span className="mut">{t('squad.form')}</span>
          <b>{t(`squadHub.trend.${trend}`)}</b>
        </span>
        <span className="prow">
          <span className="mut">{t('squadHub.chemistry')}</span>
          <b>{t('squad.percent', { value: integrationPct(integrationOf(player)) })}</b>
        </span>
        {player.loan === undefined && (
          <span className="prow" data-testid="player-offers">
            <span className="mut">{t('player.offers')}</span>
            <b>{offersText(player, transfer)}</b>
          </span>
        )}
      </div>
      <h3 className="hub-side__title">{t('player.attributes')}</h3>
      <div className="hub-side__grid">
        {keys.map((key) => (
          <span key={key} className="prow">
            <span className="mut">{attributeLabel(key)}</span>
            <b style={{ color: ratingColor(player.attributes[key]) }}>{player.attributes[key]}</b>
          </span>
        ))}
      </div>
      {player.traits.length > 0 && (
        <div className="hub-side__traits">
          {player.traits.map((trait) => (
            <span key={trait} className="chip">
              {traitLabel(trait)}
            </span>
          ))}
        </div>
      )}
    </aside>
  );
}

export function SquadHubScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const club = game.season.world.clubs.find((item) => item.id === game.clubId) as Club;
  // Карточка раздела может открыть экран сразу на нужной вкладке («Контракты»).
  const [view, setView] = useState<View>(VIEWS.find((one) => one === game.tab) ?? 'overview');
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [menu, setMenu] = useState<string | undefined>(undefined);
  const starters = resolveLineup(club);
  const lineup = new Set(starters.map((player) => player.id));
  const bench = new Set(resolveBench(club, starters).map((player) => player.id));
  const stats = new Map(game.season.playerStats.map((row) => [row.playerId, row]));
  // Порядок FC: по позициям от вратаря к нападению, внутри — по силе.
  const players = [...club.squad].sort(
    (a, b) => POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position) || b.overall - a.overall,
  );
  const current = players.find((player) => player.id === selected) ?? players[0];
  const counts = new Map<Line, number>(LINES.map((line) => [line, 0]));
  for (const player of club.squad) {
    const line = LINE_OF[player.position];
    counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  const keys: readonly AttributeKey[] = ATTRIBUTE_KEYS.filter((key) => key !== 'goalkeeping');

  // B закрывает меню строки раньше, чем уводит назад в раздел.
  useScreenActions([
    padAction('B', 'menu:close', t('nav.close'), () => setMenu(undefined), menu !== undefined),
  ]);

  const pick = (player: Player) => {
    setSelected(player.id);
    setMenu((open) => (open === player.id ? undefined : player.id));
  };
  // Меню раскрывается под строкой: у нижних строк оно уходило под полосу подсказок.
  useEffect(() => {
    if (menu !== undefined) document.querySelector('.rowmenu')?.scrollIntoView({ block: 'nearest' });
  }, [menu]);
  const columns: Record<View, readonly string[]> = {
    overview: [t('squad.number'), t('table.col.position'), t('table.col.player'), t('table.col.ovr'), t('squad.role'), t('squad.form'), t('squad.morale')],
    attributes: [
      t('squad.number'),
      t('table.col.position'),
      t('table.col.player'),
      t('table.col.ovr'),
      ...keys.map((key) => t(`squadHub.short.${key}`)),
    ],
    stats: [
      t('squad.number'),
      t('table.col.position'),
      t('table.col.player'),
      t('squad.matches'),
      t('squad.goals'),
      t('squad.assists'),
      t('squad.rating'),
    ],
    contracts: [
      t('squad.number'),
      t('table.col.position'),
      t('table.col.player'),
      t('table.col.age'),
      t('squad.wage'),
      t('squad.contract'),
      t('squad.value'),
    ],
  };

  const { transfer } = game.season;
  const cells = (player: Player): React.ReactNode[] => {
    const listed = listedText(player.id, transfer);
    const head = [
      <ShirtNumber key="n" number={player.number} />,
      <span key="p" className="mut">
        {positionLabel(player.position)}
      </span>,
      <span key="name" className="hub-name">
        <PlayerLink
          name={player.name}
          short
          face={{ id: player.id, club }}
          onOpen={() => game.openPlayer(player.id)}
        />
        {listed !== undefined && (
          <span className="chip hub-name__listed" data-tone="warn">
            {listed}
          </span>
        )}
      </span>,
    ];
    const ovr = (
      <b key="o" style={{ color: ratingColor(player.overall) }}>
        {player.overall}
      </b>
    );
    if (view === 'overview') {
      const trend = formTrend(player.form);
      const mood = moraleTone(player.morale);
      return [
        ...head,
        ovr,
        <span key="r">{t(`player.role.${roleOf(player, club)}`)}</span>,
        <span key="f" className="trend" data-trend={trend} aria-label={t(`squadHub.trend.${trend}`)}>
          {FORM_GLYPH[trend]}
        </span>,
        <span key="m" className="mood" data-tone={mood} role="img" aria-label={t(`squadHub.mood.${mood}`)} />,
      ];
    }
    if (view === 'attributes') {
      return [
        ...head,
        ovr,
        ...keys.map((key) => (
          <b key={key} style={{ color: ratingColor(player.attributes[key]) }}>
            {player.attributes[key]}
          </b>
        )),
      ];
    }
    if (view === 'stats') {
      const row = stats.get(player.id);
      const average = row === undefined ? undefined : averageRating(row);
      return [
        ...head,
        row?.matches ?? 0,
        row?.goals ?? 0,
        row?.assists ?? 0,
        average === undefined ? (
          '—'
        ) : (
          <b key="a" style={{ color: matchRatingColor(average) }}>
            {ratingText(average)}
          </b>
        ),
      ];
    }
    const leaving = preContractOf(game.season, player.id) !== undefined;
    const expiring = isExpiring(player, game.season.seasonNo);
    return [
      ...head,
      player.age,
      t('squad.perWeek', { amount: money(player.contract.wage) }),
      leaving ? (
        <span key="c" className="chip" data-tone="loss">
          {t('squad.leaving')}
        </span>
      ) : expiring ? (
        <span key="c" className="chip" data-tone="warn">
          {t('squad.expiring')}
        </span>
      ) : (
        t('squad.until', { season: String(player.contract.untilSeason) })
      ),
      money(player.value),
    ];
  };

  const actionsFor = (player: Player) => {
    const own = player.loan === undefined;
    const closed = transfer.blocked.includes(player.id);
    const forSale = transfer.saleList.includes(player.id);
    const forLoan = transfer.loanList.includes(player.id);
    // Порядок групп — как в FC: сначала трансфер, расторжение — последним в контракте.
    return [
      {
        group: t('squadHub.group.transfer'),
        items: own
          ? [
              {
                id: 'sale',
                label: t(forSale ? 'squadHub.action.saleOff' : 'squadHub.action.saleOn'),
                run: () => game.listPlayer(player.id, 'sale', !forSale),
              },
              {
                id: 'loan',
                label: t(forLoan ? 'squadHub.action.loanOff' : 'squadHub.action.loanOn'),
                run: () => game.listPlayer(player.id, 'loan', !forLoan),
              },
              {
                id: 'block',
                label: t(closed ? 'squadHub.action.allowOffers' : 'squadHub.action.blockOffers'),
                run: () => game.blockOffers(player.id, !closed),
              },
            ]
          : [],
      },
      {
        group: t('squadHub.group.squad'),
        items: [
          { id: 'team', label: t('nav.screen.teamManagement'), run: () => game.openScreen('teamManagement') },
          { id: 'profile', label: t('squadHub.action.profile'), run: () => game.openPlayer(player.id) },
        ],
      },
      {
        group: t('squadHub.group.development'),
        items: [{ id: 'plan', label: t('squadHub.action.plan'), run: () => game.openPlayer(player.id, 'attributes') }],
      },
      {
        group: t('squadHub.group.contract'),
        items: own
          ? [
              { id: 'renew', label: t('player.renew'), run: () => game.openContract(player.id, 'renew') },
              { id: 'release', label: t('squadHub.action.release'), run: () => game.openRelease(player.id) },
            ]
          : [],
      },
    ].filter((group) => group.items.length > 0);
  };

  return (
    <div className="squadhub">
      <ScreenHeader
        screen="squadHub"
        onSection={() => game.openScreen('squad')}
        tabs={VIEWS.map((id) => ({ id, label: t(`squadHub.view.${id}`) }))}
        tab={view}
        onTab={(id) => setView(id as View)}
        right={
          <span className="lines">
            {LINES.map((line) => (
              <span key={line} className="lines__count">
                {t(`squadHub.line.${line}`)} <b>{counts.get(line) ?? 0}</b>
              </span>
            ))}
            <span>
              {t('squadHub.mood', { value: dressingRoom(club) })}
            </span>
            <span className="ring lines__total">
              <span>{club.squad.length}</span>
            </span>
          </span>
        }
      />
      <div className="squadhub__body">
        <section className="squadhub__list">
          <table className="hub-table" data-view={view}>
            <caption className="sr-only">{t('squad.caption', { club: club.name })}</caption>
            <thead>
              <tr>
                {columns[view].map((title, index) => (
                  <th key={index} scope="col">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {players.map((player) => {
                const isSel = player.id === current?.id;
                const open = menu === player.id;
                return (
                  <Fragment key={player.id}>
                    <tr
                      className={isSel ? 'hub-row is-sel' : 'hub-row'}
                      data-lineup={lineup.has(player.id) ? 'xi' : bench.has(player.id) ? 'bench' : undefined}
                      data-unavailable={player.injuryDaysLeft > 0 || player.suspendedMatches > 0 ? '' : undefined}
                      onClick={() => pick(player)}
                    >
                      {cells(player).map((cell, index) => (
                        <td key={index}>{cell}</td>
                      ))}
                    </tr>
                    {open && (
                      <tr className="rowmenu">
                        <td colSpan={columns[view].length}>
                          <div className="rowmenu__groups" role="menu" aria-label={t('squadHub.actions', { name: player.name })}>
                            {actionsFor(player).map((group) => (
                              <span key={group.group} className="rowmenu__group">
                                <span className="rowmenu__title">{group.group}</span>
                                {group.items.map((item) => (
                                  <button
                                    key={item.id}
                                    type="button"
                                    role="menuitem"
                                    className="rowmenu__item"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      setMenu(undefined);
                                      item.run();
                                    }}
                                  >
                                    {item.label}
                                  </button>
                                ))}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </section>
        {current !== undefined && <Side club={club} player={current} transfer={transfer} />}
      </div>
    </div>
  );
}
