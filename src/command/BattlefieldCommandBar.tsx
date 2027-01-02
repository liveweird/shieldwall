import { useId, useState, type Ref } from 'react';

const commandIcons = {
  move: 'M3 12h17m-7-7 7 7-7 7',
  withdraw: 'M17 7h3v10h-3M4 12h11m-6-5-5 5 5 5',
  attack: 'm4 20 4-4m-2-2 4 4m-2-2L18 6l3-3-1 5L10 18',
  charge: 'm4 6 6 6-6 6m6-12 6 6-6 6m6-12 6 6-6 6',
  engage: 'm4 20 4-4m-2-2 4 4m-2-2L18 6l3-3-1 5L10 18M4 4l5 5m5 5 6 6m-5-2 3-3',
  hold: 'M12 3 4 6v5c0 4 3 7 8 10 5-3 8-6 8-10V6l-8-3Zm-3 9h6',
  rally: 'M5 21V4m0 1h14l-3 4 3 4H5',
  shoot: 'M5 3c9 0 16 7 16 16L5 3Zm2 14L21 3m-5 0h5v5M3 21l4-4',
  mount: 'M4 20h10m-5 0V5m-4 4 4-4 4 4m1 5h6v4h-6',
  dismount: 'M4 20h10m-5-2V3m-4 11 4 4 4-4m1-8h6v4h-6',
  harness: 'M3 9h6v6H3zm12 0h6v6h-6zm-6 3h6',
  unharness: 'M3 9h6v6H3zm12 0h6v6h-6zm-5 5 4-4',
  'dog-follow': 'M5 8h7l4 4-4 4H5m13-8 4 4-4 4',
  'dog-hold': 'M7 6h10l4 4v4l-4 4H7l-4-4v-4zm3 3v6m4-6v6',
  'dog-release': 'M3 15h5l4-6h9m-4-4 4 4-4 4M5 9v1',
  'dog-recall': 'M8 5 3 10l5 5m-5-5h11a5 5 0 0 1 0 10h-3',
  'drop-weapon': 'M3 19h18M12 4v11m-4-4 4 4 4-4M5 5l4 4m-5 0 5-5',
  'pick-up-weapon': 'M3 19h18M12 15V4m-4 4 4-4 4 4m0 7 4-4m-5 0 5 5',
  'pick-up-shield': 'M9 10 3 12v4c0 3 2 5 6 7 4-2 6-4 6-7v-4l-6-2Zm8-3 3-4 3 4m-3-4v12',
  'board-ferry': 'M3 16h18l-3 4H6zm9-13v10m-4-4 4 4 4-4',
  'disembark-ferry': 'M3 16h18l-3 4H6zm9-3V3m-4 4 4-4 4 4',
  'cross-ferry': 'M3 16h18l-3 4H6zm2-6h14m-5-5 5 5-5 5',
  'cancel-ferry': 'M3 16h18l-3 4H6zm5-13 8 8m0-8-8 8',
  'load-ferry-cargo': 'M3 16h18l-3 4H6zM5 4h6v6H5zm10 0v9m-3-3 3 3 3-3',
  'unload-ferry-cargo': 'M3 16h18l-3 4H6zM5 4h6v6H5zm10 9V4m-3 3 3-3 3 3',
} as const;

export type BattlefieldCommandIcon = keyof typeof commandIcons;

export interface BattlefieldCommandAction {
  slot: string;
  icon: BattlefieldCommandIcon;
  label: string;
  unavailable?: string;
  pressed?: boolean;
  form?: string;
}

export function BattlefieldCommandBar({
  actions,
  buttonRefs,
  onExecute,
}: {
  actions: BattlefieldCommandAction[];
  buttonRefs?: Partial<Record<BattlefieldCommandIcon, Ref<HTMLButtonElement>>>;
  onExecute: (icon: BattlefieldCommandIcon) => void;
}) {
  const id = useId();
  const [hoveredSlot, setHoveredSlot] = useState<string>();
  const [focusedSlot, setFocusedSlot] = useState<string>();
  const hovered = actions.find(({ slot }) => slot === hoveredSlot);
  const active = hovered?.unavailable ? hovered : actions.find(({ slot }) => slot === focusedSlot);
  return (
    <div className="command-preview__command-bar" role="group" aria-label="Battlefield commands">
      <div className="command-preview__command-icons">
        {actions.map(({ slot, icon, label, unavailable, pressed, form }) => (
          <button
            key={slot}
            ref={buttonRefs?.[icon]}
            type={form ? 'submit' : 'button'}
            form={form}
            aria-disabled={Boolean(unavailable)}
            aria-pressed={pressed}
            aria-describedby={unavailable ? `${id}-${slot}` : undefined}
            onMouseEnter={() => setHoveredSlot(slot)}
            onMouseLeave={() => setHoveredSlot(undefined)}
            onFocus={() => {
              setHoveredSlot(undefined);
              setFocusedSlot(slot);
            }}
            onBlur={() => setFocusedSlot(undefined)}
            onClick={(event) => {
              if (unavailable) event.preventDefault();
              else if (!form) onExecute(icon);
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                d={commandIcons[icon]}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {label}
          </button>
        ))}
      </div>
      {actions.map(
        ({ slot, unavailable }) =>
          unavailable && (
            <span key={slot} id={`${id}-${slot}`} hidden>
              {unavailable}
            </span>
          ),
      )}
      {active?.unavailable && <p aria-hidden="true">{active.unavailable}</p>}
    </div>
  );
}
