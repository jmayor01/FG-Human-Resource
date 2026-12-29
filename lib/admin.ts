import "server-only";
import { randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const secretKey = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
export const adminReady = () => !!secretKey();

/**
 * Has full access to the project, so it is only for creating logins and setting
 * passwords, and only after the database has agreed that the caller may.
 */
export function authAdmin() {
  const key = secretKey();
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.admin;
}

/** Leaves out characters that are easily confused when read aloud or copied by hand. */
export function temporaryPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
  const pick = (from: string, n: number) => Array.from({ length: n }, () => from[randomInt(from.length)]).join("");
  return `${pick(letters, 5)}-${pick("23456789", 4)}-${pick(letters, 5)}`;
}
