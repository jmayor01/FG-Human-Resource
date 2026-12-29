import type { NextRequest } from "next/server";
import { getMonth, readMonth } from "@/lib/contributions";
import { csvFile, pesos } from "@/lib/csv";
import { BENEFITS } from "@/lib/pay";
import { requireHr } from "@/lib/supabase";
import { manilaDate } from "@/lib/time";

export async function GET(request: NextRequest) {
  const { supabase } = await requireHr();
  const month = readMonth(request.nextUrl.searchParams.get("month"), manilaDate());
  const rows = await getMonth(supabase, month);
  return csvFile(`contributions-${month}`, [
    ["Employee number", "Last name", "First name", "Month", ...BENEFITS.flatMap((b) => [b.numberName, `${b.name} employee`, `${b.name} company`, `${b.name} total`])],
    // The dash keeps Excel from showing a long number as 1.2E+11.
    ...rows.map(({ person, parts }) => [person.employee_no, person.last_name, person.first_name, month,
      ...parts.flatMap((p) => [p.number && `${p.number.slice(0, 2)}-${p.number.slice(2)}`, pesos(p.employee), pesos(p.company), pesos(p.employee + p.company)])]),
  ]);
}
