"use server";
import { cookies } from "next/headers";
import { FACE_MODEL, type FaceSample } from "@/lib/face";
import { createClient, KIOSK_COOKIE } from "@/lib/supabase";

export type Match = {
  scanId: string;
  name: string;
  lastKind: "in" | "out" | null;
  lastAt: string | null;
  suggest: "in" | "out";
};
export type KioskError = { error: "device" | "unknown" | "pin" | "locked" | "expired" | "duplicate" | "server"; at?: string };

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

export async function identify(samples: FaceSample[]) {
  return call<Match>("kiosk_identify", { p_model: FACE_MODEL, p_samples: samples });
}

export async function identifyByPin(employeeNo: string, pin: string) {
  return call<Match>("kiosk_pin", { p_employee_no: employeeNo, p_pin: pin });
}

export async function record(scanId: string, kind: "in" | "out") {
  return call<{ at: string }>("kiosk_record", { p_scan_id: scanId, p_kind: kind });
}
