import type { ClubLike } from './Crest.tsx';
import { Flag, Portrait } from './Identity.tsx';
import { shortName } from '../names.ts';

/**
 * Имя игрока, открывающее его экран, с флагом нации и, если задан клуб,
 * маленьким портретом.
 */
export function PlayerLink({
  name,
  onOpen,
  nationality,
  face,
  short = false,
}: {
  readonly name: string;
  readonly onOpen: () => void;
  /** «M. Calvo», как в списках FC; полное имя остаётся для чтения и поиска. */
  readonly short?: boolean;
  readonly nationality?: string | undefined;
  readonly face?: { readonly id: string; readonly club: ClubLike | undefined } | undefined;
}): React.JSX.Element {
  return (
    <span className="player-name">
      {face !== undefined && <Portrait player={{ id: face.id, name }} club={face.club} size={24} />}
      {nationality !== undefined && <Flag nationality={nationality} />}
      <button type="button" className="player-link" onClick={onOpen} aria-label={short ? name : undefined}>
        {short ? shortName(name) : name}
      </button>
      {short && (
        <span className="sr-only" aria-hidden="true">
          {name}
        </span>
      )}
    </span>
  );
}

/** Имя игрока с флагом без перехода — для строк, где экран игрока не открывается. */
export function PlayerName({
  name,
  nationality,
}: {
  readonly name: string;
  readonly nationality: string | undefined;
}): React.JSX.Element {
  return (
    <span className="player-name">
      {nationality !== undefined && <Flag nationality={nationality} />}
      <span>{name}</span>
    </span>
  );
}
