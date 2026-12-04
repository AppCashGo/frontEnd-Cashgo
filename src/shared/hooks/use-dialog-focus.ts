import { useLayoutEffect, useRef, type KeyboardEvent } from "react";

const focusStack: HTMLElement[] = [];
const focusableSelector =
  'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';

function getTabStops(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLElement>(focusableSelector)).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(":disabled") &&
      !element.closest('[inert], [aria-hidden="true"]') &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== "hidden",
  );
}

export function useDialogFocus<T extends HTMLElement>(
  isOpen: boolean,
  requestClose: () => void,
) {
  const panelRef = useRef<T>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel) return;

    const activeOnOpen = document.activeElement;
    if (!panel.contains(activeOnOpen)) {
      openerRef.current = activeOnOpen instanceof HTMLElement ? activeOnOpen : null;
    }

    const opener = openerRef.current;
    focusStack.push(panel);
    if (!panel.contains(activeOnOpen)) panel.focus({ preventScroll: true });

    return () => {
      const index = focusStack.lastIndexOf(panel);
      if (index >= 0) focusStack.splice(index, 1);
      if (!(opener instanceof HTMLElement)) return;

      // A confirmation and its parent can both close in the same commit.
      requestAnimationFrame(() => {
        const active = document.activeElement;
        const remaining = focusStack[focusStack.length - 1];
        if (
          !focusStack.includes(panel) &&
          opener.isConnected &&
          (!remaining || remaining.contains(opener)) &&
          (active === document.body || panel.contains(active))
        ) {
          opener.focus({ preventScroll: true });
        }
      });
    };
  }, [isOpen]);

  function onKeyDown(event: KeyboardEvent<T>) {
    const panel = panelRef.current;
    if (!panel || focusStack[focusStack.length - 1] !== panel || event.defaultPrevented) return;

    const target = event.target;
    const containingDialog = target instanceof Element ? target.closest('[role="dialog"], dialog') : null;
    if (containingDialog && containingDialog !== panel) return;

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      requestClose();
      return;
    }

    if (event.key !== "Tab" || !panel.contains(document.activeElement)) return;

    const tabStops = getTabStops(panel);
    const first = tabStops[0];
    const last = tabStops[tabStops.length - 1];
    const active = document.activeElement;
    if (
      !first ||
      active === panel ||
      (event.shiftKey ? active === first : active === last)
    ) {
      event.preventDefault();
      (event.shiftKey ? last ?? panel : first ?? panel).focus();
    }
  }

  return { panelRef, onKeyDown };
}
