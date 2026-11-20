/** Трансферы: бюджет, входящие предложения, рынок и лента состоявшихся сделок. */
import { useState } from 'react';
import type { Club, MarketEntry, Position, TransferDeal, TransferOffer } from '@core/index';
import {
  daysLeftInWindow,
  marketEntries,
  MAX_SQUAD_SIZE,
  POSITIONS,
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
import type { GameApi } from '../state/game.ts';
import { ClubName } from '../components/Crest.tsx';
import { PlayerName } from '../components/PlayerLink.tsx';

/** Сколько целей показывать: список рынка длинный, глазу нужен обзор. */
const MARKET_ROWS = 20;

export function TransfersScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const [filter, setFilter] = useState<Position | 'all'>('all');
  const { season, clubId } = game;
  const clubs = season.world.clubs;
  const club = clubs.find((item) => item.id === clubId) as Club;
  const byId = new Map(clubs.map((item) => [item.id, item]));
  const window = windowAt(season.date);
  const daysLeft = daysLeftInWindow(season.date);
  const open = window !== 'closed';
  const squadNames = new Map(
    clubs.flatMap((item) => item.squad.map((one) => [one.id, one.name] as const)),
  );

  const entries = marketEntries(season.world, clubId)
    .filter((entry) => filter === 'all' || entry.player.position === filter)
    .slice(0, MARKET_ROWS);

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
    { key: 'price', title: 'Цена', render: (entry) => money(entry.price) },
    { key: 'loan', title: 'Аренда', render: (entry) => money(entry.loanPrice) },
    { key: 'wage', title: 'Зарплата', render: (entry) => `${money(entry.wage)} / нед.` },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (entry) => (
        <span className="screen-header__actions">
          <Button
            variant="primary"
            onClick={() => game.bidFor(entry.player.id, 'buy')}
            disabled={!open}
          >
            Купить
          </Button>
          <Button onClick={() => game.bidFor(entry.player.id, 'loan')} disabled={!open}>
            Арендовать
          </Button>
        </span>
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
        </Tile>

        <Tile title="Рынок">
          <Stat
            label="Входящих предложений"
            value={
              <Badge tone={season.transfer.incoming.length > 0 ? 'draw' : 'neutral'}>
                {season.transfer.incoming.length}
              </Badge>
            }
          />
          <Stat label="Переходов в лиге" value={season.transfer.deals.length} />
          <label className="field">
            <span className="field__label">Позиция</span>
            <select
              className="field__control"
              value={filter}
              onChange={(event) => setFilter(event.target.value as Position | 'all')}
            >
              <option value="all">все</option>
              {POSITIONS.map((position) => (
                <option key={position} value={position}>
                  {positionLabel(position)}
                </option>
              ))}
            </select>
          </label>
        </Tile>
      </div>

      <p className="screen-header__note" data-testid="transfer-note">
        {game.transferNote === ''
          ? 'Сумма предложения равна запросу владельца, торг не нужен'
          : game.transferNote}
      </p>

      <Section title="Входящие предложения">
        <DataTable
          caption="Предложения по игрокам клуба"
          columns={offerColumns}
          items={season.transfer.incoming}
          rowKey={(offer) => offer.id}
          emptyNote="Предложений по игрокам клуба пока нет"
        />
      </Section>

      <Section title="Рынок">
        <DataTable
          caption="Доступные игроки лиги"
          columns={marketColumns}
          items={entries}
          rowKey={(entry) => entry.player.id}
          emptyNote="На этой позиции клубы никого не отпускают"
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
