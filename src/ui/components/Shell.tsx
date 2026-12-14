/**
 * Каркас экранов: шапка раздела (клуб слева, разделы L1/R1, игровая дата
 * справа), шапка экрана второго уровня «Раздел · Экран | подвкладки», полоса
 * подсказок кнопок, кнопки действий и строки «название — ◄ значение ►».
 * Игровых правил здесь нет.
 */
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { daysLeftInWindow, weekday, windowAt } from '@core/index';
import { fullDate, trustTone, weekdayShort } from '../format.ts';
import type { PadButton, UiAction } from '../state/actions.ts';
import { keyLabel, padAction, screenTitle, sectionTitle } from '../state/actions.ts';
import type { GameApi, ScreenId, SectionId } from '../state/game.ts';
import { SECTION_OF, SECTIONS } from '../state/game.ts';
import type { InputMode } from '../state/input.ts';
import { useScreenActions } from '../state/layers.ts';
import type { ClubLike } from './Crest.tsx';
import { Crest } from './Crest.tsx';
import { useI18n } from '../i18n/index.ts';

/**
 * После выбора раздела мышью фокус переходит на главную карточку раздела:
 * иначе он остаётся на вкладке, и Enter снова открывает раздел, а не карточку.
 */
function enterSection(): void {
  requestAnimationFrame(() => {
    const target = document.querySelector<HTMLElement>('main [data-primary]');
    target?.focus({ preventScroll: true });
  });
}

/** Значок кнопки: кружок для A/B/X/Y и ≡, плашка для L1/R1 и стиков. */
export function Glyph({ pad, mode }: { readonly pad: PadButton; readonly mode: InputMode }): React.JSX.Element {
  const label = PAD_GLYPHS[pad];
  return (
    <span className={`glyph glyph--${label.length <= 1 ? 'round' : 'wide'}`} data-mode={mode}>
      {label}
    </span>
  );
}

const PAD_GLYPHS: Readonly<Record<PadButton, string>> = {
  A: 'A',
  B: 'B',
  X: 'X',
  Y: 'Y',
  L1: 'L1',
  R1: 'R1',
  L1R1: 'L1 R1',
  RS: 'RS',
  RS_LEFT: 'RS',
  RS_RIGHT: 'RS',
  LR: '◄ ►',
  UD: '▲ ▼',
  MENU: '≡',
  VIEW: '⧉',
};

/** Подпись кнопки геймпада для справки; у действия без кнопки — прочерк. */
export function padGlyph(pad: PadButton | undefined): string {
  return pad === undefined ? '—' : PAD_GLYPHS[pad];
}

/** Порядок подсказок слева направо, как в полосе FC. */
const HINT_ORDER: readonly PadButton[] = ['A', 'LR', 'UD', 'B', 'X', 'Y', 'L1R1', 'RS', 'MENU', 'VIEW'];

/**
 * Полоса подсказок внизу: что делает каждая кнопка прямо сейчас. Значки — по
 * режиму ввода: геймпад видит кнопки, клавиатура и мышь — клавиши. Каждая
 * подсказка нажимается мышью.
 */
export function HintBar({
  mode,
  actions,
  aside,
}: {
  readonly mode: InputMode;
  readonly actions: readonly UiAction[];
  readonly aside?: ReactNode;
}): React.JSX.Element {
  const shown = useMemo(() => {
    const seen = new Set<PadButton>();
    const list: UiAction[] = [];
    // Первое доступное действие кнопки — верхний слой, как и при нажатии.
    for (const action of actions) {
      if (action.hint !== true || !action.enabled || action.pad === undefined || seen.has(action.pad)) {
        continue;
      }
      seen.add(action.pad);
      list.push(action);
    }
    return list.sort((a, b) => HINT_ORDER.indexOf(a.pad as PadButton) - HINT_ORDER.indexOf(b.pad as PadButton));
  }, [actions]);
  return (
    // Полоса — зеркало кнопок для глаз и пальца; для диктора те же действия есть на экране и клавишах.
    <footer className="hints" data-testid="prompts" aria-hidden="true">
      {shown.map((action) => (
        <button key={action.id} type="button" tabIndex={-1} className="hints__item" onClick={action.run}>
          {mode === 'pad' ? (
            <Glyph pad={action.pad as PadButton} mode={mode} />
          ) : (
            <kbd className="hints__key" aria-hidden="true">
              {keyLabel(action) || PAD_GLYPHS[action.pad as PadButton]}
            </kbd>
          )}
          {action.title}
        </button>
      ))}
      {aside !== undefined && <span className="hints__aside">{aside}</span>}
    </footer>
  );
}

/** Доверие совета словом и цветной точкой: «Доверие совета: высокое». */
function TrustLine({ trust }: { readonly trust: number }): React.JSX.Element {
  const { t } = useI18n();
  const tone = trustTone(trust);
  return (
    <span className="top__trust">
      <i className="top__dot" data-tone={tone} aria-hidden="true" />
      {t('shell.trustLine', { state: t(`shell.trust.${tone}`) })}
    </span>
  );
}

/**
 * Вкладки разделов. В широкой раскладке они в шапке, в узкой — та же
 * навигация внизу экрана: одна разметка, раскладку выбирает CSS.
 */
export function SectionTabs({
  current,
  unread,
  onOpen,
}: {
  readonly current: SectionId;
  readonly unread: number;
  readonly onOpen: (section: SectionId) => void;
}): React.JSX.Element {
  const { t } = useI18n();
  return (
    <nav className="sections" aria-label={t('nav.sections')}>
      <span className="sk sections__key" aria-hidden="true">
        L1
      </span>
      <ul className="sections__list">
        {SECTIONS.map((section) => (
          <li key={section}>
            <button
              type="button"
              className="sections__tab"
              aria-current={current === section ? 'page' : undefined}
              onClick={() => {
                onOpen(section);
                enterSection();
              }}
            >
              {sectionTitle(section)}
              {section === 'inbox' && unread > 0 && (
                <span className="count" data-testid="unread-count" aria-label={t('nav.unread', { count: unread })}>
                  {unread}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      <span className="sk sections__key" aria-hidden="true">
        R1
      </span>
    </nav>
  );
}

/** Шапка первого уровня: клуб и доверие совета, вкладки разделов, игровая дата. */
export function SectionHeader({
  game,
  unread,
  club,
}: {
  readonly game: GameApi;
  readonly unread: number;
  readonly club: ClubLike | undefined;
}): React.JSX.Element {
  const { t } = useI18n();
  const { date } = game.season;
  const window = windowAt(date);
  const left = daysLeftInWindow(date);
  return (
    <header className="top top--bar">
      {/* Раздел виден по выделенной вкладке; заголовок страницы — для экранного диктора. */}
      <h1 className="sr-only">{sectionTitle(SECTION_OF[game.screen])}</h1>
      {club !== undefined && (
        <div className="top__club">
          <Crest club={club} size={34} />
          <span className="top__club-text">
            <span className="top__club-name" data-testid="club-name">
              {club.name}
            </span>
            <TrustLine trust={game.season.career.trust} />
          </span>
        </div>
      )}
      <span className="top__rule" aria-hidden="true" />
      <SectionTabs current={SECTION_OF[game.screen]} unread={unread} onOpen={game.openScreen} />
      <div className="top__date">
        <span className="top__day">{t('shell.date', { weekday: weekdayShort(weekday(date)), date: fullDate(date) })}</span>
        {window !== 'closed' && (
          <span className="top__window">
            {left <= 1 ? t('shell.window.last') : t('shell.window.open', { count: left })}
          </span>
        )}
      </div>
    </header>
  );
}

export interface TabSpec {
  readonly id: string;
  readonly label: string;
}

/**
 * Шапка второго уровня: «Раздел · Экран | L1 подвкладки R1 | справа сводка».
 * L1/R1 (Q/E) листают подвкладки; без подвкладок они ничего не делают.
 */
export function ScreenHeader({
  screen,
  section,
  title,
  tabs,
  tab,
  onTab,
  right,
  onSection,
  plain = false,
}: {
  readonly screen?: ScreenId;
  /** Серый заголовок раздела; по умолчанию — раздел экрана. */
  readonly section?: string;
  readonly title?: string;
  readonly tabs?: readonly TabSpec[];
  readonly tab?: string;
  readonly onTab?: (id: string) => void;
  readonly right?: ReactNode;
  /** Нажатие на имя раздела ведёт назад, в раздел. */
  readonly onSection?: () => void;
  /** Заголовок не первого уровня: у старого экрана под шапкой свой h1. */
  readonly plain?: boolean;
}): React.JSX.Element {
  const { t } = useI18n();
  const list = tabs ?? [];
  const active = list.findIndex((item) => item.id === tab);
  const index = active < 0 ? 0 : active;
  const strip = useRef<HTMLElement>(null);
  // Полоса вкладок на узком окне прокручивается: выбранная вкладка не уходит за край.
  useEffect(() => {
    const current = strip.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const box = strip.current;
    if (current === null || current === undefined || box === null) return;
    const left = current.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft || left + current.offsetWidth > box.scrollLeft + box.clientWidth) {
      box.scrollLeft = left - (box.clientWidth - current.offsetWidth) / 2;
    }
  }, [index]);
  const shift = (step: number) => {
    const next = list[(index + step + list.length) % list.length];
    if (next !== undefined) {
      onTab?.(next.id);
    }
  };
  useScreenActions(
    list.length > 1 && onTab !== undefined
      ? [
          padAction('L1', 'tab:prev', t('shell.prevTab'), () => shift(-1), true, false),
          padAction('R1', 'tab:next', t('shell.nextTab'), () => shift(1), true, false),
          {
            ...padAction('L1R1', 'tab:hint', t('shell.tabs'), () => undefined),
            keys: 'Q E',
          },
        ]
      : [],
  );
  const sectionLabel = section ?? (screen === undefined ? '' : sectionTitle(SECTION_OF[screen]));
  const heading = title ?? (screen === undefined ? '' : screenTitle(screen));
  return (
    <header className="top top--bar top--screen">
      {onSection === undefined ? (
        <span className="top__section">{sectionLabel}</span>
      ) : (
        <button type="button" className="top__section" tabIndex={-1} onClick={onSection}>
          {sectionLabel}
        </button>
      )}
      {plain ? (
        <span className="top__title">{heading}</span>
      ) : (
        <h1 className="top__title">{heading}</h1>
      )}
      {list.length > 0 && (
        <>
          <span className="top__rule" aria-hidden="true" />
          <nav ref={strip} className="subtabs" aria-label={t('shell.subtabs')}>
            {list.length > 1 && (
              <span className="sk" aria-hidden="true">
                L1
              </span>
            )}
            {list.map((item, position) => (
              <button
                key={item.id}
                type="button"
                className="subtabs__tab"
                aria-current={position === index ? 'page' : undefined}
                onClick={() => onTab?.(item.id)}
              >
                {item.label}
              </button>
            ))}
            {list.length > 1 && (
              <span className="sk" aria-hidden="true">
                R1
              </span>
            )}
          </nav>
        </>
      )}
      {right !== undefined && <div className="top__right">{right}</div>}
    </header>
  );
}

/** Пилюля действия со значком кнопки: «(A) Войти: …», «(X) Продолжить». */
export function Pill({
  pad,
  children,
  onClick,
  alt = false,
  disabled = false,
  primary = false,
  testId,
}: {
  readonly pad?: PadButton;
  readonly children: ReactNode;
  readonly onClick: () => void;
  readonly alt?: boolean;
  readonly disabled?: boolean;
  /** Сюда встаёт фокус при входе на экран с геймпада. */
  readonly primary?: boolean;
  readonly testId?: string;
}): React.JSX.Element {
  return (
    <button
      type="button"
      className={alt ? 'pill pill--alt' : 'pill'}
      onClick={onClick}
      disabled={disabled}
      data-primary={primary ? '' : undefined}
      data-testid={testId}
    >
      {pad !== undefined && (
        <span className="pill__key" aria-hidden="true">
          {PAD_GLYPHS[pad]}
        </span>
      )}
      <span>{children}</span>
    </button>
  );
}

/**
 * Строка настройки как в FC: «название — ◄ значение ►». Стрелки влево-вправо
 * на строке меняют значение (это делает навигация по фокусу, см. gamepad.ts).
 */
export function ValueRow({
  label,
  note,
  value,
  onPrev,
  onNext,
  disabled = false,
  testId,
}: {
  readonly label: string;
  readonly note?: string;
  readonly value: ReactNode;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly disabled?: boolean;
  readonly testId?: string;
}): React.JSX.Element {
  const { t } = useI18n();
  return (
    <div className="vrow" data-disabled={disabled} data-testid={testId}>
      <span className="vrow__label">
        {label}
        {note !== undefined && <span className="vrow__note">{note}</span>}
      </span>
      <span className="vrow__control">
        <button
          type="button"
          className="arr"
          tabIndex={-1}
          aria-label={t('shell.prevValue', { label })}
          disabled={disabled}
          onClick={onPrev}
        >
          ◄
        </button>
        <button
          type="button"
          className="vrow__value"
          data-stepper=""
          disabled={disabled}
          onClick={onNext}
          aria-label={t('shell.valueOf', { label })}
        >
          {value}
        </button>
        <button
          type="button"
          className="arr"
          tabIndex={-1}
          aria-label={t('shell.nextValue', { label })}
          disabled={disabled}
          onClick={onNext}
        >
          ►
        </button>
      </span>
    </div>
  );
}
