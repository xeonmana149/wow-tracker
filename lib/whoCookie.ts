// The character you picked on the dashboard, remembered in this browser. A
// cookie rather than localStorage so pages drawn on the server can start on
// that character too. It holds a character id and nothing else.
export const WHO_COOKIE = "wft-who";

export function readWho(): string | null {
  return new RegExp(`(?:^|; )${WHO_COOKIE}=([\\w-]+)`).exec(document.cookie)?.[1] ?? null;
}
export function rememberWho(id: string) {
  document.cookie = `${WHO_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
}
