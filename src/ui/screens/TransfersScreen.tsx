/**
 * Трансферный центр: бюджет, поиск по рынку с фильтрами, шортлист, переговоры,
 * входящие предложения и лента переходов. Сделка идёт через панель переговоров.
 */
import { useMemo, useState } from 'react';
import type { Club, MarketEntry, MarketFilter, MarketSort, Player, Position, Talk, TransferDeal, TransferOffer } from '@core/index';
import {
  daysLeftInWindow,
  isBlocked,
  MAX_SQUAD_SIZE,
  marketEntries,
  nationIds,
  POSITIONS,
  searchMarket,
  upgradeGain,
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
  plural,
  positionLabel,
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
  const found = searchMarket(season.world, clubId, filter);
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

  const talkButtons = (playerId: string, available: boolean) => (
    <span className="screen-header__actions">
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
    { key: 'overall', title: 'OVR', render: (entry) => entry.player.overall },
    { key: 'potential', title: 'Потенциал', render: (entry) => entry.player.potential },
    { key: 'gain', title: 'Усиление', render: (entry) => signed(upgradeGain(club, entry.player)) },
    { key: 'value', title: 'Стоимость', render: (entry) => money(entry.player.value) },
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
    { key: 'overall', title: 'OVR', render: (row) => row.player.overall },
    { key: 'potential', title: 'Потенциал', render: (row) => row.player.potential },
    { key: 'value', title: 'Стоимость', render: (row) => money(row.player.value) },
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
