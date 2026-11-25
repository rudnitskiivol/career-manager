/** Хаб: следующий матч, последний результат, место в таблице, состояние сезона. */
import type { Club, CupState, EuroCup, EuroKind, EuropeNames } from '@core/index';
import {
  lineupIntegrationPct,
  resolveLineup,
  atSeasonEnd,
  euroAlive,
  clubCup,
  cupRounds,
  nextCupTie,
  isMatchDay,
  matchBriefing,
  isSeasonFinished,
  lastFixtureFor,
  managedDivision,
  ownRoundsDone,
  seasonRoundCount,
  seasonTable,
  tablePosition,
  teamStrength,
} from '@core/index';
import { Badge, Button, ScreenHeader, Stat, Tile } from '../components/index.tsx';
import { Briefing } from '../components/Briefing.tsx';
import { NextMatch } from '../components/NextMatch.tsx';
import {
  cupRoundLabel,
  dayMonth,
  fullDate,
  money,
  OUTCOME_LABELS,
  outcomeFor,
  playerNameMap,
  ratingText,
  score,
  stopText,
} from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { ClubName, Crest } from '../components/Crest.tsx';
import { clubEuroCup, euroLeagueTable, euroNames, euroStageLabel } from '../europe.ts';

export function HubScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const clubs = season.world.clubs;
  const club = clubs.find((item) => item.id === clubId) as Club;
  const names = new Map(clubs.map((item) => [item.id, item.name]));
  const table = seasonTable(season);
  const row = table.find((item) => item.clubId === clubId);
  const strength = teamStrength(club);
  const last = lastFixtureFor(season, clubId);
  const finished = isSeasonFinished(season);
  const rounds = seasonRoundCount(season);
  // Свои туры могут закончиться раньше, чем доиграют дивизионы другого размера.
  const roundLabel = finished
    ? 'завершён'
    : ownRoundsDone(season)
      ? 'туры сыграны, другие дивизионы доигрывают'
      : `тур ${season.nextRound} из ${rounds}`;
  const lastOutcome = last === undefined ? 'none' : outcomeFor(last, clubId);
  const cup = clubCup(season, 'cup');
  const leagueCup = clubCup(season, 'league-cup');
  const europe = euroNames(game.dataset);
  const euro = clubEuroCup(season.europe, clubId);
  const lastBest = last?.ratings?.find((one) => one.playerId === last.playerOfMatch);
  // Уволенный тренер не ведёт матчи: сезон продолжается только после назначения.
  const idle = !season.career.employed;
  // Пока идёт симуляция, новые ходы не начинаются: время уже движется.
  const locked = idle || game.busy !== undefined;
  const matchDay = isMatchDay(season);
  const seasonOver = atSeasonEnd(season);
  // Сводка нужна только в день тура: кнопки матча показываются вместе с ней.
  const briefing = matchDay && !idle ? matchBriefing(season) : undefined;

  return (
    <>
      <ScreenHeader
        title={club.name}
        icon={<Crest club={club} size={48} />}
        note={`${fullDate(season.date)} · ${managedDivision(season).name} · сезон ${roundLabel}`}
        actions={
          <>
            {/* В день тура главная кнопка разворачивается в два способа сыграть матч. */}
            {matchDay ? (
              <>
                <Button variant="primary" onClick={game.beginLive} disabled={locked}>
                  Выйти на матч
                </Button>
                <Button onClick={game.nextRound} disabled={locked}>
                  Быстрая симуляция
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                onClick={finished && seasonOver ? game.newSeason : game.continueDay}
                disabled={locked}
              >
                {finished && seasonOver ? 'Новый сезон' : 'Продолжить'}
              </Button>
            )}
            <Button onClick={game.wholeSeason} disabled={finished || locked}>
              Сыграть сезон
            </Button>
            {/* Туры сыграны, но дни сезона ещё идут: межсезонье можно начать сразу. */}
            {finished && !seasonOver && (
              <Button onClick={game.newSeason} disabled={locked}>
                Новый сезон
              </Button>
            )}
          </>
        }
      />

      {game.stop !== undefined && !idle && (
        <p className="screen-header__note" role="status" data-testid="stop-note">
          {stopText(game.stop)}
        </p>
      )}

      <NextMatch season={season} clubId={clubId} europe={europe} />

      {briefing !== undefined && (
        <Briefing
          briefing={briefing}
          clubs={clubs}
          onSquad={() => game.openScreen('squad')}
          onPlayer={game.openPlayer}
        />
      )}

      {idle && (
        <p className="screen-header__note" data-testid="idle-note">
          Совет уволил тренера: примите предложение работы на экране «Совет»
        </p>
      )}

      <div className="grid">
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
              {last.playerOfMatch !== undefined && (
                <Stat
                  label="Игрок матча"
                  value={`${playerNameMap(clubs).get(last.playerOfMatch) ?? last.playerOfMatch}${
                    lastBest === undefined ? '' : `, ${ratingText(lastBest.rating)}`
                  }`}
                />
              )}
            </>
          )}
        </Tile>

        {cup !== undefined && <CupTile title="Кубок" cup={cup} clubId={clubId} clubs={clubs} />}
        {leagueCup !== undefined && leagueCup.entrants > 0 && (
          <CupTile title="Кубок лиги" cup={leagueCup} clubId={clubId} clubs={clubs} />
        )}
        {euro !== undefined && <EuroTile names={europe} kind={euro.kind} cup={euro.cup} clubId={clubId} clubs={clubs} />}

        <Tile title="Таблица">
          <Stat big label="Место" value={`${tablePosition(table, clubId)} из ${managedDivision(season).clubIds.length}`} />
          <Stat label="Матчи" value={row?.played ?? 0} />
          <Stat label="Очки" value={row?.points ?? 0} />
          <Stat label="Мячи" value={`${row?.goalsFor ?? 0} : ${row?.goalsAgainst ?? 0}`} />
        </Tile>

        <Tile title="Сила состава">
          <Stat label="Атака" value={strength.attack} />
          <Stat label="Центр" value={strength.midfield} />
          <Stat label="Оборона" value={strength.defence} />
          <Stat label="Сыгранность" value={`${lineupIntegrationPct(resolveLineup(club))}%`} />
          <Stat label="Репутация" value={club.reputation} />
        </Tile>

        <Tile title="Клуб">
          <Stat label="Трансферный бюджет" value={money(club.budget.transfer)} />
          <Stat label="Свободная ведомость" value={`${money(club.budget.wage)} / нед.`} />
          <Stat label="Стадион" value={club.stadiumCapacity.toLocaleString('ru-RU')} />
          <Stat label="Игроков" value={club.squad.length} />
        </Tile>
      </div>
    </>
  );
}

/** Плитка кубка: обладатель, ближайшая пара или почему её нет. */
function CupTile({
  title,
  cup,
  clubId,
  clubs,
}: {
  readonly title: string;
  readonly cup: CupState;
  readonly clubId: string;
  readonly clubs: readonly Club[];
}): React.JSX.Element {
  const next = nextCupTie(cup, clubId);
  const find = (id: string | undefined) => clubs.find((one) => one.id === id);
  const plays = cup.ties.some((tie) => tie.homeId === clubId || tie.awayId === clubId) || cup.byes.includes(clubId);
  return (
    <Tile title={title}>
      {cup.ties.length === 0 ? (
        <Stat label="В этом сезоне кубка нет" value="—" />
      ) : cup.winnerId !== undefined ? (
        <Stat big label="Обладатель" value={<ClubName club={find(cup.winnerId)} />} />
      ) : next !== undefined ? (
        <>
          <Stat
            label={`${cupRoundLabel(next.round, cupRounds(cup.entrants))} · ${dayMonth(next.date)}`}
            value={next.homeId === clubId ? 'дома' : 'в гостях'}
          />
          <Stat
            big
            label="Соперник"
            value={<ClubName club={find(next.homeId === clubId ? next.awayId : next.homeId)} />}
          />
        </>
      ) : (
        <Stat
          label={cup.byes.includes(clubId) ? 'Ждём жребия' : plays ? 'Клуб выбыл' : 'Клуб не участвует'}
          value="—"
        />
      )}
    </Tile>
  );
}

/** Плитка еврокубка: место в этапе лиги, ближайший матч или итог клуба. */
function EuroTile({
  names,
  kind,
  cup,
  clubId,
  clubs,
}: {
  readonly names: EuropeNames;
  readonly kind: EuroKind;
  readonly cup: EuroCup;
  readonly clubId: string;
  readonly clubs: readonly Club[];
}): React.JSX.Element {
  const find = (id: string | undefined) => clubs.find((one) => one.id === id);
  const next = cup.fixtures.find(
    (fixture) => fixture.result === undefined && (fixture.homeId === clubId || fixture.awayId === clubId),
  );
  const table = cup.seeds === undefined ? euroLeagueTable(cup, clubs) : [];
  const position = table.findIndex((row) => row.clubId === clubId) + 1;
  const venue = (fixture: NonNullable<typeof next>) =>
    fixture.neutral === true ? 'нейтральное поле' : fixture.homeId === clubId ? 'дома' : 'в гостях';
  return (
    <Tile title={names[kind]}>
      {cup.winnerId !== undefined ? (
        <Stat big label="Обладатель" value={<ClubName club={find(cup.winnerId)} />} />
      ) : next !== undefined ? (
        <>
          <Stat label={`${euroStageLabel(cup, next)} · ${dayMonth(next.date)}`} value={venue(next)} />
          <Stat big label="Соперник" value={<ClubName club={find(next.homeId === clubId ? next.awayId : next.homeId)} />} />
        </>
      ) : (
        <Stat label={euroAlive(cup).includes(clubId) ? 'Ждём жребия' : 'Клуб выбыл'} value="—" />
      )}
      {position > 0 && <Stat label="Этап лиги" value={`${position} место из ${table.length}`} />}
    </Tile>
  );
}
