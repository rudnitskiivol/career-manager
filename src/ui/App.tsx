import { useMemo, useState } from 'react';
import { createRng, seedFromString } from '@core/index';

export function App(): React.JSX.Element {
  const [seedText, setSeedText] = useState('career-2026');

  const sample = useMemo(() => {
    const rng = createRng(seedFromString(seedText));
    return Array.from({ length: 6 }, () => rng.nextInt(0, 99));
  }, [seedText]);

  return (
    <main className="app">
      <h1>Career Manager</h1>
      <p className="app__note">Итерация 0: каркас проекта и детерминированный PRNG.</p>
      <label className="app__field">
        Seed
        <input value={seedText} onChange={(event) => setSeedText(event.target.value)} />
      </label>
      <p className="app__sample">{sample.join(' · ')}</p>
    </main>
  );
}
