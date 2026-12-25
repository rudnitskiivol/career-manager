/**
 * Разбор сезона, как в FC перед новым сезоном: место и чемпион, вердикт совета
 * по задачам с доверием «было → станет» и награды сезона. Решение совета
 * считает ядро (`seasonVerdict`) на тех же входах, что и межсезонье, — «Начать
 * новый сезон» исполняет ровно то, что показано.
 */
import type { Club, PlayerSeasonStats } from '@core/index';
import {
  averageRating,
  managedDivision,
  seasonTable,
  seasonBaseTrust,
  seasonVerdict,
  topScorerAward,
  topScorers,
  TRUST_MAX,
} from '@core/index';
import { useEffect } from 'react';
import { Crest } from '../components/Crest.tsx';
import { goalText } from '../components/GoalsSection.tsx';
import { Portrait } from '../components/Identity.tsx';
import { Pill, ScreenHeader } from '../components/Shell.tsx';
import { objectiveText, ratingText } from '../format.ts';
import { dataName, useI18n } from '../i18n/index.ts';
import { nameParts } from '../names.ts';
import { hintOnly, padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';

/** Сколько матчей с оценкой нужно, чтобы попасть в игроки сезона клуба. */
const MIN_RATED = 10;

function Award({
  title,
  playerId,
  name,
  club,
  value,
  label,
}: {
  readonly title: string;
  readonly playerId: string;
  readonly name: string;
  readonly club: Club | undefined;
  readonly value: string;
  readonly label: string;
}): React.JSX.Element {
  const { first, last } = nameParts(name);
  return (
    <section className="panel post__motm review__award" aria-label={title}>
      <span className="post__kicker">{title}</span>
      <Portrait player={{ id: playerId, name }} club={club} size={72} />
      <span className="mut">{first}</span>
      <span className="hx post__last">{last}</span>
      <span className="post__motmStats">
        <span>
          <b>{value}</b>
          <span className="mut">{label}</span>
        </span>
        {club !== undefined && (
          <span className="review__club">
            <Crest club={club} size={28} />
          </span>
        )}
      </span>
    </section>
  );
}

function Mark({ met }: { readonly met: boolean }): React.JSX.Element {
  const { t } = useI18n();
  return (
    <span className="chip" data-tone={met ? undefined : 'loss'}>
      {met ? t('season.review.met') : t('season.review.failed')}
    </span>
  );
}

export function SeasonReviewScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const byId = new Map(season.world.clubs.map((club) => [club.id, club]));
  const club = byId.get(clubId);
  const division = managedDivision(season);
  const table = seasonTable(season);
  const champion = table[0];
  const verdict = seasonVerdict(season);
  const employed = season.career.employed;
  const locked = game.busy !== undefined;

  // Фокус на «Начать новый сезон» с открытия: A и Enter ведут дальше, как в FC.
  useEffect(() => {
    document.querySelector<HTMLElement>('main [data-primary]')?.focus({ preventScroll: true });
  }, []);

  const start = () => {
    game.newSeason();
    game.openScreen('hub');
  };
  useScreenActions([
    hintOnly('A', 'review:start', t('season.start')),
    padAction('Y', 'review:details', t('nav.screen.summary'), () => game.openScreen('summary')),
  ]);

  const tone = !employed ? 'draw' : verdict.fired ? 'loss' : verdict.met ? 'win' : 'draw';
  const headline = verdict.fired
    ? t('season.review.verdict.fired')
    : verdict.met
      ? t('season.review.verdict.met')
      : verdict.warned
        ? t('season.review.verdict.warned')
        : t('season.review.verdict.failed');

  // Бомбардир своего дивизиона: игрок другой страны в итогах сезона ни к чему.
  const divisionIds = new Set(division.clubIds);
  const leagueScorer = topScorerAward(
    season.world,
    season.playerStats.filter((row) => divisionIds.has(row.clubId)),
  );
  const own: readonly PlayerSeasonStats[] = season.playerStats.filter((row) => row.clubId === clubId);
  const ownScorer = topScorers(own, 1)[0];
  // Игрок сезона клуба — лучшая средняя оценка среди тех, кто играл регулярно.
  const ownBest = own
    .filter((row) => row.ratedMatches >= MIN_RATED)
    .reduce<PlayerSeasonStats | undefined>(
      (best, row) =>
        best === undefined || (averageRating(row) ?? 0) > (averageRating(best) ?? 0) ? row : best,
      undefined,
    );
  const names = new Map(season.world.clubs.flatMap((one) => one.squad.map((player) => [player.id, player.name] as const)));

  return (
    <div className="review" data-testid="season-review">
      <ScreenHeader screen="review" onSection={() => game.openScreen('hub')} />
      <div className="review__hero">
        {club !== undefined && <Crest club={club} size={88} />}
        <span className="review__place">
          <span className="mut">
            {t('season.review.kicker', { season: season.seasonNo, division: dataName('division', division.id, division.name) })}
          </span>
          <span className="hx review__big">{t('season.review.place', { place: t('shell.ordinal', { value: verdict.place }) })}</span>
          {champion !== undefined && (
            <span className="mut">
              {t('season.review.champion', { club: byId.get(champion.clubId)?.name ?? '', count: champion.points })}
            </span>
          )}
        </span>
      </div>
      <div className="review__body">
        {employed && (
          <section className="panel office__trust review__verdict" aria-label={t('season.review.board')}>
            <span className="mut">{t('season.review.board')}</span>
            <span className="office__state" data-tone={tone}>
              <span className="office__icon" aria-hidden="true">
                {tone === 'win' ? '✔' : tone === 'loss' ? '✖' : '!'}
              </span>
              <span className="office__stateText">
                <span className="hx" data-testid="review-verdict">
                  {headline}
                </span>
                {verdict.fired && <span className="bad">{t('season.review.firedNote')}</span>}
              </span>
            </span>
            <span className="review__goals">
              <span className="prow">
                <span>
                  {objectiveText(verdict.targetPlace, division)}
                  <span className="mut"> · {t('shell.ordinal', { value: verdict.place })}</span>
                </span>
                <Mark met={verdict.place <= verdict.targetPlace} />
              </span>
              {verdict.europeMet !== undefined && (
                <span className="prow">
                  <span>{t('season.review.europe')}</span>
                  <Mark met={verdict.europeMet} />
                </span>
              )}
              {verdict.goals.map((row, index) => (
                <span key={index} className="prow">
                  <span>{goalText(season, row)}</span>
                  <Mark met={row.met} />
                </span>
              ))}
            </span>
            <span className="prow">
              <span className="mut">{t('career.trust')}</span>
              <b>
                {t('season.review.trust', { before: seasonBaseTrust(season.career), after: verdict.trust, max: TRUST_MAX })}
              </b>
            </span>
            <span className="office__segments" aria-hidden="true">
              {Array.from({ length: 10 }, (_, index) => (
                <i key={index} data-on={verdict.trust >= (index + 1) * (TRUST_MAX / 10) ? '' : undefined} />
              ))}
            </span>
          </section>
        )}
        <div className="review__awards">
          {leagueScorer !== undefined && (
            <Award
              title={t('season.review.leagueScorer')}
              playerId={leagueScorer.playerId}
              name={leagueScorer.playerName}
              club={byId.get(leagueScorer.clubId)}
              value={String(leagueScorer.value)}
              label={t('match.motm.goals', { count: leagueScorer.value })}
            />
          )}
          {ownScorer !== undefined && ownScorer.goals > 0 && (
            <Award
              title={t('season.review.ownScorer')}
              playerId={ownScorer.playerId}
              name={names.get(ownScorer.playerId) ?? ownScorer.playerId}
              club={club}
              value={String(ownScorer.goals)}
              label={t('match.motm.goals', { count: ownScorer.goals })}
            />
          )}
          {ownBest !== undefined && (
            <Award
              title={t('season.review.ownBest')}
              playerId={ownBest.playerId}
              name={names.get(ownBest.playerId) ?? ownBest.playerId}
              club={club}
              value={ratingText(averageRating(ownBest) ?? 0)}
              label={t('season.review.avgRating')}
            />
          )}
        </div>
      </div>
      <div className="pills">
        <Pill pad="A" primary onClick={start} disabled={locked} testId="review-start">
          {t('season.start')}
        </Pill>
        <Pill pad="Y" alt onClick={() => game.openScreen('summary')}>
          {t('nav.screen.summary')}
        </Pill>
      </div>
    </div>
  );
}
