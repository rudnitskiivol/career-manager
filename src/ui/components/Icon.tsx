/**
 * Набор иконок интерфейса: inline-SVG одной толщины линии. Символы Юникода
 * выглядели по-разному в разных шрифтах и платформах, SVG — одинаково везде.
 */

export const ICON_NAMES = [
  'hub',
  'mail',
  'match',
  'table',
  'calendar',
  'squad',
  'training',
  'transfers',
  'season',
  'career',
  'academy',
  'help',
  'settings',
  'more',
  'pause',
] as const;

export type IconName = (typeof ICON_NAMES)[number];

const PATHS: Record<IconName, string> = {
  hub: 'M4 11 L12 4 L20 11 M6 9.5 V20 H18 V9.5 M10 20 V14 H14 V20',
  mail: 'M3.5 6.5 H20.5 V17.5 H3.5 Z M3.5 6.5 L12 13 L20.5 6.5',
  match:
    'M12 3.5 A8.5 8.5 0 1 1 11.99 3.5 Z M12 8 L15.5 10.5 L14.2 14.5 H9.8 L8.5 10.5 Z M12 8 V3.5 M15.5 10.5 L20 9 M14.2 14.5 L17 18.5 M9.8 14.5 L7 18.5 M8.5 10.5 L4 9',
  table: 'M4 5.5 H20 M4 10 H20 M4 14.5 H20 M4 19 H20 M8 5.5 V19',
  calendar: 'M4 6 H20 V20 H4 Z M4 10 H20 M8 3.5 V7.5 M16 3.5 V7.5 M8 14 H10 M14 14 H16',
  squad: 'M8 4 L4.5 6.5 L6 10.5 L8 9.5 V20 H16 V9.5 L18 10.5 L19.5 6.5 L16 4 C15 6 9 6 8 4 Z',
  training: 'M12 4 L18 19 H6 Z M8.4 13 H15.6 M3.5 19 H20.5',
  transfers: 'M4 8.5 H18 M14.5 5 L18 8.5 L14.5 12 M20 15.5 H6 M9.5 12 L6 15.5 L9.5 19',
  season: 'M8 4.5 H16 V9 A4 4 0 0 1 8 9 Z M8 6 H5 A3 3 0 0 0 8 10 M16 6 H19 A3 3 0 0 1 16 10 M12 13 V17 M8.5 19.5 H15.5 L15 17 H9 Z',
  career: 'M4 8 H20 V19 H4 Z M9 8 V5.5 H15 V8 M4 12.5 H20 M11 12.5 V14.5 H13 V12.5',
  academy: 'M2.5 9.5 L12 5 L21.5 9.5 L12 14 Z M6.5 11.5 V16 C8.5 18.5 15.5 18.5 17.5 16 V11.5 M21.5 9.5 V15',
  help: 'M12 3.5 A8.5 8.5 0 1 1 11.99 3.5 Z M9.5 9.5 A2.5 2.5 0 1 1 12.8 11.9 C12.2 12.2 12 12.7 12 13.5 M12 16.5 V17',
  settings:
    'M12 9 A3 3 0 1 1 11.99 9 Z M12 3.5 V6 M12 18 V20.5 M3.5 12 H6 M18 12 H20.5 M6 6 L7.8 7.8 M16.2 16.2 L18 18 M6 18 L7.8 16.2 M16.2 7.8 L18 6',
  more: 'M6 12 H6.01 M12 12 H12.01 M18 12 H18.01',
  pause: 'M9 6 V18 M15 6 V18',
};

export function Icon({ name, size = 20 }: { readonly name: IconName; readonly size?: number }): React.JSX.Element {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
