/** Present when someone signed in without "Remember me". It goes away with the browser session too. */
export const FORGET_COOKIE = "forget";

/** Without an end date the browser drops a cookie when it closes. Deleting one still needs its date. */
export function keepFor<T extends { maxAge?: number; expires?: Date | number | boolean }>(value: string, options: T, forget: boolean): T {
  return forget && value ? { ...options, maxAge: undefined, expires: undefined } : options;
}
