export type CsvCell = string | number | boolean | null | undefined;

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

function sanitizeCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";

  let text = String(value);
  if (FORMULA_PREFIX_REGEX.test(text)) {
    text = `'${text}`;
  }

  const mustQuote =
    text.includes(",") ||
    text.includes('"') ||
    text.includes("\n") ||
    text.includes("\r");

  if (!mustQuote) {
    return text;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

/**
 * Serializa datos tabulares a CSV compatible con Excel (UTF-8 BOM + RFC 4180)
 * mitigando CSV/Formula Injection.
 */
export function toCsv(headers: string[], rows: CsvCell[][]): string {
  const lines: string[] = [headers.map(sanitizeCell).join(",")];

  for (const row of rows) {
    lines.push(row.map(sanitizeCell).join(","));
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
