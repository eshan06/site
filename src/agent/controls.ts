// The agent view's controls before the render engine and the real prompt land:
// the pause toggle, and a prompt that does nothing yet.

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
 * which the render engine reads, held for the session.
 */
export function initPause(button: HTMLButtonElement, root: HTMLElement): void {
  const storage = sessionStore();
  const apply = (paused: boolean) => {
    button.setAttribute("aria-pressed", String(paused));
    root.toggleAttribute("data-paused", paused);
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
