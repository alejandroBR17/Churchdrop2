import {useLayoutEffect, useRef} from 'react';

const panels: HTMLElement[] = [];
const selector = 'a[href], button, input, textarea, select, summary, [tabindex], audio[controls], video[controls], iframe';

export function useDialogFocus<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!open || !panel) return;
    const opener = document.activeElement;
    panels.push(panel);
    const controls = () => Array.from(panel.querySelectorAll<HTMLElement>(selector))
      .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length &&
        getComputedStyle(el).visibility !== 'hidden');
    panel.tabIndex = -1;
    const initial = panel.querySelector<HTMLElement>('[data-initial-focus]') ?? panel;
    initial.focus({preventScroll: true});

    function cycle(e: KeyboardEvent) {
      if (e.key !== 'Tab' || e.defaultPrevented || panels[panels.length - 1] !== panel) return;
      const targets = controls();
      const index = targets.indexOf(document.activeElement as HTMLElement);
      if (index < 0 || (e.shiftKey ? index === 0 : index === targets.length - 1)) {
        e.preventDefault();
        (targets[e.shiftKey ? targets.length - 1 : 0] ?? panel)?.focus();
      }
    }
    document.addEventListener('keydown', cycle);
    return () => {
      document.removeEventListener('keydown', cycle);
      const top = panels[panels.length - 1] === panel;
      panels.splice(panels.indexOf(panel), 1);
      if (top && opener instanceof HTMLElement && opener.isConnected) opener.focus({preventScroll: true});
    };
  }, [open]);
  return ref;
}
