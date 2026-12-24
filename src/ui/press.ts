/** Слова пресс-конференции: вопрос, варианты ответа и отклик. Поводы и последствия даёт ядро. */
import type { Club, Fixture, PressAnswer, PressEffect, PressQuestion, RoundOutcome } from '@core/index';
import { PRESS_MARGIN } from '@core/index';
import { score, signed } from './format.ts';
import { t } from './i18n/index.ts';
import { shortName } from './names.ts';

/** Ключ текста: о матче спрашивают по-разному после победы, ничьей и разгрома. */
type TextKey = 'bigWin' | 'win' | 'draw' | 'loss' | 'bigLoss' | Exclude<PressQuestion['topic'], 'match'>;

export interface PressScene {
  readonly fixture: Fixture;
  readonly outcome: RoundOutcome;
  readonly clubs: ReadonlyMap<string, Club>;
  readonly clubId: string;
  /** Какая это конференция по счёту: по ней чередуются формулировки. */
  readonly ordinal: number;
}

function textKey(question: PressQuestion, scene: PressScene): TextKey {
  if (question.topic !== 'match') {
    return question.topic;
  }
  const { homeGoals, awayGoals } = scene.fixture.result ?? { homeGoals: 0, awayGoals: 0 };
  // Крупный счёт — тот же, что собирает прессу.
  const big = Math.abs(homeGoals - awayGoals) >= PRESS_MARGIN;
  return scene.outcome === 'win' ? (big ? 'bigWin' : 'win') : scene.outcome === 'loss' ? (big ? 'bigLoss' : 'loss') : 'draw';
}

function words(question: PressQuestion, scene: PressScene) {
  const rivalId =
    question.clubId ?? (scene.fixture.homeId === scene.clubId ? scene.fixture.awayId : scene.fixture.homeId);
  return {
    score: score(scene.fixture.result),
    club: scene.clubs.get(rivalId)?.name ?? '',
    player: question.playerName ?? '',
    n: question.value ?? 0,
  };
}

const VARIANTS = [1, 2, 3] as const;

/** Три формулировки на повод идут по кругу: тот же повод на соседних конференциях звучит иначе. */
export function pressQuestionText(question: PressQuestion, scene: PressScene): string {
  const variant = VARIANTS[scene.ordinal % VARIANTS.length] ?? 1;
  return t(`press.q.${textKey(question, scene)}.${variant}`, words(question, scene));
}

export function pressAnswerText(question: PressQuestion, scene: PressScene, answer: PressAnswer): string {
  return answer === 'silent' ? t('press.a.silent') : t(`press.a.${textKey(question, scene)}.${answer}`, words(question, scene));
}

export interface PressReaction {
  readonly text: string;
  readonly up: boolean;
}

/** Отклик на ответ: кого он задел и в какую сторону; пусто — никого. */
export function pressReactions(question: PressQuestion, effect: PressEffect): PressReaction[] {
  const player = shortName(question.playerName ?? '');
  return [
    { value: effect.morale, text: t('press.effect.team', { delta: signed(effect.morale) }) },
    { value: effect.player, text: t('press.effect.player', { player, delta: signed(effect.player) }) },
    { value: effect.trust, text: t('press.effect.board', { delta: signed(effect.trust) }) },
  ]
    .filter((one) => one.value !== 0)
    .map(({ value, text }) => ({ text, up: value > 0 }));
}
