/**
 * Академия как в FC: «Молодёжный состав» — список с панелью выбранного юниора
 * (потенциал, атрибуты, «В основу» и «Отчислить»); «Молодёжные скауты» —
 * карточки скаутов со звёздами, под ними миссия выбранного скаута (или найм в
 * пустой слот) и отчёты с находками.
 */
import { useMemo, useState } from 'react';
import type { Club, MissionMonths, Prospect, ScoutGroup } from '@core/index';
import {
  ACADEMY_CAPACITY,
  academyPlayers,
  ATTRIBUTE_KEYS,
  clubHomeNations,
  MAX_SCOUTS,
  MISSION_MONTHS,
  nationIds,
  onMission,
  PROMOTE_AGE,
  REPORT_LIFETIME_DAYS,
  SCOUT_GROUPS,
  scoutFee,
  scoutReports,
} from '@core/index';
import { Flag, Portrait } from '../components/Identity.tsx';
import { PlayerLink } from '../components/PlayerLink.tsx';
import { Pill, ScreenHeader, ValueRow } from '../components/Shell.tsx';
import { nationFlags } from '../flag.ts';
import { attributeLabel, dayMonth, money, positionLabel } from '../format.ts';
import { t, useI18n } from '../i18n/index.ts';
import { nameParts } from '../names.ts';
import { ratingColor } from '../rating.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { potentialRange } from './AcademySection.tsx';

const LEVELS = [1, 2, 3, 4, 5] as const;

function stars(level: number): string {
  return '★'.repeat(level) + '☆'.repeat(5 - level);
}

function groupLabel(group: ScoutGroup): string {
  return t(`academy.group.${group}`);
}

function cycle<T>(list: readonly T[], value: T, step: number): T {
  const index = list.indexOf(value);
  return list[(index + step + list.length) % list.length] as T;
}

function YouthNote({ game }: { readonly game: GameApi }): React.JSX.Element {
  return (
    <p className="dim market__note" data-testid="youth-note" role="status">
      {game.youthNote === '' ? t('academy.hint') : game.youthNote}
    </p>
  );
}

function useNations(game: GameApi) {
  const { locale } = useI18n();
  const { dataset, season } = game;
  // Язык — в зависимостях: названия наций встроенного мира переводятся.
  const flags = useMemo(() => nationFlags(dataset, season.world), [dataset, season.world, locale]);
  const ids = useMemo(() => nationIds(dataset), [dataset]);
  return { flags, ids };
}

export function YouthSquadScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const club = season.world.clubs.find((item) => item.id === clubId) as Club;
  const { flags } = useNations(game);
  const players = academyPlayers(season.academy);
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const current = players.find((one) => one.player.id === selected) ?? players[0];
  const canPromote = current !== undefined && current.player.age >= PROMOTE_AGE;
  const promote = () => canPromote && game.youth({ kind: 'promote', playerId: current.player.id });
  const release = () => current !== undefined && game.youth({ kind: 'release', playerId: current.player.id });

  useScreenActions([
    padAction('Y', 'youth:promote', t('academy.promote'), promote, canPromote, false),
    padAction('X', 'youth:release', t('academy.release'), release, current !== undefined, false),
  ]);

  return (
    <div className="market">
      <ScreenHeader
        screen="youthSquad"
        onSection={() => game.openScreen('academy')}
        right={
          <span className="mut">
            {t('youth.count', { count: players.length, capacity: ACADEMY_CAPACITY })}
          </span>
        }
      />
      <div className="market__body">
        <section className="panel market__list">
          {players.length === 0 ? (
            <p className="empty">{t('academy.playersEmpty', { age: PROMOTE_AGE })}</p>
          ) : (
            <table className="hub-table">
              <caption className="sr-only">{t('academy.players')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('table.col.position')}</th>
                  <th scope="col">{t('table.col.player')}</th>
                  <th scope="col">{t('table.col.age')}</th>
                  <th scope="col">{t('table.col.ovr')}</th>
                  <th scope="col">{t('academy.potential')}</th>
                  <th scope="col">{t('youth.nation')}</th>
                </tr>
              </thead>
              <tbody>
                {players.map((one) => (
                  <tr
                    key={one.player.id}
                    className={one.player.id === current?.player.id ? 'hub-row is-sel' : 'hub-row'}
                    onClick={() => setSelected(one.player.id)}
                  >
                    <td className="mut">{positionLabel(one.player.position)}</td>
                    <td>
                      <PlayerLink
                        name={one.player.name}
                        short
                        face={{ id: one.player.id, club }}
                        onOpen={() => setSelected(one.player.id)}
                      />
                    </td>
                    <td>{one.player.age}</td>
                    <td>
                      <b style={{ color: ratingColor(one.player.overall) }}>{one.player.overall}</b>
                    </td>
                    <td>
                      <b style={{ color: ratingColor(one.potentialLow) }}>{potentialRange(one)}</b>
                    </td>
                    <td className="mut">{flags.get(one.player.nationality)?.name ?? one.player.nationality}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <YouthNote game={game} />
        </section>
        {current !== undefined && <YouthSide game={game} club={club} prospect={current} />}
      </div>
      {current !== undefined && (
        <div className="pills">
          <Pill pad="Y" onClick={promote} disabled={!canPromote}>
            {t('academy.promote')}
          </Pill>
          <Pill pad="X" alt onClick={release}>
            {t('academy.release')}
          </Pill>
        </div>
      )}
    </div>
  );
}

function YouthSide({
  game,
  club,
  prospect,
}: {
  readonly game: GameApi;
  readonly club: Club;
  readonly prospect: Prospect;
}): React.JSX.Element {
  const { t } = useI18n();
  const { player } = prospect;
  const { first, last } = nameParts(player.name);
  const { flags } = useNations(game);
  const keys = ATTRIBUTE_KEYS.filter((key) => key !== 'goalkeeping' || player.position === 'GK');
  return (
    <aside className="panel hub-side market__side" aria-label={t('squadHub.selected')}>
      <div className="hub-side__head">
        <Portrait player={player} club={club} size={84} />
        <span className="hub-side__name">
          <span className="hx hub-side__ovr">
            <b style={{ color: ratingColor(player.overall) }}>{player.overall}</b> <span className="dim">|</span>{' '}
            {positionLabel(player.position)}
          </span>
          <span className="mut">{first}</span>
          <span className="hx hub-side__last">
            <Flag nationality={player.nationality} size={18} />
            {last}
          </span>
          <span className="mut">
            {t('player.age', { count: player.age })} · {flags.get(player.nationality)?.name ?? player.nationality}
          </span>
        </span>
      </div>
      <span className="prow youth__pot">
        <span className="mut">{t('academy.potential')}</span>
        <b className="hx" style={{ color: ratingColor(prospect.potentialLow) }}>
          {potentialRange(prospect)}
        </b>
      </span>
      <h3 className="hub-side__title">{t('player.attributes')}</h3>
      <div className="youth__attrs">
        {keys.map((key) => (
          <span key={key} className="youth__attr">
            <span className="mut">{attributeLabel(key)}</span>
            <span className="bar" aria-hidden="true">
              <i style={{ width: `${player.attributes[key]}%`, background: ratingColor(player.attributes[key]) }} />
            </span>
            <b>{player.attributes[key]}</b>
          </span>
        ))}
      </div>
      <span className="dim">
        {player.age >= PROMOTE_AGE ? t('youth.canPromote') : t('youth.promoteAt', { age: PROMOTE_AGE })}
      </span>
    </aside>
  );
}

export function YouthScoutsScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId, dataset } = game;
  const club = season.world.clubs.find((item) => item.id === clubId) as Club;
  const academy = season.academy;
  const { flags, ids } = useNations(game);
  const home = clubHomeNations(dataset).get(club.shortName.toLowerCase()) ?? ids[0] ?? '';
  const scouts = academy.scouts;
  const reports = scoutReports(academy);
  const players = academyPlayers(academy);
  const scoutName = new Map(scouts.map((scout) => [scout.id, scout.name]));

  const [selected, setSelected] = useState(0);
  const [experience, setExperience] = useState(3);
  const [judgement, setJudgement] = useState(3);
  const [nation, setNation] = useState(home);
  const [group, setGroup] = useState<ScoutGroup>('any');
  const [months, setMonths] = useState<MissionMonths>(3);
  const index = Math.min(selected, MAX_SCOUTS - 1);
  const current = scouts[index];
  const busy = current !== undefined && onMission(current, season.date);
  const fee = scoutFee(experience, judgement);
  const canHire = current === undefined && scouts.length < MAX_SCOUTS && club.budget.transfer >= fee;

  const hire = () => canHire && game.youth({ kind: 'hire', nationality: home, experience, judgement });
  const send = () =>
    current !== undefined && !busy && game.youth({ kind: 'send', scoutId: current.id, nation, group, months });
  const fire = () => current !== undefined && game.youth({ kind: 'fire', scoutId: current.id });

  useScreenActions([
    current === undefined
      ? padAction('Y', 'youth:hire', t('academy.hireButton'), hire, canHire, false)
      : padAction('Y', 'youth:send', t('academy.send'), send, !busy, false),
    padAction('X', 'youth:fire', t('academy.fire'), fire, current !== undefined),
  ]);

  const nationName = (id: string) => flags.get(id)?.name ?? id;

  return (
    <div className="market">
      <ScreenHeader
        screen="youthScouts"
        onSection={() => game.openScreen('academy')}
        right={<span className="mut">{t('market.hub.budget')} {money(club.budget.transfer)}</span>}
      />
      <section className="scouts scouts--youth" aria-label={t('academy.scoutsCaption')}>
        {Array.from({ length: MAX_SCOUTS }, (_, slot) => {
          const scout = scouts[slot];
          if (scout === undefined) {
            return (
              <button
                key={`empty-${slot}`}
                type="button"
                className="panel scout scout--hire"
                aria-pressed={slot === index}
                onClick={() => setSelected(slot)}
              >
                <span className="scout__head">
                  <span className="face scout__face" aria-hidden="true">
                    +
                  </span>
                  <b>{t('youth.emptySlot')}</b>
                </span>
                <span className="dim">{t('youth.emptyNote')}</span>
              </button>
            );
          }
          const away = onMission(scout, season.date) && scout.mission !== undefined;
          const { first, last } = nameParts(scout.name);
          return (
            <button
              key={scout.id}
              type="button"
              className="panel scout"
              aria-pressed={slot === index}
              onClick={() => setSelected(slot)}
            >
              <span className="scout__head">
                <span className="face scout__face" aria-hidden="true">
                  {(first[0] ?? '') + (last[0] ?? '')}
                </span>
                <span className="scout__name">
                  <b>{scout.name}</b>
                </span>
                <Flag nationality={scout.nationality} size={16} />
              </span>
              <span className="prow">
                <span className="mut">{t('academy.experience')}</span>
                <span className="stars">{stars(scout.experience)}</span>
              </span>
              <span className="prow">
                <span className="mut">{t('academy.judgement')}</span>
                <span className="stars">{stars(scout.judgement)}</span>
              </span>
              <span className={away ? 'scout__note' : 'scout__note warn'}>
                {away && scout.mission !== undefined
                  ? t('academy.missionValue', {
                      nation: nationName(scout.mission.nation),
                      group: groupLabel(scout.mission.group),
                      date: dayMonth(scout.mission.endDay),
                    })
                  : t('academy.free')}
              </span>
            </button>
          );
        })}
      </section>

      <div className="youth__bottom">
        {current === undefined ? (
          <section className="panel youth__mission" aria-label={t('academy.hire')}>
            <span className="h">{t('academy.hire')}</span>
            <div className="vrows">
              <ValueRow
                label={t('academy.experience')}
                note={t('youth.experienceNote')}
                value={stars(experience)}
                onPrev={() => setExperience(cycle(LEVELS, experience as (typeof LEVELS)[number], -1))}
                onNext={() => setExperience(cycle(LEVELS, experience as (typeof LEVELS)[number], 1))}
              />
              <ValueRow
                label={t('academy.judgement')}
                note={t('youth.judgementNote')}
                value={stars(judgement)}
                onPrev={() => setJudgement(cycle(LEVELS, judgement as (typeof LEVELS)[number], -1))}
                onNext={() => setJudgement(cycle(LEVELS, judgement as (typeof LEVELS)[number], 1))}
              />
            </div>
            <span className="prow">
              <span className="mut">{t('academy.fee')}</span>
              <b>{money(fee)}</b>
            </span>
            <Pill pad="Y" onClick={hire} disabled={!canHire}>
              {t('academy.hireButton')}
            </Pill>
          </section>
        ) : (
          <section className="panel youth__mission" aria-label={t('academy.mission')}>
            <span className="h">{t('youth.missionOf', { name: current.name })}</span>
            <div className="vrows">
              <ValueRow
                label={t('academy.where')}
                value={nationName(nation)}
                disabled={busy}
                onPrev={() => setNation(cycle(ids, nation, -1))}
                onNext={() => setNation(cycle(ids, nation, 1))}
              />
              <ValueRow
                label={t('academy.line')}
                value={groupLabel(group)}
                disabled={busy}
                onPrev={() => setGroup(cycle(SCOUT_GROUPS, group, -1))}
                onNext={() => setGroup(cycle(SCOUT_GROUPS, group, 1))}
              />
              <ValueRow
                label={t('academy.duration')}
                value={t('academy.months', { count: months })}
                disabled={busy}
                onPrev={() => setMonths(cycle(MISSION_MONTHS, months, -1))}
                onNext={() => setMonths(cycle(MISSION_MONTHS, months, 1))}
              />
            </div>
            <span className="dim">{t('youth.missionNote')}</span>
            <div className="pills">
              <Pill pad="Y" onClick={send} disabled={busy}>
                {t('academy.send')}
              </Pill>
              <Pill pad="X" alt onClick={fire}>
                {t('academy.fire')}
              </Pill>
            </div>
          </section>
        )}

        <section className="panel youth__reports" aria-label={t('academy.reports')}>
          <span className="youth__reportsHead">
            <span className="h">{t('academy.reports')}</span>
            <span className="mut">{t('youth.places', { count: players.length, capacity: ACADEMY_CAPACITY })}</span>
          </span>
          {reports.length === 0 ? (
            <p className="empty">{t('academy.reportsEmpty')}</p>
          ) : (
            <table className="hub-table">
              <caption className="sr-only">{t('academy.reportsCaption')}</caption>
              <thead className="sr-only">
                <tr>
                  <th scope="col">{t('table.col.player')}</th>
                  <th scope="col">{t('academy.potential')}</th>
                  <th scope="col">{t('menu.slots.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((one) => (
                  <tr key={one.player.id} className="hub-row">
                    <td>
                      <span className="youth__find">
                        <Portrait player={one.player} club={undefined} size={36} />
                        <span className="youth__findText">
                          <b>{one.player.name}</b>
                          <span className="mut">
                            {t('youth.findFacts', {
                              position: positionLabel(one.player.position),
                              age: one.player.age,
                              ovr: one.player.overall,
                              scout: scoutName.get(one.scoutId) ?? '—',
                              date: dayMonth(one.reportDay + REPORT_LIFETIME_DAYS),
                            })}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td>
                      <b className="hx" style={{ color: ratingColor(one.potentialLow) }}>
                        {potentialRange(one)}
                      </b>
                    </td>
                    <td>
                      <span className="chip-actions">
                        <button
                          type="button"
                          className="chip"
                          disabled={players.length >= ACADEMY_CAPACITY}
                          onClick={() => game.youth({ kind: 'sign', playerId: one.player.id })}
                        >
                          {t('academy.sign')}
                        </button>
                        <button
                          type="button"
                          className="chip"
                          data-tone="mut"
                          onClick={() => game.youth({ kind: 'release', playerId: one.player.id })}
                        >
                          {t('academy.decline')}
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <span className="dim">{t('academy.reportNote')}</span>
        </section>
      </div>
      <YouthNote game={game} />
    </div>
  );
}
