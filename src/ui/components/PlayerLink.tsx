import type { ClubLike } from './Crest.tsx';
import { Flag, Portrait } from './Identity.tsx';

/**
 * Имя игрока, открывающее его экран, с флагом нации и, если задан клуб,
 * маленьким портретом.
 */
export function PlayerLink({
  name,
  onOpen,
  nationality,
  face,
}: {
  readonly name: string;
  readonly onOpen: () => void;
  readonly nationality?: string | undefined;
  readonly face?: { readonly id: string; readonly club: ClubLike | undefined } | undefined;
}): React.JSX.Element {
  return (
    <span className="player-name">
      {face !== undefined && <Portrait player={{ id: face.id, name }} club={face.club} size={24} />}
      {nationality !== undefined && <Flag nationality={nationality} />}
      <button type="button" className="player-link" onClick={onOpen}>
        {name}
      </button>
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
