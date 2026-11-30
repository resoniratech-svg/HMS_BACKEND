import ExcelJS from 'exceljs';

export interface ExcelColumn {
  header: string;
  key: string;
  width?: number;
}

/**
 * Build an Excel workbook buffer from data + column definitions.
 */
export async function buildExcelBuffer(
  sheetName: string,
  columns: ExcelColumn[],
  rows: Record<string, unknown>[],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  sheet.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 20 }));

  // Style header row
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };

  rows.forEach((row) => sheet.addRow(row));

  return (workbook.xlsx.writeBuffer() as Promise<unknown>) as Promise<Buffer>;
}

/**
 * Parse an uploaded Excel file into an array of row objects.
 * Returns rows where keys are column headers (lowercased + underscored).
 */
export async function parseExcelBuffer(
  buffer: Buffer,
  sheetIndex = 0,
): Promise<Record<string, unknown>[]> {
  const workbook = new ExcelJS.Workbook();
  // Node 22 types Buffer<ArrayBufferLike> but exceljs expects plain Buffer
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await workbook.xlsx.load(buffer as any);
  const sheet = workbook.worksheets[sheetIndex];
  if (!sheet) throw new Error('No worksheet found');

  const headers: string[] = [];
  const firstRow = sheet.getRow(1);
  firstRow.eachCell((cell) => {
    headers.push(String(cell.value ?? '').toLowerCase().replace(/\s+/g, '_'));
  });

  const rows: Record<string, unknown>[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return; // skip header
    const obj: Record<string, unknown> = {};
    row.eachCell((cell, colNumber) => {
      const key = headers[colNumber - 1];
      if (key) obj[key] = cell.value;
    });
    if (Object.values(obj).some((v) => v !== null && v !== undefined && v !== '')) {
      rows.push(obj);
    }
  });

  return rows;
}
