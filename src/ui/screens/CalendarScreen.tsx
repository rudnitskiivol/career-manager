/** Календарь: матчи одного тура с переключением туров. */
import { useEffect, useState } from 'react';
import type { Fixture } from '@core/index';
import { fixturesOfRound, seasonRoundCount } from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader } from '../components/index.tsx';
import { OUTCOME_LABELS, outcomeFor, score } from '../format.ts';
import type { GameApi } from '../state/game.ts';

export function CalendarScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const rounds = seasonRoundCount(season);
  const currentRound = Math.min(season.nextRound, rounds);
  const [round, setRound] = useState(currentRound);

  // Симуляция тура из хаба должна двигать и показанный здесь тур.
  useEffect(() => {
    setRound(currentRound);
  }, [currentRound]);

  const names = new Map(season.league.clubs.map((club) => [club.id, club.name]));
  const fixtures = fixturesOfRound(season.fixtures, round);

  const columns: readonly Column<Fixture>[] = [
    { key: 'home', title: 'Хозяева', text: true, render: (item) => names.get(item.homeId) ?? '' },
    { key: 'score', title: 'Счёт', render: (item) => score(item.result) },
    { key: 'away', title: 'Гости', text: true, render: (item) => names.get(item.awayId) ?? '' },
    {
      key: 'own',
      title: 'Ваш матч',
      render: (item) => {
        if (item.homeId !== clubId && item.awayId !== clubId) {
          return '';
        }
        const outcome = outcomeFor(item, clubId);
        return (
          <Badge tone={outcome === 'none' ? 'neutral' : outcome}>{OUTCOME_LABELS[outcome]}</Badge>
        );
      },
    },
  ];

  return (
    <>
      <ScreenHeader
        title="Календарь"
        note={`Тур ${round} из ${rounds}`}
        actions={
          <>
            <Button onClick={() => setRound((value) => Math.max(1, value - 1))} disabled={round <= 1}>
              Назад
            </Button>
            <Button
              onClick={() => setRound((value) => Math.min(rounds, value + 1))}
              disabled={round >= rounds}
            >
              Вперёд
            </Button>
          </>
        }
      />
      <DataTable
        caption={`Матчи тура ${round}`}
        columns={columns}
        items={fixtures}
        rowKey={(item) => item.id}
        highlight={(item) => item.homeId === clubId || item.awayId === clubId}
      />
    </>
  );
}
