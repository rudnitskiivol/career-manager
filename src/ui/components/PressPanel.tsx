/**
 * Пресс-конференция: слева матч, о котором говорят, в центре вопрос и три
 * ответа, справа сказанное с откликом раздевалки и совета. Отклик показывается
 * после ответа, а не до: выбирают слова, а не прибавку. Правила — в ядре
 * (`season/press.ts`), слова — в `ui/press.ts`.
 */
import { useEffect, useRef } from 'react';
import type { Club, PressConference } from '@core/index';
import { conferenceOutcome, currentQuestion, PRESS_ANSWERS, pressEffect } from '@core/index';
import { dayMonth, score } from '../format.ts';
import { t } from '../i18n/index.ts';
import { pressAnswerText, pressQuestionText, pressReactions } from '../press.ts';
import type { PressScene } from '../press.ts';
import { hintOnly } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { Crest } from './Crest.tsx';
import { Pill, ScreenHeader } from './Shell.tsx';

/** Модальный слой: кнопки почты под панелью молчат. */
function PressKeys(): null {
  useScreenActions([hintOnly('A', 'press:answer', t('nav.prompt.select'))], true);
  return null;
}

function Reactions({ items }: { readonly items: ReturnType<typeof pressReactions> }): React.JSX.Element {
  return (
    <span className="press__chips">
      {items.length === 0 ? (
        <span className="dim">{t('press.effect.none')}</span>
      ) : (
        items.map((one) => (
          <span key={one.text} className={one.up ? 'press__chip acc' : 'press__chip bad'}>
            <span aria-hidden="true">{one.up ? '▲' : '▼'}</span> {one.text}
          </span>
        ))
      )}
    </span>
  );
}

export function PressPanel({
  game,
  conference,
}: {
  readonly game: GameApi;
  readonly conference: PressConference;
}): React.JSX.Element {
  const { season, clubId } = game;
  const clubs = new Map<string, Club>(season.world.clubs.map((club) => [club.id, club]));
  const fixture = season.fixtures.find((one) => one.id === conference.fixtureId);
  const outcome = conferenceOutcome(season, conference);
  const first = useRef<HTMLButtonElement>(null);
  const step = conference.answers.length;
  // Новый вопрос — фокус снова на первом ответе: геймпаду не нужно искать кнопку.
  useEffect(() => first.current?.focus({ preventScroll: true }), [step]);

  const close = (
    <Pill pad="B" alt onClick={game.closePress}>
      {t('common.close')}
    </Pill>
  );
  if (fixture === undefined || outcome === undefined) {
    return (
      <div className="talks" data-testid="press-panel" role="dialog" aria-modal="true" aria-label={t('press.title')}>
        <PressKeys />
        <ScreenHeader section={t('nav.section.inbox')} title={t('press.title')} plain />
        <p className="talks__reply">{t('press.gone')}</p>
        <div className="pills talks__pills">{close}</div>
      </div>
    );
  }
  const ordinal = season.mail.letters
    .filter((letter) => letter.kind === 'press-conference')
    .findIndex((letter) => letter.offerId === conference.id);
  const scene: PressScene = { fixture, outcome, clubs, clubId, ordinal: Math.max(ordinal, 0) };
  const question = currentQuestion(conference);
  const said = conference.answers.flatMap((answer, index) => {
    const asked = conference.questions[index];
    return asked === undefined
      ? []
      : [{ asked, answer, reactions: pressReactions(asked, pressEffect(asked, outcome, answer)) }];
  });
  const latest = said.at(-1);
  const side = (id: string) => {
    const club = clubs.get(id);
    return (
      <span className="press__side">
        {club !== undefined && <Crest club={club} size={44} />}
        <b>{club?.name ?? id}</b>
      </span>
    );
  };
  return (
    <div className="talks" data-testid="press-panel" role="dialog" aria-modal="true" aria-label={t('press.title')}>
      <PressKeys />
      <ScreenHeader
        section={t('nav.section.inbox')}
        title={t('press.title')}
        plain
        right={
          <span className="mut">
            {question === undefined
              ? t('press.done')
              : t('press.step', { step: step + 1, total: conference.questions.length })}
          </span>
        }
      />
      <div className="talks__body press">
        <section className="panel talks__player press__match" aria-label={t('press.topic.match')}>
          <span className="mut">{dayMonth(fixture.date)}</span>
          <div className="press__score">
            {side(fixture.homeId)}
            <span className="hx">{score(fixture.result)}</span>
            {side(fixture.awayId)}
          </div>
          <p className="dim talks__note">{t('press.hint')}</p>
        </section>
        <section className="talks__center" aria-live="polite" aria-label={t('press.title')}>
          {latest !== undefined && (
            <p className="talks__reply press__reaction" data-testid="press-reaction" role="status">
              <span className="mut">{t('press.reaction')}</span>
              <Reactions items={latest.reactions} />
            </p>
          )}
          {question === undefined ? (
            <p className="press__question" data-testid="press-done">
              {t('press.done')}
            </p>
          ) : (
            <>
              <span className="lbl">{t(`press.topic.${question.topic}`)}</span>
              <p className="press__question" data-testid="press-question" data-topic={question.topic}>
                {pressQuestionText(question, scene)}
              </p>
              <div className="press__answers">
                {PRESS_ANSWERS.map((answer, index) => (
                  <button
                    key={answer}
                    ref={index === 0 ? first : undefined}
                    type="button"
                    className="press__answer"
                    data-answer={answer}
                    onClick={() => game.answerPress(answer)}
                  >
                    <span className="mut">{t(`press.tone.${answer}`)}</span>
                    <b>{pressAnswerText(question, scene, answer)}</b>
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="pills talks__pills">
            {question !== undefined && (
              <Pill alt onClick={game.leavePress}>
                {t('press.leave')}
              </Pill>
            )}
            {close}
          </div>
        </section>
        <aside className="panel talks__side" aria-label={t('press.said')}>
          <h3 className="hub-side__title">{t('press.said')}</h3>
          {said.length === 0 ? (
            <span className="dim">—</span>
          ) : (
            <ul className="press__said">
              {said.map(({ asked, answer, reactions }, index) => (
                <li key={index}>
                  <span className="mut">{t(`press.topic.${asked.topic}`)}</span>
                  <span>{pressAnswerText(asked, scene, answer)}</span>
                  <Reactions items={reactions} />
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
