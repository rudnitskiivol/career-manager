/** Оболочка приложения: навигация и активный экран. */
import { Nav } from './components/Nav.tsx';
import { CalendarScreen } from './screens/CalendarScreen.tsx';
import { CareerScreen } from './screens/CareerScreen.tsx';
import { HubScreen } from './screens/HubScreen.tsx';
import { MatchScreen } from './screens/MatchScreen.tsx';
import { SeasonScreen } from './screens/SeasonScreen.tsx';
import { SquadScreen } from './screens/SquadScreen.tsx';
import { TableScreen } from './screens/TableScreen.tsx';
import { TrainingScreen } from './screens/TrainingScreen.tsx';
import { TransfersScreen } from './screens/TransfersScreen.tsx';
import { useGame } from './state/game.ts';

export function App(): React.JSX.Element {
  const game = useGame();
  const club = game.season.league.clubs.find((item) => item.id === game.clubId);

  return (
    <div className="shell">
      <div className="shell__nav">
        <Nav current={game.screen} clubName={club?.name ?? ''} onOpen={game.openScreen} />
      </div>
      <main className="shell__main">
        {game.screen === 'hub' && <HubScreen game={game} />}
        {game.screen === 'match' && <MatchScreen game={game} />}
        {game.screen === 'table' && <TableScreen game={game} />}
        {game.screen === 'calendar' && <CalendarScreen game={game} />}
        {game.screen === 'squad' && <SquadScreen game={game} />}
        {game.screen === 'training' && <TrainingScreen game={game} />}
        {game.screen === 'transfers' && <TransfersScreen game={game} />}
        {game.screen === 'season' && <SeasonScreen game={game} />}
        {game.screen === 'career' && <CareerScreen game={game} />}
      </main>
    </div>
  );
}
