/**
 * Some games ask for a password before they let anybody in. Which ones, only the server
 * knows (joining by code doesn't say which game it is), so we first try without: a password
 * goes only to a game that asked for it. It's remembered on this device once it has worked.
 */
import { JoinError } from "@backbone/shared";
import { escapeHtml } from "./dom.js";

const KEY = "backbone:password";
const codeOf = (error: unknown): number | undefined => (error as { code?: number })?.code;

function remembered(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}
function remember(password: string): void {
  try {
    if (password) localStorage.setItem(KEY, password);
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: they'll be asked again next time
  }
}

/** Gives the password somebody typed, or null when they'd rather not. */
export type AskPassword = (message: string) => Promise<string | null>;

/**
 * Wrap a way to join, so that it answers the password question by itself. Use one wrapped
 * function for a whole attempt (asking for a seat joins again every two seconds): once the
 * password is known it goes along each time.
 */
export function withPassword<A extends unknown[], T>(attempt: (password: string | undefined, ...args: A) => Promise<T>, ask: AskPassword = askPassword): (...args: A) => Promise<T> {
  let password: string | undefined;
  return async (...args) => {
    for (;;) {
      try {
        const joined = await attempt(password, ...args);
        if (password) remember(password);
        return joined;
      } catch (error) {
        const code = codeOf(error);
        if (code === JoinError.PASSWORD_NEEDED && !password && remembered()) {
          password = remembered();
          continue;
        }
        if (code !== JoinError.PASSWORD_NEEDED && code !== JoinError.PASSWORD_WRONG) {
          if (password) remember(password); // it got past the door; this is about something else
          throw error;
        }
        const fromBefore = code === JoinError.PASSWORD_WRONG && password === remembered();
        if (fromBefore) remember("");
        const typed = await ask(fromBefore ? "The password has changed. Ask whoever runs the game for the new one." : (error as Error).message);
        if (!typed) throw new Error("This game needs its password.");
        password = typed;
      }
    }
  };
}

function askPassword(message: string): Promise<string | null> {
  const el = document.createElement("div");
  el.className = "overlay ask-password";
  el.innerHTML = `<form class="overlay-box" role="dialog" aria-modal="true" aria-label="Password">
      <p aria-live="polite">${escapeHtml(message)}</p>
      <input type="password" name="game-password" aria-label="Password" autocomplete="current-password" autocapitalize="off" spellcheck="false" maxlength="200" required>
      <div class="overlay-btns"><button class="primary" type="submit">Go on</button><button class="subtle" type="button">Not now</button></div>
    </form>`;
  document.body.appendChild(el);
  const input = el.querySelector("input")!;
  input.focus();
  // The screen behind has its own keys (arrows turn the arcade, Escape goes back).
  el.addEventListener("keydown", (e) => e.stopPropagation());
  return new Promise((resolve) => {
    const done = (value: string | null) => {
      el.remove();
      resolve(value);
    };
    el.querySelector("form")!.addEventListener("submit", (e) => {
      e.preventDefault();
      if (input.value) done(input.value);
    });
    el.querySelector(".subtle")!.addEventListener("click", () => done(null));
    el.addEventListener("keydown", (e) => e.key === "Escape" && done(null));
  });
}
