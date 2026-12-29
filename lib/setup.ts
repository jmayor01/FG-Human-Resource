import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { authAdmin } from "./admin";

/** How long a link to set a password works. */
export const SETUP_DAYS = 3;

type Setup = { hash: string; until: string };
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * A new link for one user. Only its hash is kept, where the user can't change it, so an
 * older link stops working. Setting any password must save NO_SETUP too.
 */
export function newSetup() {
  const token = randomBytes(32).toString("base64url");
  const setup: Setup = { hash: hash(token), until: new Date(Date.now() + SETUP_DAYS * 86400_000).toISOString() };
  return { token, app_metadata: { setup } };
}
export const NO_SETUP = { setup: null };

/** The user a link belongs to, or null when it is wrong, used or too old. */
export async function findSetup(userId: string, token: string) {
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !token) return null;
  const { data } = await authAdmin().getUserById(userId);
  const setup = data.user?.app_metadata.setup as Setup | null | undefined;
  if (!data.user || !setup || Date.parse(setup.until) < Date.now()) return null;
  return timingSafeEqual(Buffer.from(hash(token)), Buffer.from(setup.hash)) ? data.user : null;
}
