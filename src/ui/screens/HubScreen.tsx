/** Хаб: следующий матч, последний результат, место в таблице, состояние сезона. */
import type { Club } from '@core/index';
import {
  isSeasonFinished,
  lastFixtureFor,
  nextFixtureFor,
  seasonRoundCount,
  seasonTable,
  tablePosition,
  teamStrength,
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
import { dateTime, money, OUTCOME_LABELS, outcomeFor, score, sizeKb } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { AUTOSAVE_SLOT, MANUAL_SLOTS } from '../state/game.ts';

interface SlotRow {
  readonly id: string;
  readonly title: string;
  readonly updatedAtIso?: string;
  readonly sizeBytes?: number;
  readonly manual: boolean;
}

function slotRows(game: GameApi): readonly SlotRow[] {
  const known = new Map(game.slots.map((slot) => [slot.id, slot]));
  const rows: SlotRow[] = [
    { id: AUTOSAVE_SLOT, title: 'Автосейв', manual: false },
    ...MANUAL_SLOTS.map((id, index) => ({ id, title: `Слот ${index + 1}`, manual: true })),
  ];
  return rows.map((row) => {
    const found = known.get(row.id);
    return found === undefined
      ? row
      : { ...row, updatedAtIso: found.updatedAtIso, sizeBytes: found.sizeBytes };
  });
}

function slotColumns(game: GameApi): readonly Column<SlotRow>[] {
  return [
    { key: 'title', title: 'Слот', text: true, render: (row) => row.title },
    {
      key: 'updated',
      title: 'Записан',
      text: true,
      render: (row) => (row.updatedAtIso === undefined ? 'пусто' : dateTime(row.updatedAtIso)),
    },
    {
      key: 'size',
      title: 'Размер',
      render: (row) => (row.sizeBytes === undefined ? '—' : sizeKb(row.sizeBytes)),
    },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (row) => (
        <span className="screen-header__actions">
          <Button onClick={() => game.saveTo(row.id)} disabled={!row.manual}>
            Сохранить
          </Button>
          <Button onClick={() => game.loadFrom(row.id)} disabled={row.updatedAtIso === undefined}>
            Загрузить
          </Button>
          <Button onClick={() => game.removeSlot(row.id)} disabled={row.updatedAtIso === undefined}>
            Удалить
          </Button>
        </span>
      ),
    },
  ];
}

export function HubScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const clubs = season.league.clubs;
  const club = clubs.find((item) => item.id === clubId) as Club;
  const names = new Map(clubs.map((item) => [item.id, item.name]));
  const table = seasonTable(season);
  const row = table.find((item) => item.clubId === clubId);
  const strength = teamStrength(club);
  const next = nextFixtureFor(season, clubId);
  const last = lastFixtureFor(season, clubId);
  const finished = isSeasonFinished(season);
  const rounds = seasonRoundCount(season);
  const lastOutcome = last === undefined ? 'none' : outcomeFor(last, clubId);
  // Уволенный тренер не ведёт матчи: сезон продолжается только после назначения.
  const idle = !season.career.employed;

  return (
    <>
      <ScreenHeader
        title={club.name}
        note={`${season.league.name} · сезон ${finished ? 'завершён' : `тур ${season.nextRound} из ${rounds}`}`}
        actions={
          <>
            <Button variant="primary" onClick={game.nextRound} disabled={finished || idle}>
              Сыграть тур
            </Button>
            <Button onClick={game.wholeSeason} disabled={finished || idle}>
              Сыграть сезон
            </Button>
            <Button onClick={game.newSeason} disabled={!finished || idle}>
              Новый сезон
            </Button>
            <Button onClick={game.restart}>Сбросить</Button>
          </>
        }
      />

      {idle && (
        <p className="screen-header__note" data-testid="idle-note">
          Совет уволил тренера: примите предложение работы на экране «Совет»
        </p>
      )}

      <label className="field">
        <span className="field__label">Клуб</span>
        <select
          className="field__control"
          value={clubId}
          onChange={(event) => game.selectClub(event.target.value)}
        >
          {clubs.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>

      <div className="grid">
        <Tile title="Следующий матч">
          {next === undefined ? (
            <Stat label="Матчей больше нет" value="—" />
          ) : (
            <>
              <Stat
                label={`Тур ${next.round}`}
                value={next.homeId === clubId ? 'дома' : 'в гостях'}
              />
              <Stat
                big
                label="Соперник"
                value={names.get(next.homeId === clubId ? next.awayId : next.homeId) ?? '—'}
              />
            </>
          )}
        </Tile>

        <Tile title="Последний матч">
          {last === undefined ? (
            <Stat label="Сезон ещё не начался" value="—" />
          ) : (
            <>
              <Stat
                label={`${names.get(last.homeId) ?? ''} — ${names.get(last.awayId) ?? ''}`}
                value={score(last.result)}
                big
              />
              <Stat
                label="Исход"
                value={
                  <Badge tone={lastOutcome === 'none' ? 'neutral' : lastOutcome}>
                    {OUTCOME_LABELS[lastOutcome]}
                  </Badge>
                }
              />
            </>
          )}
        </Tile>

        <Tile title="Таблица">
          <Stat big label="Место" value={`${tablePosition(table, clubId)} из ${clubs.length}`} />
          <Stat label="Матчи" value={row?.played ?? 0} />
          <Stat label="Очки" value={row?.points ?? 0} />
          <Stat label="Мячи" value={`${row?.goalsFor ?? 0} : ${row?.goalsAgainst ?? 0}`} />
        </Tile>

        <Tile title="Сила состава">
          <Stat label="Атака" value={strength.attack} />
          <Stat label="Центр" value={strength.midfield} />
          <Stat label="Оборона" value={strength.defence} />
          <Stat label="Репутация" value={club.reputation} />
        </Tile>

        <Tile title="Клуб">
          <Stat label="Трансферный бюджет" value={money(club.budget.transfer)} />
          <Stat label="Свободная ведомость" value={`${money(club.budget.wage)} / нед.`} />
          <Stat label="Стадион" value={club.stadiumCapacity.toLocaleString('ru-RU')} />
          <Stat label="Игроков" value={club.squad.length} />
        </Tile>
      </div>

      <Section title="Сохранения">
        <p className="screen-header__note" data-testid="save-note">
          {game.saveNote === '' ? 'Автосейв пишется после каждого тура' : game.saveNote}
        </p>
        <DataTable
          caption="Слоты сохранений"
          columns={slotColumns(game)}
          items={slotRows(game)}
          rowKey={(row) => row.id}
        />
      </Section>
    </>
  );
}
