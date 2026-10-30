/** Имя игрока, открывающее его экран. */
export function PlayerLink({
  name,
  onOpen,
}: {
  readonly name: string;
  readonly onOpen: () => void;
}): React.JSX.Element {
  return (
    <button type="button" className="player-link" onClick={onOpen}>
      {name}
    </button>
  );
}
