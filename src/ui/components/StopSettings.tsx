/**
 * «Остановки» в паузе: на чём встают «Продолжить» и «До события». Строки
 * «◄ значение ►» по видам событий, как «Advancement Interruption» в FC; правила
 * исполняет ядро (`StopRules`).
 */
import type { StopRules } from '@core/index';
import { MATCH_STOPS, OFFER_STOPS, PRESS_STOPS } from '@core/index';
import { useI18n } from '../i18n/index.ts';
import type { SettingsApi } from '../state/settings.ts';
import { cycle } from './Settings.tsx';
import { ValueRow } from './Shell.tsx';

const TOGGLES = ['requests', 'injuries', 'window'] as const satisfies readonly (keyof StopRules)[];

export function StopSettings({ settings }: { readonly settings: SettingsApi }): React.JSX.Element {
  const { t } = useI18n();
  const { stops, setStops } = settings;
  const matches = (step: number) => setStops({ matches: cycle(MATCH_STOPS, stops.matches, step) });
  const offers = (step: number) => setStops({ offers: cycle(OFFER_STOPS, stops.offers, step) });
  const press = (step: number) => setStops({ press: cycle(PRESS_STOPS, stops.press, step) });
  return (
    <div className="vrows setrows stoprows">
      <ValueRow
        testId="stop-matches"
        label={t('settings.stops.matches')}
        note={t('settings.stops.matchesNote')}
        value={<span data-value={stops.matches}>{t(`settings.stops.matches.${stops.matches}`)}</span>}
        onPrev={() => matches(-1)}
        onNext={() => matches(1)}
      />
      <ValueRow
        testId="stop-offers"
        label={t('settings.stops.offers')}
        note={t('settings.stops.offersNote')}
        value={<span data-value={stops.offers}>{t(`settings.stops.offers.${stops.offers}`)}</span>}
        onPrev={() => offers(-1)}
        onNext={() => offers(1)}
      />
      <ValueRow
        testId="stop-press"
        label={t('settings.stops.press')}
        note={t('settings.stops.pressNote')}
        value={<span data-value={stops.press}>{t(`settings.stops.press.${stops.press}`)}</span>}
        onPrev={() => press(-1)}
        onNext={() => press(1)}
      />
      {TOGGLES.map((rule) => (
        <ValueRow
          key={rule}
          testId={`stop-${rule}`}
          label={t(`settings.stops.${rule}`)}
          note={t(`settings.stops.${rule}Note`)}
          value={
            <span data-value={stops[rule] ? 'on' : 'off'}>{t(stops[rule] ? 'settings.stops.stop' : 'settings.stops.pass')}</span>
          }
          onPrev={() => setStops({ [rule]: !stops[rule] })}
          onNext={() => setStops({ [rule]: !stops[rule] })}
        />
      ))}
    </div>
  );
}
