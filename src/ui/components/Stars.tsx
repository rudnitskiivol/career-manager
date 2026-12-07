/**
 * Звёзды клуба как в выборе команды FC: от половины до пяти с шагом в
 * половину. Ядро звёзд не знает — их ставит интерфейс по силе основы клуба
 * относительно остальных клубов мира, поэтому пакет любой силы даёт весь ряд.
 */
import type { Club } from '@core/index';
import { useI18n } from '../i18n/index.ts';
import { lineOf } from '../state/search.ts';

export interface ClubLines {
  readonly att: number;
  readonly mid: number;
  readonly def: number;
  /** Средний рейтинг основы: вратарь, четыре защитника, три полузащитника и три нападающих. */
  readonly overall: number;
}

const XI = { gk: 1, def: 4, mid: 3, att: 3 } as const;

function bestAverage(values: readonly number[], count: number): number {
  const best = [...values].sort((a, b) => b - a).slice(0, count);
  return best.length === 0 ? 0 : Math.round(best.reduce((sum, value) => sum + value, 0) / best.length);
}

export function clubLines(club: Club): ClubLines {
  const byLine = { gk: [] as number[], def: [] as number[], mid: [] as number[], att: [] as number[] };
  for (const player of club.squad) {
    byLine[lineOf(player.position)].push(player.overall);
  }
  const xi = (Object.keys(XI) as (keyof typeof XI)[]).flatMap((line) =>
    [...byLine[line]].sort((a, b) => b - a).slice(0, XI[line]),
  );
  return {
    att: bestAverage(byLine.att, XI.att),
    mid: bestAverage(byLine.mid, XI.mid),
    def: bestAverage(byLine.def, XI.def),
    overall: bestAverage(xi, xi.length),
  };
}

/** Звёзды в половинках (1..10) по месту силы клуба между слабейшим и сильнейшим. */
export function halfStars(overall: number, min: number, max: number): number {
  if (max <= min) {
    return 6;
  }
  return 1 + Math.round(((overall - min) * 9) / (max - min));
}

export function Stars({ halves }: { readonly halves: number }): React.JSX.Element {
  const { t } = useI18n();
  return (
    <span className="cstars" role="img" aria-label={t('newCareer.stars', { value: halves / 2 })}>
      {[1, 2, 3, 4, 5].map((index) => (
        <i
          key={index}
          aria-hidden="true"
          data-on={halves >= index * 2 ? 'full' : halves === index * 2 - 1 ? 'half' : undefined}
        >
          ★
        </i>
      ))}
    </span>
  );
}
