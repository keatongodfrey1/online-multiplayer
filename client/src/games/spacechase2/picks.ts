/** Who can be picked, with your own ship last (owner's call), so it's never tapped by habit. */
export function meLast(ids: Iterable<string>, me: string): string[] {
  const all = [...ids];
  return [...all.filter((id) => id !== me), ...all.filter((id) => id === me)];
}
