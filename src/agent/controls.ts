// The agent view's controls before the real prompt lands:
// the pause toggle, which freezes the render, and a prompt that does nothing yet.

/** The session storage key that keeps the pause toggle's state for the session. */
export const PAUSE_KEY = "eshan06:paused";

/** Reads the stored pause state; storage that throws (private mode, blocked) reads as playing. */
export function readPaused(storage: Pick<Storage, "getItem"> | undefined): boolean {
  try {
    return storage?.getItem(PAUSE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Stores the pause state, ignoring storage that throws. */
export function writePaused(storage: Pick<Storage, "setItem"> | undefined, paused: boolean): void {
  try {
    storage?.setItem(PAUSE_KEY, paused ? "1" : "0");
  } catch {
    // The toggle still works for this page view.
  }
}

function sessionStore(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

/**
 * Wires the pause toggle: `aria-pressed` on the button and `data-paused` on `<html>`,
 * held for the session. `onChange` hears every change, starting with the stored state.
 */
export function initPause(
  button: HTMLButtonElement,
  root: HTMLElement,
  onChange?: (paused: boolean) => void,
): void {
  const storage = sessionStore();
  const apply = (paused: boolean) => {
    button.setAttribute("aria-pressed", String(paused));
    root.toggleAttribute("data-paused", paused);
    onChange?.(paused);
  };
  apply(readPaused(storage));
  button.addEventListener("click", () => {
    const paused = button.getAttribute("aria-pressed") !== "true";
    apply(paused);
    writePaused(storage, paused);
  });
}

/** Keeps the prompt on the page until `POST /agent` exists to answer it. */
export function initPrompt(form: HTMLFormElement): void {
  form.addEventListener("submit", (event) => event.preventDefault());
}
