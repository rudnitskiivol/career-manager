/**
 * Трансферный центр: бюджет, поиск по рынку с фильтрами, шортлист, переговоры,
 * входящие предложения и лента переходов. Сделка идёт через панель переговоров.
 */
import { useMemo, useState } from 'react';
import type {
  Club,
  Estimate,
  FreeAgent,
  MarketEntry,
  MarketFilter,
  MarketScout,
  MarketSort,
  Player,
  Position,
  Talk,
  TransferDeal,
  TransferOffer,
} from '@core/index';
import {
  daysLeftInWindow,
  clubHomeNations,
  entryEstimate,
  FULL_KNOWLEDGE,
  isBlocked,
  expectedRole,
  freeAgentDemand,
  freeAgentEstimate,
  isExpiring,
  preContractDay,
  preContractOf,
  MAX_MARKET_SCOUTS,
  MAX_SQUAD_SIZE,
  marketEntries,
  marketScoutFee,
  midpoint,
  nationIds,
  playerEstimate,
  positionBest,
  POSITIONS,
  scoutedSearch,
  windowAt,
} from '@core/index';
import type { Column } from '../components/index.tsx';
import {
  Badge,
  Button,
  DataTable,
  ScreenHeader,
  Section,
  Stat,
  Tile,
} from '../components/index.tsx';
import {
  dayMonth,
  money,
  moneyRange,
  positionLabel,
  rangeText,
  signed,
  transferKindLabel,
  windowLabel,
} from '../format.ts';
import { nationFlags } from '../flag.ts';
import type { GameApi } from '../state/game.ts';
import { ClubName } from '../components/Crest.tsx';
import { PlayerName } from '../components/PlayerLink.tsx';
import { dataName, t, useI18n } from '../i18n/index.ts';

/** Страница выдачи поиска: рынок из тысяч игроков листается порциями. */
const PAGE_ROWS = 20;

const SORTS: readonly MarketSort[] = ['overall', 'potential', 'price', 'age'];

const AGE_LIMITS = [21, 23, 25, 28, 31] as const;
const OVERALL_FLOORS = [50, 60, 65, 70, 75, 80] as const;
const PRICE_LIMITS = [1_000_000, 5_000_000, 10_000_000, 25_000_000, 50_000_000] as const;

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly (readonly [string, string])[];
  readonly onChange: (value: string) => void;
}): React.JSX.Element {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <select className="field__control" value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}


export function TransfersScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const [position, setPosition] = useState('');
  const [maxAge, setMaxAge] = useState('');
  const [minOverall, setMinOverall] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [countryId, setCountryId] = useState('');
  const [nationality, setNationality] = useState('');
  const [affordable, setAffordable] = useState(false);
  const [sort, setSort] = useState<MarketSort>('overall');
  const [rows, setRows] = useState(PAGE_ROWS);
  const [freePosition, setFreePosition] = useState('');
  const [scoutLevel, setScoutLevel] = useState(3);
  const { season, clubId, dataset } = game;
  const clubs = season.world.clubs;
  const club = clubs.find((item) => item.id === clubId) as Club;
  const byId = new Map(clubs.map((item) => [item.id, item]));
  const window = windowAt(season.date);
  const daysLeft = daysLeftInWindow(season.date);
  const open = window !== 'closed';
  const squadNames = new Map(
    clubs.flatMap((item) => item.squad.map((one) => [one.id, one.name] as const)),
  );
  // Язык — в зависимостях: названия наций встроенного мира переводятся.
  const { locale } = useI18n();
  const flags = useMemo(() => nationFlags(dataset, season.world), [dataset, season.world, locale]);
  const nations = useMemo(() => nationIds(dataset), [dataset]);

  const filter: MarketFilter = {
    ...(position === '' ? {} : { position: position as Position }),
    ...(maxAge === '' ? {} : { maxAge: Number(maxAge) }),
    ...(minOverall === '' ? {} : { minOverall: Number(minOverall) }),
    ...(maxPrice === '' ? {} : { maxPrice: Number(maxPrice) }),
    ...(countryId === '' ? {} : { countryId }),
    ...(nationality === '' ? {} : { nationality }),
    affordable,
    sort,
  };
  const found = scoutedSearch(season, filter);
  const entries = found.slice(0, rows);
  const onMarket = new Map(marketEntries(season.world, clubId).map((entry) => [entry.player.id, entry]));
  const playersById = new Map(
    clubs.flatMap((item) => item.squad.map((one) => [one.id, { player: one, club: item }] as const)),
  );
  const shortlist = season.shortlist.flatMap((id) => {
    const row = playersById.get(id);
    return row === undefined ? [] : [row];
  });
  // Фильтр сбрасывает выдачу к первой странице.
  const refine = (set: (value: string) => void) => (value: string) => {
    set(value);
    setRows(PAGE_ROWS);
  };

  const estimates = new Map<string, Estimate>();
  const estimateFor = (playerId: string, entry?: MarketEntry): Estimate | undefined => {
    let estimate = estimates.get(playerId);
    if (estimate === undefined) {
      estimate = entry === undefined ? playerEstimate(season, playerId) : entryEstimate(season, entry);
      if (estimate !== undefined) estimates.set(playerId, estimate);
    }
    return estimate;
  };
  const scouts = season.scouting.scouts;
  const scoutOf = new Map(scouts.flatMap((scout) => (scout.playerId === undefined ? [] : [[scout.playerId, scout] as const])));
  const freeScout = scouts.find((scout) => scout.playerId === undefined);
  const home = clubHomeNations(dataset).get(club.shortName.toLowerCase()) ?? nations[0] ?? '';
  const fee = marketScoutFee(scoutLevel);

  // Знание об игроке и кнопка разведки: свободный скаут назначается одним нажатием.
  const knowledge = (playerId: string, estimate: Estimate | undefined) => {
    const busy = scoutOf.get(playerId);
    if (estimate === undefined || estimate.pct >= FULL_KNOWLEDGE) {
      return <Badge tone="win">{t('transfers.known')}</Badge>;
    }
    if (busy !== undefined) {
      return <Badge tone="draw">{t('transfers.scouting', { pct: estimate.pct })}</Badge>;
    }
    return (
      <span className="screen-header__actions">
        <span>{t('transfers.pct', { pct: estimate.pct })}</span>
        <Button
          disabled={freeScout === undefined}
          onClick={() => freeScout !== undefined && game.network({ kind: 'assign', scoutId: freeScout.id, playerId })}
        >
          {t('transfers.scoutButton')}
        </Button>
      </span>
    );
  };

  const star = (playerId: string) => {
    const listed = season.shortlist.includes(playerId);
    return (
      <button
        type="button"
        className="player-link"
        aria-pressed={listed}
        aria-label={listed ? t('transfers.unlist') : t('transfers.list')}
        onClick={() => game.toggleShortlist(playerId)}
      >
        {listed ? '★' : '☆'}
      </button>
    );
  };

  const preOpen = season.date >= preContractDay(season.seasonNo);
  const talkButtons = (playerId: string, available: boolean) => (
    <span className="screen-header__actions">
      {preOpen &&
        (() => {
          const owner = season.world.clubs.find((one) => one.squad.some((player) => player.id === playerId));
          const player = owner?.squad.find((one) => one.id === playerId);
          return owner !== undefined && owner.id !== clubId && player !== undefined && isExpiring(player, season.seasonNo) ? (
            <Button
              onClick={() => game.openContract(playerId, 'pre')}
              disabled={preContractOf(season, playerId) !== undefined}
            >
              {t('transfers.preContract')}
            </Button>
          ) : null;
        })()}
      <Button variant="primary" onClick={() => game.openTalk(playerId, 'buy')} disabled={!open || !available}>
        {t('transfers.talks')}
      </Button>
      <Button onClick={() => game.openTalk(playerId, 'loan')} disabled={!open || !available}>
        {t('transfers.loan')}
      </Button>
    </span>
  );

  const offerColumns: readonly Column<TransferOffer>[] = [
    {
      key: 'player',
      title: t('table.col.player'),
      text: true,
      render: (offer) => squadNames.get(offer.playerId) ?? offer.playerId,
    },
    {
      key: 'from',
      title: t('transfers.buyer'),
      text: true,
      render: (offer) => <ClubName club={byId.get(offer.toClubId)} short />,
    },
    { key: 'kind', title: t('transfers.kind'), text: true, render: (offer) => transferKindLabel(offer.kind) },
    { key: 'fee', title: t('transfers.fee'), render: (offer) => money(offer.fee) },
    { key: 'wage', title: t('transfers.wage'), render: (offer) => t('transfers.perWeek', { amount: money(offer.wage) }) },
    { key: 'day', title: t('transfers.date'), text: true, render: (offer) => dayMonth(offer.day) },
    {
      key: 'actions',
      title: t('menu.slots.actions'),
      text: true,
      render: (offer) => (
        <span className="screen-header__actions">
          <Button variant="primary" onClick={() => game.acceptOffer(offer.id)}>
            {t('transfers.accept')}
          </Button>
          <Button onClick={() => game.rejectOffer(offer.id)}>{t('transfers.reject')}</Button>
        </span>
      ),
    },
  ];

  const agents = season.freeAgents.filter((agent) => freePosition === '' || agent.player.position === freePosition);
  const agentColumns: readonly Column<FreeAgent>[] = [
    { key: 'pos', title: t('table.col.position'), render: (agent) => positionLabel(agent.player.position) },
    {
      key: 'name',
      title: t('table.col.player'),
      text: true,
      render: (agent) => <PlayerName name={agent.player.name} nationality={agent.player.nationality} />,
    },
    { key: 'age', title: t('table.col.age'), render: (agent) => agent.player.age },
    { key: 'overall', title: t('table.col.ovr'), render: (agent) => rangeText(freeAgentEstimate(season, agent.player).overall) },
    { key: 'days', title: t('transfers.withoutClub'), render: (agent) => t('transfers.days', { days: season.date - agent.since }) },
    {
      key: 'demand',
      title: t('transfers.demand'),
      render: (agent) =>
        t('transfers.perWeek', {
          amount: money(freeAgentDemand(agent, expectedRole(agent.player, club), false, season.date)),
        }),
    },
    {
      key: 'known',
      title: t('transfers.knowledge'),
      text: true,
      render: (agent) => knowledge(agent.player.id, freeAgentEstimate(season, agent.player)),
    },
    {
      key: 'actions',
      title: t('menu.slots.actions'),
      text: true,
      render: (agent) => (
        <Button variant="primary" onClick={() => game.openContract(agent.player.id, 'free')}>
          {t('transfers.sign')}
        </Button>
      ),
    },
  ];

  const marketColumns: readonly Column<MarketEntry>[] = [
    { key: 'star', title: t('transfers.star'), text: true, render: (entry) => star(entry.player.id) },
    { key: 'pos', title: t('table.col.position'), render: (entry) => positionLabel(entry.player.position) },
    {
      key: 'name',
      title: t('table.col.player'),
      text: true,
      render: (entry) => <PlayerName name={entry.player.name} nationality={entry.player.nationality} />,
    },
    { key: 'club', title: t('table.col.club'), text: true, render: (entry) => entry.clubShortName },
    { key: 'age', title: t('table.col.age'), render: (entry) => entry.player.age },
    { key: 'overall', title: t('table.col.ovr'), render: (entry) => rangeText((estimateFor(entry.player.id, entry) as Estimate).overall) },
    {
      key: 'potential',
      title: t('transfers.potential'),
      render: (entry) => rangeText((estimateFor(entry.player.id, entry) as Estimate).potential),
    },
    {
      key: 'gain',
      title: t('transfers.gain'),
      render: (entry) =>
        signed(midpoint((estimateFor(entry.player.id, entry) as Estimate).overall) - positionBest(club, entry.player.position)),
    },
    { key: 'value', title: t('transfers.value'), render: (entry) => moneyRange((estimateFor(entry.player.id, entry) as Estimate).value) },
    { key: 'known', title: t('transfers.knowledge'), text: true, render: (entry) => knowledge(entry.player.id, estimateFor(entry.player.id, entry)) },
    { key: 'wage', title: t('transfers.wage'), render: (entry) => t('transfers.perWeek', { amount: money(entry.player.contract.wage) }) },
    { key: 'actions', title: t('menu.slots.actions'), text: true, render: (entry) => talkButtons(entry.player.id, true) },
  ];

  const shortlistColumns: readonly Column<{ readonly player: Player; readonly club: Club }>[] = [
    { key: 'star', title: t('transfers.star'), text: true, render: (row) => star(row.player.id) },
    { key: 'pos', title: t('table.col.position'), render: (row) => positionLabel(row.player.position) },
    {
      key: 'name',
      title: t('table.col.player'),
      text: true,
      render: (row) => <PlayerName name={row.player.name} nationality={row.player.nationality} />,
    },
    { key: 'club', title: t('table.col.club'), text: true, render: (row) => <ClubName club={row.club} short /> },
    { key: 'age', title: t('table.col.age'), render: (row) => row.player.age },
    { key: 'overall', title: t('table.col.ovr'), render: (row) => rangeText((estimateFor(row.player.id) as Estimate).overall) },
    { key: 'potential', title: t('transfers.potential'), render: (row) => rangeText((estimateFor(row.player.id) as Estimate).potential) },
    { key: 'value', title: t('transfers.value'), render: (row) => moneyRange((estimateFor(row.player.id) as Estimate).value) },
    {
      key: 'known',
      title: t('transfers.knowledge'),
      text: true,
      render: (row) => (row.club.id === clubId ? '—' : knowledge(row.player.id, estimateFor(row.player.id))),
    },
    {
      key: 'status',
      title: t('table.col.status'),
      text: true,
      render: (row) =>
        row.club.id === clubId ? (
          <Badge tone="win">{t('transfers.inTeam')}</Badge>
        ) : onMarket.has(row.player.id) ? (
          <Badge>{t('transfers.forSale')}</Badge>
        ) : (
          <Badge tone="loss">{t('transfers.notForSale')}</Badge>
        ),
    },
    {
      key: 'actions',
      title: t('menu.slots.actions'),
      text: true,
      render: (row) => talkButtons(row.player.id, row.club.id !== clubId && onMarket.has(row.player.id)),
    },
  ];

  const scoutColumns: readonly Column<MarketScout>[] = [
    {
      key: 'name',
      title: t('transfers.scout'),
      text: true,
      render: (scout) => <PlayerName name={scout.name} nationality={scout.nationality} />,
    },
    { key: 'level', title: t('transfers.level'), text: true, render: (scout) => '★'.repeat(scout.level) + '☆'.repeat(5 - scout.level) },
    {
      key: 'target',
      title: t('transfers.task'),
      text: true,
      render: (scout) =>
        scout.playerId === undefined ? (
          <Badge>{t('transfers.free')}</Badge>
        ) : (
          <Badge tone="draw">
            {t('transfers.taskValue', {
              player: squadNames.get(scout.playerId) ?? scout.playerId,
              pct: estimateFor(scout.playerId)?.pct ?? 0,
            })}
          </Badge>
        ),
    },
    {
      key: 'actions',
      title: t('menu.slots.actions'),
      text: true,
      render: (scout) => (
        <span className="screen-header__actions">
          {scout.playerId !== undefined && (
            <Button onClick={() => game.network({ kind: 'assign', scoutId: scout.id, playerId: undefined })}>
              {t('transfers.unassign')}
            </Button>
          )}
          <Button onClick={() => game.network({ kind: 'fire', scoutId: scout.id })}>{t('transfers.fire')}</Button>
        </span>
      ),
    },
  ];

  const talkColumns: readonly Column<Talk>[] = [
    { key: 'player', title: t('table.col.player'), text: true, render: (talk) => squadNames.get(talk.playerId) ?? talk.playerId },
    { key: 'club', title: t('table.col.club'), text: true, render: (talk) => <ClubName club={byId.get(talk.fromClubId)} short /> },
    { key: 'kind', title: t('transfers.kind'), text: true, render: (talk) => transferKindLabel(talk.kind) },
    {
      key: 'stage',
      title: t('transfers.stageColumn'),
      text: true,
      render: (talk) =>
        isBlocked(talk, season.date) ? (
          <Badge tone="loss">{t('transfers.blockedUntil', { date: dayMonth(talk.blockedUntil ?? season.date) })}</Badge>
        ) : (
          <Badge tone="draw">{t(`transfers.stage.${talk.stage}`)}</Badge>
        ),
    },
    { key: 'amount', title: t('transfers.fee'), render: (talk) => money(talk.agreedFee ?? talk.counterFee ?? 0) },
    {
      key: 'actions',
      title: t('menu.slots.actions'),
      text: true,
      render: (talk) => (
        <Button onClick={() => game.openTalk(talk.playerId, talk.kind)} disabled={!open}>
          {t('transfers.open')}
        </Button>
      ),
    },
  ];

  const dealColumns: readonly Column<TransferDeal>[] = [
    { key: 'day', title: t('transfers.date'), text: true, render: (deal) => dayMonth(deal.day) },
    { key: 'player', title: t('table.col.player'), text: true, render: (deal) => deal.playerName },
    {
      key: 'move',
      title: t('transfers.move'),
      text: true,
      render: (deal) => (
        <>
          <ClubName club={byId.get(deal.fromClubId)} short /> →{' '}
          <ClubName club={byId.get(deal.toClubId)} short />
        </>
      ),
    },
    { key: 'kind', title: t('transfers.kind'), text: true, render: (deal) => transferKindLabel(deal.kind) },
    { key: 'fee', title: t('transfers.fee'), render: (deal) => money(deal.fee) },
  ];

  return (
    <>
      <ScreenHeader
        title={t('transfers.title')}
        note={
          open
            ? t('transfers.noteOpen', { club: club.name, window: windowLabel(window), count: daysLeft })
            : t('transfers.note', { club: club.name, window: windowLabel(window) })
        }
      />

      <div className="grid">
        <Tile title={t('transfers.budget')}>
          <Stat big label={t('transfers.transferBudget')} value={money(club.budget.transfer)} />
          <Stat label={t('transfers.wageRoom')} value={t('transfers.perWeek', { amount: money(club.budget.wage) })} />
          <Stat label={t('transfers.players')} value={t('transfers.playersValue', { count: club.squad.length, max: MAX_SQUAD_SIZE })} />
          <Stat
            label={t('transfers.incomingCount')}
            value={
              <Badge tone={season.transfer.incoming.length > 0 ? 'draw' : 'neutral'}>
                {season.transfer.incoming.length}
              </Badge>
            }
          />
        </Tile>

        <Tile title={t('transfers.search')}>
          <Choice
            label={t('transfers.position')}
            value={position}
            options={[['', t('transfers.all')], ...POSITIONS.map((one) => [one, positionLabel(one)] as const)]}
            onChange={refine(setPosition)}
          />
          <Choice
            label={t('transfers.ageUpTo')}
            value={maxAge}
            options={[
              ['', t('transfers.anyAge')],
              ...AGE_LIMITS.map((age) => [String(age), t('transfers.years', { age })] as const),
            ]}
            onChange={refine(setMaxAge)}
          />
          <Choice
            label={t('transfers.overallFrom')}
            value={minOverall}
            options={[['', t('transfers.anyFemale')], ...OVERALL_FLOORS.map((one) => [String(one), String(one)] as const)]}
            onChange={refine(setMinOverall)}
          />
          <Choice
            label={t('transfers.priceUpTo')}
            value={maxPrice}
            options={[['', t('transfers.anyFemale')], ...PRICE_LIMITS.map((one) => [String(one), money(one)] as const)]}
            onChange={refine(setMaxPrice)}
          />
          <Choice
            label={t('transfers.country')}
            value={countryId}
            options={[
              ['', t('transfers.all')],
              ...season.world.countries.map((one) => [one.id, dataName('country', one.id, one.name)] as const),
            ]}
            onChange={refine(setCountryId)}
          />
          <Choice
            label={t('transfers.nation')}
            value={nationality}
            options={[['', t('transfers.anyFemale')], ...nations.map((id) => [id, flags.get(id)?.name ?? id] as const)]}
            onChange={refine(setNationality)}
          />
          <Choice
            label={t('transfers.sorting')}
            value={sort}
            options={SORTS.map((one) => [one, t(`transfers.sort.${one}`)] as const)}
            onChange={(value) => setSort(value as MarketSort)}
          />
          <label className="field">
            <span className="field__label">
              <input
                type="checkbox"
                checked={affordable}
                onChange={(event) => {
                  setAffordable(event.target.checked);
                  setRows(PAGE_ROWS);
                }}
              />{' '}
              {t('transfers.affordable')}
            </span>
          </label>
        </Tile>
      </div>

      <Section title={t('transfers.scouts')}>
        <div className="grid">
          <Tile title={t('transfers.hireTitle')}>
            <Choice
              label={t('transfers.levelLabel')}
              value={String(scoutLevel)}
              options={[1, 2, 3, 4, 5].map((level) => [String(level), '★'.repeat(level) + '☆'.repeat(5 - level)] as const)}
              onChange={(value) => setScoutLevel(Number(value))}
            />
            <Stat label={t('transfers.scoutFee')} value={money(fee)} />
            <Button
              variant="primary"
              disabled={scouts.length >= MAX_MARKET_SCOUTS || club.budget.transfer < fee}
              onClick={() => game.network({ kind: 'hire', nationality: home, level: scoutLevel })}
            >
              {t('transfers.hireTitle')}
            </Button>
          </Tile>
        </div>
        <p className="screen-header__note" data-testid="network-note">
          {game.networkNote === '' ? t('transfers.networkHint') : game.networkNote}
        </p>
        <DataTable
          caption={t('transfers.scouts')}
          columns={scoutColumns}
          items={scouts}
          rowKey={(scout) => scout.id}
          emptyNote={t('transfers.scoutsEmpty')}
        />
      </Section>

      <p className="screen-header__note" data-testid="transfer-note">
        {game.transferNote === '' ? t('transfers.transferHint') : game.transferNote}
      </p>

      <Section title={t('transfers.search')}>
        <DataTable
          caption={t('transfers.results')}
          columns={marketColumns}
          items={entries}
          rowKey={(entry) => entry.player.id}
          emptyNote={t('transfers.resultsEmpty')}
        />
        {found.length > entries.length && (
          <div className="screen-header__actions">
            <Button onClick={() => setRows(rows + PAGE_ROWS)}>
              {t('transfers.more', { count: found.length - entries.length })}
            </Button>
          </div>
        )}
      </Section>

      <Section title={t('transfers.agents')}>
        <p className="screen-header__note">{t('transfers.agentsNote')}</p>
        <label className="field">
          <span className="field__label">{t('transfers.agentsByPosition')}</span>
          <select className="field__control" value={freePosition} onChange={(event) => setFreePosition(event.target.value)}>
            <option value="">{t('transfers.all')}</option>
            {POSITIONS.map((one) => (
              <option key={one} value={one}>
                {positionLabel(one)}
              </option>
            ))}
          </select>
        </label>
        <DataTable
          caption={t('transfers.agents')}
          columns={agentColumns}
          items={agents.slice(0, PAGE_ROWS)}
          rowKey={(agent) => agent.player.id}
          emptyNote={t('transfers.agentsEmpty')}
        />
      </Section>

      <Section title={t('transfers.shortlist')}>
        <DataTable
          caption={t('transfers.shortlist')}
          columns={shortlistColumns}
          items={shortlist}
          rowKey={(row) => row.player.id}
          emptyNote={t('transfers.shortlistEmpty')}
        />
      </Section>

      <Section title={t('transfers.talks')}>
        <DataTable
          caption={t('transfers.talks')}
          columns={talkColumns}
          items={season.transfer.talks}
          rowKey={(talk) => talk.id}
          emptyNote={t('transfers.talksEmpty')}
        />
      </Section>

      <Section title={t('transfers.incoming')}>
        <DataTable
          caption={t('transfers.incomingCaption')}
          columns={offerColumns}
          items={season.transfer.incoming}
          rowKey={(offer) => offer.id}
          emptyNote={t('transfers.incomingEmpty')}
        />
      </Section>

      <Section title={t('transfers.deals')}>
        <DataTable
          caption={t('transfers.dealsCaption')}
          columns={dealColumns}
          items={[...season.transfer.deals].reverse()}
          rowKey={(deal) => `${deal.playerId}-${deal.day}`}
          emptyNote={t('transfers.dealsEmpty')}
        />
      </Section>
    </>
  );
}
