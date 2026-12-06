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
  outcomeLabel,
  outcomeFor,
  playerNameMap,
  ratingText,
  score,
  stopText,
} from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { seasonActions } from '../state/actions.ts';
import { useScreenActions } from '../state/layers.ts';
import { ClubName, Crest } from '../components/Crest.tsx';
import { clubEuroCup, euroLeagueTable, euroNames, euroStageLabel } from '../europe.ts';
import { dataName, i18n, t } from '../i18n/index.ts';

export function HubScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  useScreenActions(seasonActions(game));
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
  const division = managedDivision(season);
  const noteParams = {
    date: fullDate(season.date),
    division: dataName('division', division.id, division.name),
    round: season.nextRound,
    rounds,
  };
  const headerNote = finished
    ? t('hub.note.finished', noteParams)
    : ownRoundsDone(season)
      ? t('hub.note.waiting', noteParams)
      : t('hub.note.round', noteParams);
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
        note={headerNote}
        actions={
          <>
            {/* В день тура главная кнопка разворачивается в два способа сыграть матч. */}
            {matchDay ? (
              <>
                <Button variant="primary" onClick={game.beginLive} disabled={locked}>
                  {t('nav.action.play')}
                </Button>
                <Button onClick={game.nextRound} disabled={locked}>
                  {t('nav.action.quick')}
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                onClick={finished && seasonOver ? game.newSeason : game.continueDay}
                disabled={locked}
              >
                {finished && seasonOver ? t('nav.action.newSeason') : t('nav.action.continue')}
              </Button>
            )}
            <Button onClick={game.wholeSeason} disabled={finished || locked}>
              {t('nav.action.season')}
            </Button>
            {/* Туры сыграны, но дни сезона ещё идут: межсезонье можно начать сразу. */}
            {finished && !seasonOver && (
              <Button onClick={game.newSeason} disabled={locked}>
                {t('nav.action.newSeason')}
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
          onSquad={() => game.openScreen('teamManagement')}
          onPlayer={game.openPlayer}
        />
      )}

      {idle && (
        <p className="screen-header__note" data-testid="idle-note">
          {t('hub.idle')}
        </p>
      )}

      <div className="grid">
        <Tile title={t('hub.last')}>
          <Button onClick={() => game.openScreen('postmatch')}>
            {t('nav.screen.postmatch')}
          </Button>
          {last === undefined ? (
            <Stat label={t('hub.notStarted')} value="—" />
          ) : (
            <>
              <Stat
                label={t('hub.teams', { home: names.get(last.homeId) ?? '', away: names.get(last.awayId) ?? '' })}
                value={score(last.result)}
                big
              />
              <Stat
                label={t('hub.outcome')}
                value={
                  <Badge tone={lastOutcome === 'none' ? 'neutral' : lastOutcome}>
                    {outcomeLabel(lastOutcome)}
                  </Badge>
                }
              />
              {last.playerOfMatch !== undefined && (
                <Stat
                  label={t('hub.playerOfMatch')}
                  value={
                    lastBest === undefined
                      ? (playerNameMap(clubs).get(last.playerOfMatch) ?? last.playerOfMatch)
                      : t('hub.playerRated', {
                          player: playerNameMap(clubs).get(last.playerOfMatch) ?? last.playerOfMatch,
                          rating: ratingText(lastBest.rating),
                        })
                  }
                />
              )}
            </>
          )}
        </Tile>

        {cup !== undefined && <CupTile title={t('hub.cup')} cup={cup} clubId={clubId} clubs={clubs} />}
        {leagueCup !== undefined && leagueCup.entrants > 0 && (
          <CupTile title={t('hub.leagueCup')} cup={leagueCup} clubId={clubId} clubs={clubs} />
        )}
        {euro !== undefined && <EuroTile names={europe} kind={euro.kind} cup={euro.cup} clubId={clubId} clubs={clubs} />}

        <Tile title={t('hub.table')}>
          <Stat
            big
            label={t('hub.place')}
            value={t('hub.placeValue', { place: tablePosition(table, clubId), total: division.clubIds.length })}
          />
          <Stat label={t('hub.matches')} value={row?.played ?? 0} />
          <Stat label={t('hub.points')} value={row?.points ?? 0} />
          <Stat label={t('hub.goals')} value={t('hub.goalsValue', { for: row?.goalsFor ?? 0, against: row?.goalsAgainst ?? 0 })} />
        </Tile>

        <Tile title={t('hub.strength')}>
          <Stat label={t('hub.attack')} value={strength.attack} />
          <Stat label={t('hub.midfield')} value={strength.midfield} />
          <Stat label={t('hub.defence')} value={strength.defence} />
          <Stat label={t('hub.chemistry')} value={t('hub.chemistryValue', { value: lineupIntegrationPct(resolveLineup(club)) })} />
          <Stat label={t('hub.reputation')} value={club.reputation} />
        </Tile>

        <Tile title={t('hub.club')}>
          <Stat label={t('hub.transferBudget')} value={money(club.budget.transfer)} />
          <Stat label={t('hub.wageRoom')} value={t('hub.perWeek', { amount: money(club.budget.wage) })} />
          <Stat label={t('hub.stadium')} value={i18n().number(club.stadiumCapacity)} />
          <Stat label={t('hub.players')} value={club.squad.length} />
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
        <Stat label={t('hub.noCup')} value="—" />
      ) : cup.winnerId !== undefined ? (
        <Stat big label={t('hub.winner')} value={<ClubName club={find(cup.winnerId)} />} />
      ) : next !== undefined ? (
        <>
          <Stat
            label={t('hub.stageDate', { stage: cupRoundLabel(next.round, cupRounds(cup.entrants)), date: dayMonth(next.date) })}
            value={next.homeId === clubId ? t('hub.home') : t('hub.away')}
          />
          <Stat
            big
            label={t('hub.opponent')}
            value={<ClubName club={find(next.homeId === clubId ? next.awayId : next.homeId)} />}
          />
        </>
      ) : (
        <Stat
          label={cup.byes.includes(clubId) ? t('hub.awaitingDraw') : plays ? t('hub.knockedOut') : t('hub.notEntered')}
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
    fixture.neutral === true ? t('hub.neutral') : fixture.homeId === clubId ? t('hub.home') : t('hub.away');
  return (
    <Tile title={names[kind]}>
      {cup.winnerId !== undefined ? (
        <Stat big label={t('hub.winner')} value={<ClubName club={find(cup.winnerId)} />} />
      ) : next !== undefined ? (
        <>
          <Stat label={t('hub.stageDate', { stage: euroStageLabel(cup, next), date: dayMonth(next.date) })} value={venue(next)} />
          <Stat
            big
            label={t('hub.opponent')}
            value={<ClubName club={find(next.homeId === clubId ? next.awayId : next.homeId)} />}
          />
        </>
      ) : (
        <Stat label={euroAlive(cup).includes(clubId) ? t('hub.awaitingDraw') : t('hub.knockedOut')} value="—" />
      )}
      {position > 0 && (
        <Stat label={t('hub.leaguePhase')} value={t('hub.leaguePhaseValue', { place: position, total: table.length })} />
      )}
    </Tile>
  );
}
