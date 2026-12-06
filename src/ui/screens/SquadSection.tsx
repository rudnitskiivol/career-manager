/** Раздел «Состав»: карусель «Управление командой · Игроки · Развитие · Контракты». */
import type { Club } from '@core/index';
import { expiringPlayers, formationById, lineupIntegrationPct, planOf, resolveLineup, XP_PER_POINT } from '@core/index';
import type { CarouselCard } from '../components/Carousel.tsx';
import { Carousel } from '../components/Carousel.tsx';
import { Portrait } from '../components/Identity.tsx';
import { MiniPitch } from '../components/MiniPitch.tsx';
import { attributeLabel, positionLabel } from '../format.ts';
import { shortName } from '../names.ts';
import { ratingColor } from '../rating.ts';
import type { GameApi } from '../state/game.ts';
import { useI18n } from '../i18n/index.ts';

function average(values: readonly number[]): number {
  return values.length === 0 ? 0 : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

export function SquadSection({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const club = game.season.world.clubs.find((item) => item.id === game.clubId) as Club;
  const formation = formationById(club.tactics.formation);
  const starters = resolveLineup(club);
  const top = [...club.squad].sort((a, b) => b.overall - a.overall).slice(0, 3);
  const plans = club.squad
    .map((player) => ({
      player,
      plan: planOf(game.season.development, player.id),
    }))
    .filter((row) => row.plan !== undefined)
    .slice(0, 4);
  const expiring = expiringPlayers(game.season);
  const morale = average(starters.map((player) => player.morale));

  const cards: CarouselCard[] = [
    {
      id: 'team',
      title: t('nav.screen.teamManagement'),
      status: t('shell.squad.lineup', { formation: formation.id }),
      enter: t('shell.enter', {
        screen: t('nav.screen.teamManagement').toLowerCase(),
      }),
      onEnter: () => game.openScreen('teamManagement'),
      body: (
        <>
          <MiniPitch slots={formation.slots} />
          <span className="rings">
            <span className="rings__item">
              <span className="ring" style={{ color: 'var(--color-win)' }}>
                <span>
                  {t('shell.percent', {
                    value: average(starters.map((player) => player.fitness)),
                  })}
                </span>
              </span>
              <span className="mut">{t('shell.squad.fitness')}</span>
            </span>
            <span className="rings__item">
              <span className="ring" style={{ color: 'var(--color-win)' }}>
                <span>
                  {t('shell.percent', {
                    value: lineupIntegrationPct(starters),
                  })}
                </span>
              </span>
              <span className="mut">{t('shell.squad.chemistry')}</span>
            </span>
            <span className="rings__item">
              <span className="ring" style={{ color: ratingColor(morale) }}>
                <span>{morale}</span>
              </span>
              <span className="mut">{t('shell.squad.morale')}</span>
            </span>
          </span>
        </>
      ),
    },
    {
      id: 'players',
      title: t('nav.screen.squadHub'),
      status: t('shell.squad.count', { count: club.squad.length }),
      enter: t('shell.enter', {
        screen: t('nav.screen.squadHub').toLowerCase(),
      }),
      onEnter: () => game.openScreen('squadHub'),
      body: top.map((player) => (
        <span key={player.id} className="cline">
          <Portrait player={player} club={club} size={42} />
          <span className="cline__main">
            <span>{shortName(player.name)}</span>
            <span className="cline__sub">
              {t('shell.posAge', {
                position: positionLabel(player.position),
                age: player.age,
              })}
            </span>
          </span>
          <span className="ring" style={{ color: ratingColor(player.overall) }}>
            <span>{player.overall}</span>
          </span>
        </span>
      )),
    },
    {
      id: 'development',
      title: t('nav.screen.development'),
      status: plans.length === 0 ? t('shell.squad.noPlans') : t('shell.squad.plans', { count: plans.length }),
      tone: plans.length === 0 ? 'mut' : 'acc',
      enter: t('shell.enter', {
        screen: t('nav.screen.development').toLowerCase(),
      }),
      onEnter: () => game.openScreen('development'),
      body:
        plans.length === 0 ? (
          <span className="cfoot">{t('shell.squad.plansNote')}</span>
        ) : (
          plans.map(({ player, plan }) => (
            <span key={player.id} className="cbar">
              <span className="cbar__head">
                <b>{shortName(player.name)}</b>
                <span className="mut">
                  {plan?.position === undefined
                    ? attributeLabel(plan?.focus ?? 'pace')
                    : t('shell.squad.retrain', {
                        position: positionLabel(plan.position),
                      })}
                </span>
              </span>
              <span className="bar">
                <i
                  style={{
                    width: `${Math.trunc(((plan?.xp ?? 0) * 100) / XP_PER_POINT)}%`,
                  }}
                />
              </span>
            </span>
          ))
        ),
    },
    {
      id: 'contracts',
      title: t('shell.squad.contracts'),
      status:
        expiring.length === 0 ? t('shell.squad.noExpiring') : t('shell.squad.expiring', { count: expiring.length }),
      tone: expiring.length === 0 ? 'acc' : 'warn',
      enter: t('shell.enter', {
        screen: t('shell.squad.contracts').toLowerCase(),
      }),
      onEnter: () => game.openScreen('squadHub', 'contracts'),
      body:
        expiring.length === 0 ? (
          <span className="cfoot">{t('shell.squad.contractsNote')}</span>
        ) : (
          expiring.slice(0, 4).map((player) => (
            <span key={player.id} className="cline">
              <span className="cline__main">
                <span>{shortName(player.name)}</span>
                <span className="cline__sub">{positionLabel(player.position)}</span>
              </span>
              <b className="ovr" style={{ color: ratingColor(player.overall) }}>
                {player.overall}
              </b>
            </span>
          ))
        ),
    },
  ];
  return <Carousel label={t('nav.section.squad')} cards={cards} />;
}
