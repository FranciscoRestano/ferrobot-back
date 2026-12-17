import type { CsvCell } from "./csv";

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeExcelCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (FORMULA_PREFIX_REGEX.test(text)) {
    text = `'${text}`;
  }
  return escapeHtml(text);
}

export interface ExcelReportOptions {
  title: string;
  subtitle: string;
  summary: Array<{ label: string; value: string }>;
  headers: string[];
  rows: CsvCell[][];
}

/**
 * Genera un documento .xls (HTML SpreadsheetML UTF-8 con BOM) compatible con
 * Microsoft Excel y LibreOffice Calc, con emblema institucional Nonio, resumen
 * y protección contra Formula Injection y HTML/XSS Injection.
 */
export function toExcelWithLogo(opts: ExcelReportOptions): string {
  const emittedAt = new Date().toISOString().replace("T", " ").slice(0, 19);
  const colSpan = Math.max(opts.headers.length, 2);

  const summaryCells = opts.summary
    .map(
      (item) =>
        `<td style="border:1px solid #cbd5e1;background:#f8fafc;padding:6px 10px;">` +
        `<div style="font-size:10px;color:#475569;text-transform:uppercase;">${escapeHtml(item.label)}</div>` +
        `<div style="font-size:13px;font-weight:700;color:#0f172a;">${sanitizeExcelCell(item.value)}</div>` +
        `</td>`
    )
    .join("");

  const headerCells = opts.headers
    .map(
      (header) =>
        `<th style="border:1px solid #1e293b;background:#1e293b;color:#f8fafc;padding:7px 10px;text-align:left;font-size:12px;">${sanitizeExcelCell(header)}</th>`
    )
    .join("");

  const bodyRows = opts.rows
    .map((row, idx) => {
      const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
      const cells = row
        .map(
          (cell) =>
            `<td style="border:1px solid #cbd5e1;background:${bg};padding:6px 10px;font-size:12px;">${sanitizeExcelCell(cell)}</td>`
        )
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("\r\n");

  const html = [
    `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">`,
    `<head>`,
    `<meta charset="utf-8" />`,
    `<title>${escapeHtml(opts.title)}</title>`,
    `</head>`,
    `<body style="font-family:Calibri,Arial,sans-serif;color:#0f172a;">`,
    `<table style="border-collapse:collapse;width:100%;margin-bottom:12px;">`,
    `<tr>`,
    `<td style="width:56px;height:56px;background:#0f172a;color:#f8fafc;text-align:center;vertical-align:middle;font-family:Consolas,monospace;font-size:20px;font-weight:700;border:2px solid #0f172a;">`,
    `<svg width="36" height="36" viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Logo Ferretería POS Nonio">`,
    `<rect width="36" height="36" fill="#0f172a"/>`,
    `<line x1="6" y1="18" x2="30" y2="18" stroke="#f8fafc" stroke-width="2.5"/>`,
    `<line x1="18" y1="6" x2="18" y2="30" stroke="#f8fafc" stroke-width="2.5"/>`,
    `<line x1="10" y1="13" x2="10" y2="18" stroke="#f59e0b" stroke-width="2"/>`,
    `<line x1="26" y1="18" x2="26" y2="23" stroke="#f59e0b" stroke-width="2"/>`,
    `</svg>`,
    `</td>`,
    `<td colspan="${colSpan - 1}" style="padding:8px 14px;border:2px solid #0f172a;background:#f8fafc;">`,
    `<div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#475569;font-weight:700;">FERRETERÍA POS · SISTEMA DE GESTIÓN E INVENTARIO</div>`,
    `<div style="font-size:18px;font-weight:700;color:#0f172a;">${escapeHtml(opts.title)}</div>`,
    `<div style="font-size:11px;color:#334155;">${escapeHtml(opts.subtitle)} · Emitido: ${escapeHtml(emittedAt)} UTC</div>`,
    `</td>`,
    `</tr>`,
    `</table>`,
    opts.summary.length > 0
      ? `<table style="border-collapse:collapse;margin-bottom:12px;"><tr>${summaryCells}</tr></table>`
      : "",
    `<table style="border-collapse:collapse;width:100%;">`,
    `<thead><tr>${headerCells}</tr></thead>`,
    `<tbody>`,
    bodyRows,
    `</tbody>`,
    `</table>`,
    `</body>`,
    `</html>`,
  ].join("\r\n");

  return `\uFEFF${html}\r\n`;
}
