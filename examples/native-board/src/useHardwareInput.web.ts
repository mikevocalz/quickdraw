import { useEffect } from 'react';
import { board } from './board';

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.matches('input, textarea') || target.isContentEditable);
/** Controls keep their own keys: Space and Enter press them, arrows move between them. */
const inControls = (target: EventTarget | null) =>
  target instanceof HTMLElement && !!target.closest('button, [role="button"], [role="slider"], [role="dialog"], [role="alertdialog"], [role="menu"]');

export function useHardwareInput(): void {
  useEffect(() => {
    const { editor } = board.getState();
    const down = (event: KeyboardEvent) => {
      if (typing(event.target)) return;
      if (inControls(event.target) && /^( |Enter|Escape|Tab|Arrow.*|Home|End)$/.test(event.key)) return;
      editor.keyDown(event);
    };
    const up = (event: KeyboardEvent) => editor.keyUp(event);
    const wheel = (event: WheelEvent) => {
      if (event.target instanceof HTMLCanvasElement) editor.wheel(event);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('wheel', wheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('wheel', wheel);
    };
  }, []);
}
