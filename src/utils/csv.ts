/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Safe CSV serialization and BOM-prefixed download helper for mobile Safari / Excel compatibility.
 */

const FORMULA_START_RE = /^[=+\-@\t\r\n]/;
const LEADING_WS_FORMULA_RE = /^\s+[=+\-@]/;
const EMBEDDED_NEWLINE_FORMULA_RE = /[\r\n][=+\-@]/;

export function sanitizeCsvCell(value: string): string {
  const needsPrefix =
    FORMULA_START_RE.test(value) ||
    LEADING_WS_FORMULA_RE.test(value) ||
    EMBEDDED_NEWLINE_FORMULA_RE.test(value);
  const safeValue = needsPrefix ? `'${value}` : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}

/**
 * Triggers a UTF-8 BOM CSV file download, appending the anchor to the DOM and
 * deferring URL revocation so mobile Safari and Android WebViews do not abort the download.
 */
export function downloadCsvWithBom(filename: string, csvContent: string): void {
  const contentWithBom = csvContent.startsWith('\uFEFF') ? csvContent : `\uFEFF${csvContent}`;
  const blob = new Blob([contentWithBom], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
