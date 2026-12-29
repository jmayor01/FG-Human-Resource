/** Quotes a value, and stops Excel from running one that looks like a formula. */
const cell = (value: string | number) => {
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value) ? `'${value}` : String(value);
  return `"${text.replace(/"/g, '""')}"`;
};

/** An amount in centavos as Excel reads it. */
export const pesos = (amount?: number | null) => (amount === undefined || amount === null ? "" : (amount / 100).toFixed(2));

/** A file that opens in Excel. */
export function csvFile(name: string, rows: (string | number)[][]) {
  // The mark at the start makes Excel read names with ñ correctly.
  return new Response(`\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
