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
  plural,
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

/** Страница выдачи поиска: рынок из тысяч игроков листается порциями. */
const PAGE_ROWS = 20;

const SORT_LABELS: Record<MarketSort, string> = {
  overall: 'по силе',
  potential: 'по потенциалу',
  price: 'по цене',
  age: 'по возрасту',
};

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

const TALK_STAGE_LABELS = { club: 'торг с клубом', player: 'контракт с игроком', failed: 'сорваны' } as const;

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
  const flags = useMemo(() => nationFlags(dataset, season.world), [dataset, season.world]);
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
      return <Badge tone="win">известен</Badge>;
    }
    if (busy !== undefined) {
      return <Badge tone="draw">разведка {estimate.pct}%</Badge>;
    }
    return (
      <span className="screen-header__actions">
        <span>{estimate.pct}%</span>
        <Button
          disabled={freeScout === undefined}
          onClick={() => freeScout !== undefined && game.network({ kind: 'assign', scoutId: freeScout.id, playerId })}
        >
          Скаут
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
        aria-label={listed ? 'Убрать из шортлиста' : 'В шортлист'}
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
              Предконтракт
            </Button>
          ) : null;
        })()}
      <Button variant="primary" onClick={() => game.openTalk(playerId, 'buy')} disabled={!open || !available}>
        Переговоры
      </Button>
      <Button onClick={() => game.openTalk(playerId, 'loan')} disabled={!open || !available}>
        Аренда
      </Button>
    </span>
  );

  const offerColumns: readonly Column<TransferOffer>[] = [
    {
      key: 'player',
      title: 'Игрок',
      text: true,
      render: (offer) => squadNames.get(offer.playerId) ?? offer.playerId,
    },
    {
      key: 'from',
      title: 'Покупатель',
      text: true,
      render: (offer) => <ClubName club={byId.get(offer.toClubId)} short />,
    },
    { key: 'kind', title: 'Вид', text: true, render: (offer) => transferKindLabel(offer.kind) },
    { key: 'fee', title: 'Сумма', render: (offer) => money(offer.fee) },
    { key: 'wage', title: 'Зарплата', render: (offer) => `${money(offer.wage)} / нед.` },
    { key: 'day', title: 'Дата', text: true, render: (offer) => dayMonth(offer.day) },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (offer) => (
        <span className="screen-header__actions">
          <Button variant="primary" onClick={() => game.acceptOffer(offer.id)}>
            Принять
          </Button>
          <Button onClick={() => game.rejectOffer(offer.id)}>Отклонить</Button>
        </span>
      ),
    },
  ];

  const agents = season.freeAgents.filter((agent) => freePosition === '' || agent.player.position === freePosition);
  const agentColumns: readonly Column<FreeAgent>[] = [
    { key: 'pos', title: 'Поз.', render: (agent) => positionLabel(agent.player.position) },
    {
      key: 'name',
      title: 'Игрок',
      text: true,
      render: (agent) => <PlayerName name={agent.player.name} nationality={agent.player.nationality} />,
    },
    { key: 'age', title: 'Возраст', render: (agent) => agent.player.age },
    { key: 'overall', title: 'OVR', render: (agent) => rangeText(freeAgentEstimate(season, agent.player).overall) },
    { key: 'days', title: 'Без клуба', render: (agent) => `${season.date - agent.since} дн.` },
    {
      key: 'demand',
      title: 'Запрос',
      render: (agent) =>
        `${money(freeAgentDemand(agent, expectedRole(agent.player, club), false, season.date))} / нед.`,
    },
    {
      key: 'known',
      title: 'Знание',
      text: true,
      render: (agent) => knowledge(agent.player.id, freeAgentEstimate(season, agent.player)),
    },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (agent) => (
        <Button variant="primary" onClick={() => game.openContract(agent.player.id, 'free')}>
          Подписать
        </Button>
      ),
    },
  ];

  const marketColumns: readonly Column<MarketEntry>[] = [
    { key: 'star', title: '★', text: true, render: (entry) => star(entry.player.id) },
    { key: 'pos', title: 'Поз.', render: (entry) => positionLabel(entry.player.position) },
    {
      key: 'name',
      title: 'Игрок',
      text: true,
      render: (entry) => <PlayerName name={entry.player.name} nationality={entry.player.nationality} />,
    },
    { key: 'club', title: 'Клуб', text: true, render: (entry) => entry.clubShortName },
    { key: 'age', title: 'Возраст', render: (entry) => entry.player.age },
    { key: 'overall', title: 'OVR', render: (entry) => rangeText((estimateFor(entry.player.id, entry) as Estimate).overall) },
    {
      key: 'potential',
      title: 'Потенциал',
      render: (entry) => rangeText((estimateFor(entry.player.id, entry) as Estimate).potential),
    },
    {
      key: 'gain',
      title: 'Усиление',
      render: (entry) =>
        signed(midpoint((estimateFor(entry.player.id, entry) as Estimate).overall) - positionBest(club, entry.player.position)),
    },
    { key: 'value', title: 'Стоимость', render: (entry) => moneyRange((estimateFor(entry.player.id, entry) as Estimate).value) },
    { key: 'known', title: 'Знание', text: true, render: (entry) => knowledge(entry.player.id, estimateFor(entry.player.id, entry)) },
    { key: 'wage', title: 'Зарплата', render: (entry) => `${money(entry.player.contract.wage)} / нед.` },
    { key: 'actions', title: 'Действия', text: true, render: (entry) => talkButtons(entry.player.id, true) },
  ];

  const shortlistColumns: readonly Column<{ readonly player: Player; readonly club: Club }>[] = [
    { key: 'star', title: '★', text: true, render: (row) => star(row.player.id) },
    { key: 'pos', title: 'Поз.', render: (row) => positionLabel(row.player.position) },
    {
      key: 'name',
      title: 'Игрок',
      text: true,
      render: (row) => <PlayerName name={row.player.name} nationality={row.player.nationality} />,
    },
    { key: 'club', title: 'Клуб', text: true, render: (row) => <ClubName club={row.club} short /> },
    { key: 'age', title: 'Возраст', render: (row) => row.player.age },
    { key: 'overall', title: 'OVR', render: (row) => rangeText((estimateFor(row.player.id) as Estimate).overall) },
    { key: 'potential', title: 'Потенциал', render: (row) => rangeText((estimateFor(row.player.id) as Estimate).potential) },
    { key: 'value', title: 'Стоимость', render: (row) => moneyRange((estimateFor(row.player.id) as Estimate).value) },
    {
      key: 'known',
      title: 'Знание',
      text: true,
      render: (row) => (row.club.id === clubId ? '—' : knowledge(row.player.id, estimateFor(row.player.id))),
    },
    {
      key: 'status',
      title: 'Статус',
      text: true,
      render: (row) =>
        row.club.id === clubId ? (
          <Badge tone="win">в команде</Badge>
        ) : onMarket.has(row.player.id) ? (
          <Badge>продаётся</Badge>
        ) : (
          <Badge tone="loss">не отпускают</Badge>
        ),
    },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (row) => talkButtons(row.player.id, row.club.id !== clubId && onMarket.has(row.player.id)),
    },
  ];

  const scoutColumns: readonly Column<MarketScout>[] = [
    {
      key: 'name',
      title: 'Скаут',
      text: true,
      render: (scout) => <PlayerName name={scout.name} nationality={scout.nationality} />,
    },
    { key: 'level', title: 'Уровень', text: true, render: (scout) => '★'.repeat(scout.level) + '☆'.repeat(5 - scout.level) },
    {
      key: 'target',
      title: 'Задание',
      text: true,
      render: (scout) =>
        scout.playerId === undefined ? (
          <Badge>свободен</Badge>
        ) : (
          <Badge tone="draw">
            {squadNames.get(scout.playerId) ?? scout.playerId} · {estimateFor(scout.playerId)?.pct ?? 0}%
          </Badge>
        ),
    },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (scout) => (
        <span className="screen-header__actions">
          {scout.playerId !== undefined && (
            <Button onClick={() => game.network({ kind: 'assign', scoutId: scout.id, playerId: undefined })}>Снять</Button>
          )}
          <Button onClick={() => game.network({ kind: 'fire', scoutId: scout.id })}>Уволить</Button>
        </span>
      ),
    },
  ];

  const talkColumns: readonly Column<Talk>[] = [
    { key: 'player', title: 'Игрок', text: true, render: (talk) => squadNames.get(talk.playerId) ?? talk.playerId },
    { key: 'club', title: 'Клуб', text: true, render: (talk) => <ClubName club={byId.get(talk.fromClubId)} short /> },
    { key: 'kind', title: 'Вид', text: true, render: (talk) => transferKindLabel(talk.kind) },
    {
      key: 'stage',
      title: 'Этап',
      text: true,
      render: (talk) =>
        isBlocked(talk, season.date) ? (
          <Badge tone="loss">сорваны до {dayMonth(talk.blockedUntil ?? season.date)}</Badge>
        ) : (
          <Badge tone="draw">{TALK_STAGE_LABELS[talk.stage]}</Badge>
        ),
    },
    { key: 'amount', title: 'Сумма', render: (talk) => money(talk.agreedFee ?? talk.counterFee ?? 0) },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (talk) => (
        <Button onClick={() => game.openTalk(talk.playerId, talk.kind)} disabled={!open}>
          Открыть
        </Button>
      ),
    },
  ];

  const dealColumns: readonly Column<TransferDeal>[] = [
    { key: 'day', title: 'Дата', text: true, render: (deal) => dayMonth(deal.day) },
    { key: 'player', title: 'Игрок', text: true, render: (deal) => deal.playerName },
    {
      key: 'move',
      title: 'Переход',
      text: true,
      render: (deal) => (
        <>
          <ClubName club={byId.get(deal.fromClubId)} short /> →{' '}
          <ClubName club={byId.get(deal.toClubId)} short />
        </>
      ),
    },
    { key: 'kind', title: 'Вид', text: true, render: (deal) => transferKindLabel(deal.kind) },
    { key: 'fee', title: 'Сумма', render: (deal) => money(deal.fee) },
  ];

  return (
    <>
      <ScreenHeader
        title="Трансферы"
        note={`${club.name} · ${windowLabel(window)}${open ? ` · до закрытия ${daysLeft} ${plural(daysLeft, 'день', 'дня', 'дней')}` : ''}`}
      />

      <div className="grid">
        <Tile title="Бюджет">
          <Stat big label="Трансферный" value={money(club.budget.transfer)} />
          <Stat label="Свободная ведомость" value={`${money(club.budget.wage)} / нед.`} />
          <Stat label="Игроков" value={`${club.squad.length} из ${MAX_SQUAD_SIZE}`} />
          <Stat
            label="Входящих предложений"
            value={
              <Badge tone={season.transfer.incoming.length > 0 ? 'draw' : 'neutral'}>
                {season.transfer.incoming.length}
              </Badge>
            }
          />
        </Tile>

        <Tile title="Поиск">
          <Choice
            label="Позиция"
            value={position}
            options={[['', 'все'], ...POSITIONS.map((one) => [one, positionLabel(one)] as const)]}
            onChange={refine(setPosition)}
          />
          <Choice
            label="Возраст до"
            value={maxAge}
            options={[['', 'любой'], ...AGE_LIMITS.map((age) => [String(age), `${age} лет`] as const)]}
            onChange={refine(setMaxAge)}
          />
          <Choice
            label="Сила от"
            value={minOverall}
            options={[['', 'любая'], ...OVERALL_FLOORS.map((one) => [String(one), String(one)] as const)]}
            onChange={refine(setMinOverall)}
          />
          <Choice
            label="Цена до"
            value={maxPrice}
            options={[['', 'любая'], ...PRICE_LIMITS.map((one) => [String(one), money(one)] as const)]}
            onChange={refine(setMaxPrice)}
          />
          <Choice
            label="Страна клуба"
            value={countryId}
            options={[['', 'все'], ...season.world.countries.map((one) => [one.id, one.name] as const)]}
            onChange={refine(setCountryId)}
          />
          <Choice
            label="Нация"
            value={nationality}
            options={[['', 'любая'], ...nations.map((id) => [id, flags.get(id)?.name ?? id] as const)]}
            onChange={refine(setNationality)}
          />
          <Choice
            label="Сортировка"
            value={sort}
            options={Object.entries(SORT_LABELS)}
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
              только по карману
            </span>
          </label>
        </Tile>
      </div>

      <Section title="Скауты рынка">
        <div className="grid">
          <Tile title="Нанять скаута рынка">
            <Choice
              label="Уровень — скорость разведки"
              value={String(scoutLevel)}
              options={[1, 2, 3, 4, 5].map((level) => [String(level), '★'.repeat(level) + '☆'.repeat(5 - level)] as const)}
              onChange={(value) => setScoutLevel(Number(value))}
            />
            <Stat label="Плата" value={money(fee)} />
            <Button
              variant="primary"
              disabled={scouts.length >= MAX_MARKET_SCOUTS || club.budget.transfer < fee}
              onClick={() => game.network({ kind: 'hire', nationality: home, level: scoutLevel })}
            >
              Нанять скаута рынка
            </Button>
          </Tile>
        </div>
        <p className="screen-header__note" data-testid="network-note">
          {game.networkNote === ''
            ? 'Чужие игроки видны оценкой: точнее для своего дивизиона, вслепую — за границей. Скаут уточняет её до отчёта'
            : game.networkNote}
        </p>
        <DataTable
          caption="Скауты рынка"
          columns={scoutColumns}
          items={scouts}
          rowKey={(scout) => scout.id}
          emptyNote="Скаутов рынка нет"
        />
      </Section>

      <p className="screen-header__note" data-testid="transfer-note">
        {game.transferNote === ''
          ? 'Сделка идёт в два шага: сумма с клубом, затем контракт с игроком'
          : game.transferNote}
      </p>

      <Section title="Поиск">
        <DataTable
          caption="Результаты поиска"
          columns={marketColumns}
          items={entries}
          rowKey={(entry) => entry.player.id}
          emptyNote="Под эти условия никто не продаётся"
        />
        {found.length > entries.length && (
          <div className="screen-header__actions">
            <Button onClick={() => setRows(rows + PAGE_ROWS)}>
              Показать ещё ({found.length - entries.length})
            </Button>
          </div>
        )}
      </Section>

      <Section title="Свободные агенты">
        <p className="screen-header__note">
          Игроки без контракта подписываются в любой день без суммы клубу; чем дольше без клуба, тем меньше просят.
        </p>
        <label className="field">
          <span className="field__label">Агенты по позиции</span>
          <select className="field__control" value={freePosition} onChange={(event) => setFreePosition(event.target.value)}>
            <option value="">все</option>
            {POSITIONS.map((one) => (
              <option key={one} value={one}>
                {positionLabel(one)}
              </option>
            ))}
          </select>
        </label>
        <DataTable
          caption="Свободные агенты"
          columns={agentColumns}
          items={agents.slice(0, PAGE_ROWS)}
          rowKey={(agent) => agent.player.id}
          emptyNote="Свободных агентов нет: они появятся, когда клубы начнут отпускать игроков"
        />
      </Section>

      <Section title="Шортлист">
        <DataTable
          caption="Шортлист"
          columns={shortlistColumns}
          items={shortlist}
          rowKey={(row) => row.player.id}
          emptyNote="Отмечайте игроков звёздочкой в поиске"
        />
      </Section>

      <Section title="Переговоры">
        <DataTable
          caption="Переговоры"
          columns={talkColumns}
          items={season.transfer.talks}
          rowKey={(talk) => talk.id}
          emptyNote="Переговоров нет"
        />
      </Section>

      <Section title="Входящие предложения">
        <DataTable
          caption="Предложения по игрокам клуба"
          columns={offerColumns}
          items={season.transfer.incoming}
          rowKey={(offer) => offer.id}
          emptyNote="Предложений по игрокам клуба пока нет"
        />
      </Section>

      <Section title="Переходы">
        <DataTable
          caption="Состоявшиеся переходы"
          columns={dealColumns}
          items={[...season.transfer.deals].reverse()}
          rowKey={(deal) => `${deal.playerId}-${deal.day}`}
          emptyNote="Переходов ещё не было"
        />
      </Section>
    </>
  );
}
