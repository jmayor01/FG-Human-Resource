"use server";
import { revalidatePath } from "next/cache";
import { getAdvances, settle } from "@/lib/advances";
import { centavos, peso } from "@/lib/pay";
import { requireHr } from "@/lib/supabase";
import type { FormResult } from "../employees/actions";

const money = (value: FormDataEntryValue | null) => {
  const text = String(value ?? "").trim().replace(/,/g, "");
  return /^\d+(\.\d{1,2})?$/.test(text) && Number(text) > 0 && Number(text) <= 999999 ? Number(text) : undefined;
};

export async function addAdvance(_: FormResult, form: FormData): Promise<FormResult> {
  const { supabase } = await requireHr();
  const employeeId = String(form.get("employee_id") ?? ""), day = String(form.get("day") ?? "");
  const kind = form.get("kind") === "repayment" ? "repayment" : "advance";
  const amount = money(form.get("amount"));
  const each = String(form.get("per_payday") ?? "").trim() && kind === "advance" ? money(form.get("per_payday")) : null;
  if (!/^[0-9a-f-]{36}$/i.test(employeeId)) return { error: "Choose the employee." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Choose the date." };
  if (!amount || each === undefined) return { error: "Type amounts in pesos, such as 500 or 500.50." };
  if (kind === "repayment") {
    const { byEmployee, taken } = await getAdvances(supabase, employeeId);
    const { balance } = settle(byEmployee.get(employeeId) ?? [], taken.get(employeeId) ?? 0);
    if (centavos(amount) > balance) return { error: `This employee owes ${peso(Math.max(0, balance))}, so they can't repay more.` };
  }
  const { error } = await supabase.from("cash_advances").insert({
    employee_id: employeeId, kind, day, amount, per_payday: each, note: String(form.get("note") ?? "").trim().slice(0, 200) || null,
  });
  if (error) return { error: "Couldn't save this. Please try again." };
  revalidatePath("/advances");
  return { ok: kind === "advance" ? "Cash advance saved." : "Repayment saved." };
}

export async function removeAdvance(employeeId: string, id: string): Promise<string | null> {
  const { supabase } = await requireHr();
  const { byEmployee, taken } = await getAdvances(supabase, employeeId);
  const left = (byEmployee.get(employeeId) ?? []).filter((r) => r.id !== id);
  if (settle(left, taken.get(employeeId) ?? 0).balance < 0) return "Part of this was already repaid, so it can't be removed.";
  const { error } = await supabase.from("cash_advances").delete().eq("id", id).eq("employee_id", employeeId);
  if (error) return "Couldn't remove it. Please try again.";
  revalidatePath("/advances");
  return null;
}
