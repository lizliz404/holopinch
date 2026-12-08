export type KeyboardFamily = 'wasd' | 'arrows';

export type MovementAction =
  | 'yaw-left'
  | 'yaw-right'
  | 'pitch-up'
  | 'pitch-down'
  | 'scale-up'
  | 'scale-down';

export type DiscreteAction =
  | 'pulse-start'
  | 'reset'
  | 'camera'
  | 'hud'
  | 'language'
  | 'undo'
  | 'form-prev'
  | 'form-next'
  | `form-${1 | 2 | 3 | 4 | 5}`;

const GAME_CODES = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'KeyA',
  'KeyD',
  'KeyW',
  'KeyS',
  'Space',
  'KeyR',
  'KeyC',
  'KeyH',
  'KeyL',
  'KeyU',
  'BracketLeft',
  'BracketRight',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
]);

export function keyboardFamilyForCode(code: string): KeyboardFamily | null {
  if (code.startsWith('Arrow')) return 'arrows';
  if (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD') return 'wasd';
  return null;
}

export function movementForEvent(e: KeyboardEvent): MovementAction | null {
  const scale = e.shiftKey;
  switch (e.code) {
    case 'ArrowLeft':
    case 'KeyA':
      return 'yaw-left';
    case 'ArrowRight':
    case 'KeyD':
      return 'yaw-right';
    case 'ArrowUp':
    case 'KeyW':
      return scale ? 'scale-up' : 'pitch-up';
    case 'ArrowDown':
    case 'KeyS':
      return scale ? 'scale-down' : 'pitch-down';
    default:
      return null;
  }
}

export function discreteForEvent(e: KeyboardEvent): DiscreteAction | null {
  if (e.code === 'Space') return 'pulse-start';
  if (e.code === 'KeyR') return 'reset';
  if (e.code === 'KeyC') return 'camera';
  if (e.code === 'KeyH') return 'hud';
  if (e.code === 'KeyL') return 'language';
  if (e.code === 'KeyU') return 'undo';
  if (e.code === 'BracketLeft') return 'form-prev';
  if (e.code === 'BracketRight') return 'form-next';
  if (/^Digit[1-5]$/.test(e.code)) return `form-${e.code.slice(-1)}` as DiscreteAction;
  return null;
}

export function ownsKey(e: KeyboardEvent): boolean {
  return GAME_CODES.has(e.code);
}

export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return !!target.closest('input,textarea,select,[contenteditable="true"]');
}
