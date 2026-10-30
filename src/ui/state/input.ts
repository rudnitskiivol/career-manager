/**
 * Режим ввода — последнее устройство, которым пользовались. По нему
 * интерфейс решает, подсвечивать ли фокус крупно и какие подсказки показывать:
 * значки кнопок геймпада, клавиши или ничего для мыши.
 */
import { useCallback, useEffect, useState } from 'react';

export type InputMode = 'mouse' | 'keys' | 'pad';

export function useInputMode(): { readonly mode: InputMode; readonly onPad: () => void } {
  const [mode, setMode] = useState<InputMode>('mouse');

  useEffect(() => {
    document.documentElement.dataset.input = mode;
  }, [mode]);

  useEffect(() => {
    const onKey = (): void => setMode('keys');
    // Движение мыши — не повод уходить из режима геймпада: мышь могли задеть.
    const onPointer = (): void => setMode('mouse');
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, []);

  const onPad = useCallback(() => setMode('pad'), []);
  return { mode, onPad };
}
