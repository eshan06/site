// The agent prompt on `/` (approved prototype 05). A visitor's command goes to `POST /agent` for
// real; the scripted demo, labeled `replay`, types commands every few seconds and answers them
// from the same build-time table embedded in the page, so it never touches the network.
// Each request and reply drives the render: `request()` sends the pulse, scanner, and dolly zoom,
// and `reply()` the wave and the swirl into the next knot.
import { answerLines, NOT_FOUND, normalizeCommand, type AnswerTable } from "./commands.ts";

/** What the prompt drives in the render. */
export interface Reactions {
  request(): void;
  reply(): void;
}

export interface PromptElements {
  readonly form: HTMLFormElement;
  readonly input: HTMLInputElement;
  /** The answer line: `aria-live` stays off until the visitor's first submit. */
  readonly re: HTMLElement;
  readonly q: HTMLElement;
  readonly a: HTMLElement;
}

export interface PromptOptions {
  readonly table: AnswerTable;
  /** The render, once it runs; undefined without a 2D canvas. */
  readonly reactions: () => Reactions | undefined;
  /** Whether the visitor paused the render, which also pauses the replay. */
  readonly paused: () => boolean;
  readonly reduce: MediaQueryList;
  /** The label on replayed commands, and the command that leaves for `/humans`. */
  readonly replayLabel: string;
  readonly humanCommand: string;
  readonly endpoint?: string;
}

/** The replay's commands, in order: whoami, the projects, the first project, the index, help. */
export function replayScript(table: AnswerTable): string[] {
  const open = Object.keys(table).find((command) => command.startsWith("open "));
  return ["whoami", "ls projects", ...(open ? [open] : []), "cat llms.txt", "help"].filter(
    (command) => Object.hasOwn(table, command),
  );
}

/** Writes a Markdown answer into `into`: one paragraph per line, links as real links. */
export function renderAnswer(into: HTMLElement, markdown: string): void {
  const doc = into.ownerDocument;
  into.replaceChildren(
    ...answerLines(markdown).map((parts) => {
      const line = doc.createElement("p");
      for (const part of parts) {
        if (part.href === undefined) {
          line.append(part.text);
          continue;
        }
        const link = doc.createElement("a");
        link.href = part.href;
        link.textContent = part.text;
        line.append(link);
      }
      return line;
    }),
  );
}

/** How long a reply waits at least, so the request's pulse and dolly zoom can play out. */
const REPLY_DELAY_MS = 650;
/** How long the replay waits after the visitor types before it types again. */
const TAKE_OVER_MS = 30_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function initPrompt(el: PromptElements, options: PromptOptions): void {
  const { table, reduce } = options;
  const endpoint = options.endpoint ?? "/agent";
  let sent = 0;
  let userUntil = 0;

  /** The render reacts to the visitor always, and to the replay only while it is not paused. */
  const react = (replay: boolean): Reactions | undefined =>
    replay && options.paused() ? undefined : options.reactions();

  function ask(command: string, replay: boolean): void {
    const label = el.q.ownerDocument.createElement("span");
    label.className = "tag";
    label.textContent = options.replayLabel;
    el.q.replaceChildren(...(replay ? [label, " "] : []), `› ${command}`);
    el.a.replaceChildren("…");
    react(replay)?.request();
  }

  function answer(id: number, markdown: string, replay: boolean): void {
    if (id !== sent) return; // A newer command took over.
    renderAnswer(el.a, markdown);
    react(replay)?.reply();
  }

  async function post(command: string): Promise<string> {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain; charset=utf-8" },
        body: command,
      });
      const type = response.headers.get("Content-Type") ?? "";
      if (!type.includes("text/markdown")) return "offline · try again";
      return await response.text();
    } catch {
      return "offline · try again";
    }
  }

  async function send(raw: string, replay: boolean): Promise<void> {
    const command = normalizeCommand(raw);
    if (!command) return;
    if (!replay && command === options.humanCommand) {
      location.assign("/humans");
      return;
    }
    const id = ++sent;
    ask(command, replay);
    const wait = sleep(reduce.matches ? 0 : REPLY_DELAY_MS);
    const text = replay ? (table[command] ?? NOT_FOUND) : await post(command);
    await wait;
    answer(id, text, replay);
  }

  function takeOver(): void {
    userUntil = Date.now() + TAKE_OVER_MS;
    if (el.input.classList.contains("ghost")) {
      el.input.value = "";
      el.input.classList.remove("ghost");
    }
  }

  el.input.addEventListener("focus", takeOver);
  el.input.addEventListener("pointerdown", takeOver);
  el.form.addEventListener("submit", (event) => {
    event.preventDefault();
    takeOver();
    // From the visitor's first command on, their answers are read out; the replay's never are.
    el.re.setAttribute("aria-live", "polite");
    const value = el.input.value;
    el.input.value = "";
    void send(value, false);
  });

  const blocked = (): boolean =>
    reduce.matches ||
    options.paused() ||
    document.hidden ||
    Date.now() < userUntil ||
    document.activeElement === el.input;

  const script = replayScript(table);
  if (script.length === 0) return;
  void (async function replay() {
    await sleep(1800);
    for (let k = 0; ; k = (k + 1) % script.length) {
      while (blocked()) await sleep(600);
      const command = script[k] ?? "help";
      el.re.setAttribute("aria-live", "off");
      el.input.classList.add("ghost");
      let typed = true;
      for (let i = 1; i <= command.length; i++) {
        if (!el.input.classList.contains("ghost")) {
          typed = false;
          break;
        }
        el.input.value = command.slice(0, i);
        await sleep(45 + Math.random() * 45);
      }
      await sleep(320);
      if (!typed || !el.input.classList.contains("ghost") || blocked()) {
        if (el.input.classList.contains("ghost")) {
          el.input.value = "";
          el.input.classList.remove("ghost");
        }
        continue;
      }
      el.input.value = "";
      el.input.classList.remove("ghost");
      await send(command, true);
      await sleep(5200);
    }
  })();
}
