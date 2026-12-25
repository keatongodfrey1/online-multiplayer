/** "Less motion and flashing": follows the device until the player picks for themselves. */
const KEY = "wf-calm";
const device = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : undefined;

function chosen(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
let mine = chosen();

/** `picked` is "1", "0" or null (never touched). */
export const wantsCalm = (picked: string | null, deviceAsks: boolean): boolean => (picked === null ? deviceAsks : picked === "1");
export const isCalm = (): boolean => wantsCalm(mine, !!device?.matches);

function apply(): void {
  if (typeof document !== "undefined") document.documentElement.classList.toggle("wf-calm", isCalm());
}
export function setCalm(on: boolean): void {
  mine = on ? "1" : "0";
  try {
    localStorage.setItem(KEY, mine);
  } catch {
    /* private mode: it lasts until the page closes */
  }
  apply();
}
device?.addEventListener?.("change", apply);
apply();
