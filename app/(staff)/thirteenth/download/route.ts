import type { NextRequest } from "next/server";
import { csvFile, pesos } from "@/lib/csv";
import { requireHr } from "@/lib/supabase";
import { getThirteenth, readYear } from "@/lib/thirteenth";
import { manilaDate } from "@/lib/time";

export async function GET(request: NextRequest) {
  const { supabase } = await requireHr();
  const year = readYear(request.nextUrl.searchParams.get("year"), manilaDate());
  const rows = await getThirteenth(supabase, year);
  return csvFile(`13th-month-${year}`, [["Employee number", "Name", "Year", "Payslips", "Basic pay", "13th month pay"],
    ...rows.map((r) => [r.person.employee_no, `${r.person.last_name}, ${r.person.first_name}`, year, r.payslips, pesos(r.basic), pesos(r.amount)])]);
}
