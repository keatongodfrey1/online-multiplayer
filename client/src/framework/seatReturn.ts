/**
 * Coming back to a dropped player's seat from another device: the person says
 * it is them, then someone in the game has to let them in (see
 * BaseGameRoom.answerReturn). Their device keeps asking until it gets an answer.
 */
import { JoinError } from "@backbone/shared";
import { escapeHtml } from "./dom.js";

/** How often to ask. Well under the server's RETURN_ASK_TTL_MS. */
const ASK_EVERY_MS = 2000;

const codeOf = (error: unknown): number | undefined => (error as { code?: number })?.code;
const messageOf = (error: unknown): string => (error as Error)?.message ?? "";

/**
 * Join, and if the name belongs to somebody who has dropped, offer to take that
 * seat back. `attempt` joins once, with the ask id when there is one.
 */
export async function joinOrReturn<T>(attempt: (askId?: string) => Promise<T>): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (codeOf(error) !== JoinError.SEAT_HELD) throw error;
    return askToReturn(attempt, error);
  }
}

function askToReturn<T>(attempt: (askId?: string) => Promise<T>, held: unknown): Promise<T> {
  // Not guessable, so an approval lets in only the device that was approved.
  const askId = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const el = document.createElement("div");
  el.className = "overlay seat-return";
  el.innerHTML = `<div class="overlay-box" role="alertdialog" aria-modal="true" aria-label="Get your seat back">
      <p aria-live="polite">${escapeHtml(messageOf(held))} Is that you?</p>
      <div class="overlay-btns"><button class="primary" data-go="yes">Yes, that's me</button><button class="subtle" data-go="no">No</button></div>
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
          !asked
            ? Object.assign(new Error("That name is taken in this game. Pick another one."), {
                code: JoinError.DUPLICATE_NICKNAME,
              })
            : new Error("You stopped waiting for your seat.")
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
      line.textContent = "Asking to be let back in…";
      void ask();
    });
  });
}
