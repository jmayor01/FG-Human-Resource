"use server";
import { revalidatePath } from "next/cache";
import { BENEFITS, type Benefit } from "@/lib/pay";
import { requireHr } from "@/lib/supabase";
import type { FormResult } from "./actions";

const LIMIT = 999999;
/** An amount in pesos, null when left empty, or undefined when it isn't one. */
const amount = (value: FormDataEntryValue | null) => {
  const text = String(value ?? "").trim();
  if (!text) return null;
  return /^\d+(\.\d{1,2})?$/.test(text) && Number(text) <= LIMIT ? Number(text) : undefined;
};

export async function addWage(employeeId: string, _: FormResult, form: FormData): Promise<FormResult> {
  const { supabase } = await requireHr();
  const wage = amount(form.get("hourly_rate"));
  const startsOn = String(form.get("starts_on") ?? "");
  if (!wage) return { error: "Type the hourly wage in pesos, such as 80 or 80.50." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) return { error: "Choose the date this wage starts." };
  const { error } = await supabase.from("pay_rates").insert({
    employee_id: employeeId, hourly_rate: wage, starts_on: startsOn, kind: form.get("kind") === "training" ? "training" : "basic",
  });
  if (error) {
    return { error: error.code === "23505"
      ? "There is already a wage that starts on that date. Remove it under All wages first."
      : "Couldn't save the wage. Please try again." };
  }
  revalidatePath(`/employees/${employeeId}`);
  return { ok: "Wage saved." };
}

export async function removeWage(employeeId: string, id: string): Promise<string | null> {
  const { supabase } = await requireHr();
  const { error } = await supabase.from("pay_rates").delete().eq("id", id).eq("employee_id", employeeId);
  if (error) return "Couldn't remove the wage. Please try again.";
  revalidatePath(`/employees/${employeeId}`);
  return null;
}

export async function saveBenefits(employeeId: string, _: FormResult, form: FormData): Promise<FormResult> {
  const { supabase } = await requireHr();
  const rows: (Benefit & { employee_id: string })[] = [];
  for (const { kind, name, digits } of BENEFITS) {
    const number = String(form.get(`${kind}_number`) ?? "").replace(/[\s-]/g, "");
    if (number && !(/^\d+$/.test(number) && number.length === digits)) return { error: `The ${name} number must have ${digits} digits.` };
    const employee = amount(form.get(`${kind}_employee`)), company = amount(form.get(`${kind}_company`));
    if (employee === undefined || company === undefined) return { error: `Check the ${name} amounts. Type pesos only, such as 250 or 250.50.` };
    rows.push({ employee_id: employeeId, kind, number: number || null, employee_share: employee, company_share: company });
  }
  const { error } = await supabase.from("benefits").upsert(rows);
  if (error?.code === "23505") {
    // The error itself doesn't say which number it was.
    const { data } = await supabase.from("benefits").select("kind, number").neq("employee_id", employeeId)
      .in("number", rows.flatMap((r) => r.number ?? []));
    const taken = BENEFITS.find((b) => data?.some((d) => d.kind === b.kind && rows.some((r) => r.kind === d.kind && r.number === d.number)));
    return { error: `Another employee already has this ${taken?.numberName ?? "number"}. Nothing was saved.` };
  }
  if (error) return { error: "Couldn't save the benefits. Please try again." };
  revalidatePath(`/employees/${employeeId}`);
  return { ok: "Benefits saved." };
}
