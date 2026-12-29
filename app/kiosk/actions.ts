"use server";
import { cookies } from "next/headers";
import { FACE_MODEL, type FaceSample } from "@/lib/face";
import { createClient, KIOSK_COOKIE } from "@/lib/supabase";

export type Match = {
  scanId: string;
  name: string;
  lastKind: "in" | "out" | null;
  lastAt: string | null;
  /** The last record was the start or end of a break. */
  lastBreak: boolean;
  /** What comes next. On a break a time in ends it. */
  suggest: "in" | "out";
  onBreak: boolean;
  /** They recorded less than a minute ago. */
  wait: boolean;
  /** Their last time in never got a time out. */
  missedOut: boolean;
  /** The other store where they are still timed in. */
  openAt?: string | null;
};
export type KioskError = { error: "device" | "unknown" | "pin" | "employee" | "locked" | "expired" | "duplicate" | "server"; at?: string };

async function call<T>(name: string, args: Record<string, unknown>): Promise<T | KioskError> {
  const token = (await cookies()).get(KIOSK_COOKIE)?.value;
  if (!token) return { error: "device" };
  const { data, error } = await (await createClient()).rpc(name, { p_token: token, ...args });
  if (error) {
    console.error(name, error.code, error.message);
    return { error: "server" };
  }
  return data;
}

/** Signs staff out of this device. */
export async function lockDevice() {
  await (await createClient()).auth.signOut({ scope: "local" });
}

export async function identify(samples: FaceSample[]) {
  return call<Match>("kiosk_identify", { p_model: FACE_MODEL, p_samples: samples });
}

export async function approveByPin(employeeNo: string, pin: string, reason: string) {
  return call<Match>("kiosk_override", { p_employee_no: employeeNo, p_pin: pin.replace(/\s/g, ""), p_reason: reason });
}

export type Choice = "in" | "out" | "move" | "break";

/** Moving times them out at the other store and in at this one. The photo is from the scan, as a JPEG in base64. */
export async function record(scanId: string, kind: Choice, photo?: string) {
  return call<{ at: string; minutes: number | null }>("kiosk_record", { p_scan_id: scanId, p_kind: kind, p_photo: photo ?? null });
}
