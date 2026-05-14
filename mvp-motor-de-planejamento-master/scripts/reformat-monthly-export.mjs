import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';

const INPUT_SHEET_NAME = 'Visão do Mês';
const OUTPUT_SHEET_NAME = 'Mensal';
const OUTPUT_FILENAME = 'Planejamento_Mensal.xlsx';
const NON_UP_TYPES = new Set(['Tarefas', 'Ajuste Post', 'Ajuste Categoria', 'Ajuste SERP']);
const WEEKDAY_LABELS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'];
const DAY_BLOCK_WIDTH = 6; // # | Tipo | Cliente | Qnt. | Status | Redator

function usage() {
  console.log(
    [
      'Uso:',
      '  node scripts/reformat-monthly-export.mjs <diretorio-com-xlsx> [arquivo-saida]',
      '',
      'Exemplo:',
      '  node scripts/reformat-monthly-export.mjs "C:\\Users\\user\\Downloads"',
      `  node scripts/reformat-monthly-export.mjs "./exports" "${OUTPUT_FILENAME}"`,
    ].join('\n'),
  );
}

function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeDate(value) {
  if (value instanceof Date) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  if (typeof value === 'number') {
    // Excel serial date (base 1899-12-30 for modern workbooks)
    const ms = Math.round((value - 25569) * 86400 * 1000);
    const dt = new Date(ms);
    return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  }
  if (typeof value === 'string') {
    const dt = new Date(value);
    if (!Number.isNaN(dt.getTime())) {
      return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
    }
  }
  return null;
}

function capitalizeName(raw) {
  return raw
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

function extractPilotNameFromFilename(filename) {
  const base = path.basename(filename, path.extname(filename));
  if (base.toLowerCase().startsWith('planejamento_')) {
    const tail = base.slice('planejamento_'.length);
    const firstToken = tail.split('_')[0] || tail;
    return capitalizeName(firstToken);
  }
  return capitalizeName(base.split('_')[0] || base);
}

function getBusinessDaysOfMonth(year, monthIdx) {
  const days = [];
  const lastDay = new Date(year, monthIdx + 1, 0).getDate();
  for (let d = 1; d <= lastDay; d++) {
    const date = new Date(year, monthIdx, d);
    const weekday = date.getDay();
    if (weekday >= 1 && weekday <= 5) days.push(date);
  }
  return days;
}

function dayBlockStartCol(dayOffset) {
  return 1 + dayOffset * DAY_BLOCK_WIDTH;
}

function styleCell(cell, { bold = false, fill = null, align = 'left', vAlign = 'middle' } = {}) {
  cell.font = { name: 'Arial', size: 10, bold };
  if (fill) {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: fill },
    };
  }
  cell.alignment = { horizontal: align, vertical: vAlign, wrapText: true };
  cell.border = {
    top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
    left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
    bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
    right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
  };
}

async function readAndGroupInputs(inputDir) {
  const files = (await fs.readdir(inputDir))
    .filter((name) => name.toLowerCase().endsWith('.xlsx'))
    .filter((name) => name !== OUTPUT_FILENAME);

  if (files.length === 0) {
    throw new Error(`Nenhum .xlsx encontrado em: ${inputDir}`);
  }

  const grouped = new Map();
  const allDates = [];

  for (const file of files) {
    const pilot = extractPilotNameFromFilename(file);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(path.join(inputDir, file));
    const ws = workbook.getWorksheet(INPUT_SHEET_NAME);
    if (!ws) continue;

    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const rawDate = row.getCell(1).value;
      const client = String(row.getCell(2).value ?? '').trim();
      const tipo = String(row.getCell(3).value ?? '').trim();
      if (!client || !tipo) continue;

      const date = normalizeDate(rawDate);
      if (!date) continue;
      allDates.push(date);

      const dateKey = toDateKey(date);
      const key = `${pilot}||${dateKey}||${client}||${tipo}`;

      if (!grouped.has(key)) {
        grouped.set(key, {
          pilot,
          date,
          dateKey,
          client,
          tipo,
          qnt: 0,
          status: 'A produzir',
        });
      }
      grouped.get(key).qnt += 1;
    }
  }

  if (allDates.length === 0) {
    throw new Error('Nenhuma linha válida encontrada nas abas "Visão do Mês".');
  }

  const minDate = new Date(Math.min(...allDates.map((d) => d.getTime())));
  const businessDays = getBusinessDaysOfMonth(minDate.getFullYear(), minDate.getMonth());
  const businessDayIndexByKey = new Map(businessDays.map((d, idx) => [toDateKey(d), idx + 1]));

  const records = [...grouped.values()]
    .map((record) => ({
      ...record,
      qntDisplay: NON_UP_TYPES.has(record.tipo) ? '' : record.qnt,
      businessDayIndex: businessDayIndexByKey.get(record.dateKey),
    }))
    .filter((record) => record.businessDayIndex !== undefined)
    .sort((a, b) =>
      a.date.getTime() - b.date.getTime()
      || a.client.localeCompare(b.client, 'pt-BR')
      || a.tipo.localeCompare(b.tipo, 'pt-BR')
      || a.pilot.localeCompare(b.pilot, 'pt-BR'),
    );

  return { records, businessDays };
}

function buildWeekBuckets(records, businessDays) {
  const weekMap = new Map();

  for (const date of businessDays) {
    const idx = businessDays.findIndex((d) => d.getTime() === date.getTime()) + 1;
    const weekNum = Math.floor((idx - 1) / 5) + 1;
    const dayOfWeek = date.getDay() - 1; // seg=0 ... sex=4
    if (!weekMap.has(weekNum)) {
      weekMap.set(weekNum, [[], [], [], [], []]);
    }
    weekMap.get(weekNum)[dayOfWeek] = weekMap.get(weekNum)[dayOfWeek] || [];
  }

  for (const rec of records) {
    const weekNum = Math.floor((rec.businessDayIndex - 1) / 5) + 1;
    const dayOfWeek = rec.date.getDay() - 1;
    if (dayOfWeek < 0 || dayOfWeek > 4) continue;
    if (!weekMap.has(weekNum)) weekMap.set(weekNum, [[], [], [], [], []]);
    weekMap.get(weekNum)[dayOfWeek].push(rec);
  }

  return weekMap;
}

function applyColumnWidths(ws) {
  const widths = [4, 24, 24, 8, 14, 14];
  for (let day = 0; day < 5; day++) {
    const start = dayBlockStartCol(day);
    for (let i = 0; i < DAY_BLOCK_WIDTH; i++) {
      ws.getColumn(start + i).width = widths[i];
    }
  }
}

function renderSheet(workbook, records, businessDays) {
  const ws = workbook.addWorksheet(OUTPUT_SHEET_NAME);
  applyColumnWidths(ws);

  const weekBuckets = buildWeekBuckets(records, businessDays);
  const totalCols = 5 * DAY_BLOCK_WIDTH;

  let rowCursor = 1;
  const orderedWeeks = [...weekBuckets.keys()].sort((a, b) => a - b);

  for (const weekNum of orderedWeeks) {
    const dayBuckets = weekBuckets.get(weekNum);

    // Week title
    ws.mergeCells(rowCursor, 1, rowCursor, totalCols);
    const weekCell = ws.getCell(rowCursor, 1);
    weekCell.value = `SEMANA ${weekNum}`;
    styleCell(weekCell, { bold: true, fill: 'FF1F2937', align: 'center' });
    rowCursor++;

    // Day headers (Segunda -> Sexta)
    for (let day = 0; day < 5; day++) {
      const startCol = dayBlockStartCol(day);
      const endCol = startCol + DAY_BLOCK_WIDTH - 1;
      ws.mergeCells(rowCursor, startCol, rowCursor, endCol);

      const sampleRecord = dayBuckets[day]?.[0];
      const dateSuffix = sampleRecord
        ? ` (${String(sampleRecord.date.getDate()).padStart(2, '0')}/${String(sampleRecord.date.getMonth() + 1).padStart(2, '0')})`
        : '';

      const dayCell = ws.getCell(rowCursor, startCol);
      dayCell.value = `${WEEKDAY_LABELS[day]}${dateSuffix}`;
      styleCell(dayCell, { bold: true, fill: 'FFE5E7EB', align: 'center' });
    }
    rowCursor++;

    // Per-day column headers
    const headers = ['#', 'Tipo', 'Cliente', 'Qnt.', 'Status', 'Redator'];
    for (let day = 0; day < 5; day++) {
      const startCol = dayBlockStartCol(day);
      for (let i = 0; i < headers.length; i++) {
        const cell = ws.getCell(rowCursor, startCol + i);
        cell.value = headers[i];
        styleCell(cell, { bold: true, fill: 'FFF3F4F6', align: 'center' });
      }
    }
    rowCursor++;

    const maxRowsInWeek = Math.max(1, ...dayBuckets.map((rows) => rows.length));
    for (let i = 0; i < maxRowsInWeek; i++) {
      for (let day = 0; day < 5; day++) {
        const startCol = dayBlockStartCol(day);
        const item = dayBuckets[day][i];

        const values = item
          ? [i + 1, item.tipo, item.client, item.qntDisplay, item.status, item.pilot]
          : ['', '', '', '', '', ''];

        for (let c = 0; c < DAY_BLOCK_WIDTH; c++) {
          const cell = ws.getCell(rowCursor, startCol + c);
          cell.value = values[c];
          styleCell(cell, { align: c === 0 || c === 3 ? 'center' : 'left' });
        }
      }
      rowCursor++;
    }

    rowCursor++; // blank row between weeks
  }

  return ws;
}

async function main() {
  const inputDirArg = process.argv[2];
  const outputFilenameArg = process.argv[3] || OUTPUT_FILENAME;

  if (!inputDirArg) {
    usage();
    process.exitCode = 1;
    return;
  }

  const inputDir = path.resolve(inputDirArg);
  const outputPath = path.resolve(inputDir, outputFilenameArg);

  const { records, businessDays } = await readAndGroupInputs(inputDir);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Motor de Planejamento';
  wb.created = new Date();

  renderSheet(wb, records, businessDays);
  await wb.xlsx.writeFile(outputPath);

  console.log(`Arquivo gerado com sucesso: ${outputPath}`);
}

main().catch((error) => {
  console.error('Erro ao gerar planejamento mensal consolidado:', error.message);
  process.exitCode = 1;
});
