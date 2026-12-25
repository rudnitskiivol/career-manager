/**
 * Предматч, как в FC: сверху турнир, тур и дата, две эмблемы «против» с
 * местом и очками; ниже две панели — свой клуб и соперник; под ними пилюли
 * «Играть матч», «Быстрая симуляция», «Управление командой». Данные собирает
 * ядро (`matchBriefing`), здесь только подписи.
 */
import type { Club, ClubId, PlayerId, SideBriefing } from '@core/index';
import { isMatchDay, managedDivision, matchBriefing } from '@core/index';
import { useEffect, useRef } from 'react';
import { Crest } from '../components/Crest.tsx';
import { Pill } from '../components/Shell.tsx';
import { dayMonth, moraleTone, outcomeLabel, weekdayShort } from '../format.ts';
import { shortName } from '../names.ts';
import { ratingColor } from '../rating.ts';
import { hintOnly, padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { dataName, useI18n } from '../i18n/index.ts';
import { weekday } from '@core/index';

function Row({ label, children, tone }: { readonly label: string; readonly children: React.ReactNode; readonly tone?: string | undefined }): React.JSX.Element {
  return (
    <span className="prow">
      <span className="mut">{label}</span>
      <b className={tone}>{children}</b>
    </span>
  );
}

function SidePanel({
  title,
  club,
  side,
  own,
  nameOf,
}: {
  readonly title: string;
  readonly club: Club | undefined;
  readonly side: SideBriefing;
  readonly own: boolean;
  readonly nameOf: (id: PlayerId) => string;
}): React.JSX.Element {
  const { t } = useI18n();
  const morale =
    club === undefined || club.squad.length === 0
      ? 0
      : Math.round(club.squad.reduce((sum, player) => sum + player.morale, 0) / club.squad.length);
  const absent = side.absences.map((one) =>
    one.reason === 'injury'
      ? t('prematch.absentInjury', { player: shortName(nameOf(one.playerId)), count: one.value })
      : t('prematch.absentBan', { player: shortName(nameOf(one.playerId)), count: one.value }),
  );
  const lines = [
    ['attack', side.strength.attack],
    ['midfield', side.strength.midfield],
    ['defence', side.strength.defence],
  ] as const;
  return (
    <section className="panel ppanel" aria-label={title}>
      <h2 className="ppanel__title">{title}</h2>
      <span className="prow">
        <span className="mut">{t('briefing.recent')}</span>
        <span className="form">
          {side.recent.length === 0
            ? '—'
            : side.recent.map((outcome, index) => (
                <span key={index} className="form__chip" data-tone={outcome} title={outcomeLabel(outcome)}>
                  {outcomeLabel(outcome)}
                </span>
              ))}
        </span>
      </span>
      <Row label={t('briefing.formation')}>{side.formation}</Row>
      {own ? (
        <>
          <Row label={t('briefing.chemistry')} tone="acc">
            <span data-testid="briefing-chemistry">{t('briefing.percent', { value: side.chemistry })}</span>
          </Row>
          <Row label={t('prematch.morale')} tone={moraleTone(morale) === 'loss' ? 'bad' : moraleTone(morale) === 'win' ? 'acc' : undefined}>
            {t(`prematch.moraleLevel.${moraleTone(morale)}`)}
          </Row>
        </>
      ) : (
        <>
          <Row label={t('briefing.scorer')}>
            {side.topScorer === undefined
              ? '—'
              : t('briefing.scorerValue', { player: shortName(nameOf(side.topScorer.playerId)), goals: side.topScorer.value })}
          </Row>
          <Row label={t('briefing.inForm')} tone="acc">
            {side.inForm.length === 0 ? '—' : side.inForm.slice(0, 2).map((one) => shortName(nameOf(one.playerId))).join(', ')}
          </Row>
        </>
      )}
      <Row label={t('briefing.absent')} tone={absent.length === 0 ? undefined : 'bad'}>
        {absent.length === 0 ? t('briefing.allFit') : absent.slice(0, 2).join(', ')}
      </Row>
      <span className="plines" aria-label={t('briefing.lines')}>
        {lines.map(([id, value]) => (
          <span key={id} className="plines__item">
            <span className="mut">{t(`prematch.line.${id}`)}</span>
            <b style={{ color: ratingColor(value) }}>{value}</b>
          </span>
        ))}
      </span>
    </section>
  );
}

export function PreMatchScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const clubs = season.world.clubs;
  const byId = new Map(clubs.map((club) => [club.id, club]));
  const names = new Map(clubs.flatMap((club) => club.squad.map((player) => [player.id, player.name] as const)));
  const nameOf = (id: PlayerId) => names.get(id) ?? id;
  const idle = !season.career.employed;
  const ready = isMatchDay(season) && !idle;
  const locked = !ready || game.busy !== undefined;
  const briefing = ready ? matchBriefing(season) : undefined;
  const openScreen = game.openScreen;
  // Был ли день матча при открытии: тогда уход с экрана значит «тур сыгран».
  const wasReady = useRef(ready);
  // Тур сыгран (быстро или вживую) — итоги матча, как в FC после финального свистка.
  useEffect(() => {
    if (!ready && game.live === undefined && game.busy === undefined) {
      openScreen(wasReady.current ? 'postmatch' : 'hub');
    }
  }, [ready, game.live, game.busy, openScreen]);

  useScreenActions([
    // A нажимает «Играть матч»: пилюля стоит под фокусом с открытия экрана.
    hintOnly('A', 'match:live', t('prematch.play')),
    { ...padAction('X', 'match:quick', t('nav.action.quick'), game.nextRound, !locked), alt: 'KeyF' },
    padAction('Y', 'match:team', t('nav.screen.teamManagement'), () => game.openScreen('teamManagement')),
  ]);

  if (briefing === undefined) {
    return (
      <div className="prematch">
        <p className="central__sub">{t('prematch.none')}</p>
      </div>
    );
  }
  const division = managedDivision(season);
  const { fixture } = briefing;
  const head = (id: ClubId, side: SideBriefing, end: boolean) => {
    const club = byId.get(id);
    return (
      <span className="prematch__club" data-end={end}>
        <span className="prematch__name">
          {/* Полное название: первое слово часто — «FF», «IK», «Real», по нему клуб не узнать. */}
          <b>{club?.name ?? id}</b>
          {/* До первого тура места в таблице нет: «9-е · 0 очков» читается как итог. */}
          {side.played > 0 && (
            <span className="mut">{t('briefing.place', { place: t('shell.ordinal', { value: side.place }), count: side.points })}</span>
          )}
        </span>
        {club !== undefined && <Crest club={club} size={64} />}
      </span>
    );
  };
  const panels = [
    <SidePanel key="own" title={t('briefing.own')} club={byId.get(clubId)} side={briefing.own} own nameOf={nameOf} />,
    <SidePanel
      key="opponent"
      title={t('briefing.opponent')}
      club={byId.get(briefing.opponent.clubId)}
      side={briefing.opponent}
      own={false}
      nameOf={nameOf}
    />,
  ];
  const home = briefing.home ? briefing.own : briefing.opponent;
  const away = briefing.home ? briefing.opponent : briefing.own;
  return (
    <div className="prematch" data-testid="briefing">
      <p className="prematch__kicker">
        {t('prematch.kicker', {
          competition: dataName('division', division.id, division.name),
          round: fixture.round,
          weekday: weekdayShort(weekday(fixture.date)),
          date: dayMonth(fixture.date),
        })}
      </p>
      <h1 className="sr-only">
        {t(briefing.home ? 'briefing.heading.home' : 'briefing.heading.away', {
          round: fixture.round,
          date: dayMonth(fixture.date),
          opponent: byId.get(briefing.opponent.clubId)?.name ?? '',
        })}
      </h1>
      <div className="prematch__head">
        {head(fixture.homeId, home, false)}
        <span className="prematch__vs">{t('prematch.vs')}</span>
        {head(fixture.awayId, away, true)}
      </div>
      {briefing.replaced.length > 0 && (
        <p className="central__stop" role="status">
          {t('briefing.replaced', { players: briefing.replaced.map(nameOf).join(', '), count: briefing.replaced.length })}
        </p>
      )}
      {briefing.autopickGain > 0 && (
        <p className="central__stop" role="status" data-testid="briefing-not-optimal">
          {t('briefing.notOptimal', {
            gain: briefing.autopickGain,
            players: briefing.wanted.map((id) => shortName(nameOf(id))).join(', '),
          })}
        </p>
      )}
      {/* Обещания места: игрок помнит, а «До события» встаёт, только когда обещание уже горит. */}
      {briefing.pledges.map((pledge) => {
        const burning = pledge.urgent && briefing.pledgesBenched.includes(pledge.playerId);
        return (
          <p
            key={pledge.playerId}
            className="central__stop"
            role="status"
            data-testid="briefing-pledge"
            data-burning={burning || undefined}
          >
            {burning
              ? t('briefing.pledgeBurning', { player: nameOf(pledge.playerId) })
              : pledge.sidelined
                ? t('briefing.pledgeWaits', { player: nameOf(pledge.playerId) })
                : t('briefing.pledge', {
                  player: nameOf(pledge.playerId),
                  starts: pledge.starts,
                  needed: pledge.needed,
                  count: pledge.roundsLeft,
                })}
          </p>
        );
      })}
      {/* Панели в порядке шапки: хозяева слева, как и их эмблема. */}
      <div className="prematch__panels">{briefing.home ? panels : [...panels].reverse()}</div>
      <div className="pills">
        <Pill pad="A" primary onClick={game.beginLive} disabled={locked}>
          {t('prematch.play')}
        </Pill>
        <Pill pad="X" alt onClick={game.nextRound} disabled={locked}>
          {t('nav.action.quick')}
        </Pill>
        <Pill pad="Y" alt onClick={() => game.openScreen('teamManagement')}>
          {t('nav.screen.teamManagement')}
        </Pill>
        {briefing.autopickGain > 0 && (
          <Pill alt onClick={game.autoLineup} disabled={locked} testId="briefing-autopick">
            {t('briefing.autopick')}
          </Pill>
        )}
      </div>
    </div>
  );
}
