/**
 * Asking for a seat in a running game: your own from another device, or one
 * somebody left. Someone in the game has to say yes (see the server's
 * SeatAsks). This device keeps asking until it gets an answer.
 */
import { JoinError } from "@backbone/shared";
import { escapeHtml } from "./dom.js";
import { randomSecret } from "./session.js";

/** How often to ask. The server takes 8 seconds of silence as giving up. */
const ASK_EVERY_MS = 2000;

const codeOf = (error: unknown): number | undefined => (error as { code?: number })?.code;
const messageOf = (error: unknown): string => (error as Error)?.message ?? "";

/**
 * Join, and if that needs a yes from someone in the game, offer to ask for it.
 * `attempt` joins once, with the ask id when there is one.
 */
export async function joinOrReturn<T>(attempt: (askId?: string) => Promise<T>): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    const code = codeOf(error);
    if (code !== JoinError.SEAT_HELD && code !== JoinError.SEAT_OPEN) throw error;
    return askForSeat(attempt, messageOf(error), code === JoinError.SEAT_HELD);
  }
}

function askForSeat<T>(attempt: (askId?: string) => Promise<T>, question: string, ownSeat: boolean): Promise<T> {
  // Not guessable, so an approval lets in only the device that was approved.
  const askId = randomSecret();
  const el = document.createElement("div");
  el.className = "overlay seat-return";
  el.innerHTML = `<div class="overlay-box" role="alertdialog" aria-modal="true" aria-label="Ask for a seat">
      <p aria-live="polite">${escapeHtml(question)}</p>
      <div class="overlay-btns"><button class="primary" data-go="yes">${ownSeat ? "Yes, that's me" : "Ask"}</button><button class="subtle" data-go="no">No</button></div>
    </div>`;
  document.body.appendChild(el);
  const line = el.querySelector("p")!;
  const yes = el.querySelector<HTMLButtonElement>('[data-go="yes"]')!;
  const no = el.querySelector<HTMLButtonElement>('[data-go="no"]')!;
  yes.focus();
  // The screen behind has its own keys (arrows turn the arcade, Escape goes back).
  el.addEventListener("keydown", (e) => e.stopPropagation());

  return new Promise<T>((resolve, reject) => {
    let stopped = false;
    let asked = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (act: () => void) => {
      stopped = true;
      clearTimeout(timer);
      el.remove();
      act();
    };
    no.addEventListener("click", () =>
      finish(() =>
        reject(
          asked
            ? new Error("You stopped waiting.")
            : ownSeat
              ? Object.assign(new Error("That name is taken in this game. Pick another one."), {
                code: JoinError.DUPLICATE_NICKNAME,
              })
              : new Error("That game has already started.")
        )
      )
    );
    const ask = async (): Promise<void> => {
      try {
        const joined = await attempt(askId);
        if (stopped) {
          // They pressed Cancel just as the answer came: give the seat up again.
          void (joined as { leave?: (consented: boolean) => unknown }).leave?.(false);
          return;
        }
        finish(() => resolve(joined));
      } catch (error) {
        if (stopped) return;
        if (codeOf(error) !== JoinError.SEAT_WAITING) return finish(() => reject(error));
        line.textContent = messageOf(error);
        timer = setTimeout(() => void ask(), ASK_EVERY_MS);
      }
    };
    yes.addEventListener("click", () => {
      asked = true;
      yes.hidden = true;
      no.textContent = "Cancel";
      no.focus();
      line.textContent = "Asking to be let in…";
      void ask();
    });
  });
}
