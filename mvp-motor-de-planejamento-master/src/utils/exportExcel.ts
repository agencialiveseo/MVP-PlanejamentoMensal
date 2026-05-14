import ExcelJS from 'exceljs';
import { PRODUCTION_LABELS } from '../constants/productions';
import type { DemandItem, Pilot, PilotSchedule, ProductionType } from '../types';

// ── Constantes visuais (idênticas ao modelo manual) ───────────────────────────
const FONT_NAME    = 'Poppins';
const COLOR_SEMANA = 'FF351C75';  // roxo escuro
const COLOR_DIA    = 'FF8E7CC3';  // roxo claro
const COLOR_HEADER = 'FF000000';  // preto
const COLOR_WHITE  = 'FFFFFFFF';
const COLOR_NUM    = 'FF434343';  // cinza escuro

// ── Layout de colunas ────────────────────────────────────────────────────────
//  A=spacer | B=# | C-G=Seg | H=sep | I-M=Ter | N=sep |
//  O-S=Qua  | T=sep | U-Y=Qui | Z=sep | AA-AE=Sex | AF=sep

const COL_NUM = 2; // B

const DAY_BLOCKS = [
  { tipo: 3,  cliente: 4,  qnt: 5,  status: 6,  redator: 7  }, // C-G  Seg
  { tipo: 9,  cliente: 10, qnt: 11, status: 12, redator: 13 }, // I-M  Ter
  { tipo: 15, cliente: 16, qnt: 17, status: 18, redator: 19 }, // O-S  Qua
  { tipo: 21, cliente: 22, qnt: 23, status: 24, redator: 25 }, // U-Y  Qui
  { tipo: 27, cliente: 28, qnt: 29, status: 30, redator: 31 }, // AA-AE Sex
] as const;

// Cabeçalho SEMANA: da col A até AF (inclui separador final)
const SEM_COL_START = 1;  // A
const SEM_COL_END   = 32; // AF

const ROWS_PER_WEEK = 18; // 3 cabeçalho + 14 dados + 1 em branco
const DATA_ROWS     = 14;
const WEEK_FIRST_ROW = 3; // linha onde começa a SEMANA 1

const STATUS_LIST =
  '"Produzido,A produzir,Atrasado,Backlog,Terceiros (aspira/b20/multirao)"';

// Cores por status — bg + cor da fonte
const STATUS_COLORS = [
  { text: 'Produzido',                        bg: 'FF11734B', font: 'FFFFFFFF' },
  { text: 'A produzir',                        bg: 'FFefefef', font: 'FF000000' },
  { text: 'Atrasado',                          bg: 'FF980000', font: 'FFFFFFFF' },
  { text: 'Backlog',                           bg: 'FF434343', font: 'FFFFFFFF' },
  { text: 'Terceiros (aspira/b20/multirao)',   bg: 'FFffe8a5', font: 'FF000000' },
] as const;

// Colunas de status (letters) — F, L, R, X, AD
const STATUS_COL_LETTERS = ['F', 'L', 'R', 'X', 'AD'];

const DIA_PT: Record<number, string> = {
  1: 'Segunda', 2: 'Terça', 3: 'Quarta', 4: 'Quinta', 5: 'Sexta',
};

// ── Helpers de estilo ────────────────────────────────────────────────────────

function fill(hex: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb: hex } };
}

function font(opts: {
  size?: number; bold?: boolean; color?: string; name?: string
}): Partial<ExcelJS.Font> {
  return {
    name: opts.name ?? FONT_NAME,
    size: opts.size ?? 9,
    bold: opts.bold ?? false,
    color: { argb: opts.color ?? COLOR_NUM },
  };
}

function align(h: ExcelJS.Alignment['horizontal']): Partial<ExcelJS.Alignment> {
  return { horizontal: h, vertical: 'middle' };
}

function styleHeader(cell: ExcelJS.Cell, bg: string) {
  cell.font      = font({ bold: true, color: COLOR_WHITE }) as ExcelJS.Font;
  cell.fill      = fill(bg);
  cell.alignment = align('center') as ExcelJS.Alignment;
}

const BORDER_BLACK: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER_GRAY:  Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FFD0D0D0' } };

/**
 * Desenha uma borda em caixa (box) ao redor do intervalo (r1,c1):(r2,c2).
 * Preserva bordas já existentes nas células internas.
 */
function applyBoxBorder(
  ws: ExcelJS.Worksheet,
  r1: number, r2: number,
  c1: number, c2: number
) {
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      if (r !== r1 && r !== r2 && c !== c1 && c !== c2) continue;
      const cell = ws.getCell(r, c);
      const b: Partial<ExcelJS.Borders> = { ...cell.border };
      if (r === r1) b.top    = BORDER_BLACK;
      if (r === r2) b.bottom = BORDER_BLACK;
      if (c === c1) b.left   = BORDER_BLACK;
      if (c === c2) b.right  = BORDER_BLACK;
      cell.border = b as ExcelJS.Borders;
    }
  }
}

/** Adiciona borda direita na coluna c para um intervalo de linhas. */
function applyRightBorder(ws: ExcelJS.Worksheet, r1: number, r2: number, c: number) {
  for (let r = r1; r <= r2; r++) {
    const cell = ws.getCell(r, c);
    cell.border = { ...cell.border, right: BORDER_BLACK } as ExcelJS.Borders;
  }
}

/**
 * Adiciona linhas horizontais cinzas entre as linhas de dados (exceto a última
 * que já tem a borda preta do box). Torna visíveis as linhas vazias.
 */
function applyInnerHLines(
  ws: ExcelJS.Worksheet,
  r1: number, r2: number,
  c1: number, c2: number
) {
  for (let r = r1; r < r2; r++) {   // < r2: última linha já tem borda preta
    for (let c = c1; c <= c2; c++) {
      const cell = ws.getCell(r, c);
      cell.border = { ...cell.border, bottom: BORDER_GRAY } as ExcelJS.Borders;
    }
  }
}

function dropdownStatus(cell: ExcelJS.Cell) {
  cell.dataValidation = {
    type: 'list',
    allowBlank: false,
    formulae: [STATUS_LIST],
    showErrorMessage: true,
    errorStyle: 'error',
    errorTitle: 'Status invalido',
    error: 'Escolha uma opcao da lista',
  };
}

// ── Definição de larguras (idêntica ao modelo) ───────────────────────────────
function setColumnWidths(ws: ExcelJS.Worksheet) {
  const widths: Record<number, number> = {
    1: 1.63,  // A spacer
    2: 4.0,   // B #
    3: 13.38, 4: 12.0, 5: 4.0,  6: 12.0, 7: 10.88, // C-G
    8: 2.5,   // H sep
    9: 13.38, 10: 12.0, 11: 4.0, 12: 12.0, 13: 10.88, // I-M
    14: 2.5,  // N sep
    15: 13.38, 16: 12.0, 17: 4.0, 18: 12.0, 19: 10.88, // O-S
    20: 2.5,  // T sep
    21: 13.38, 22: 12.0, 23: 4.0, 24: 12.0, 25: 10.88, // U-Y
    26: 2.5,  // Z sep
    27: 13.38, 28: 12.0, 29: 4.0, 30: 12.0, 31: 10.88, // AA-AE
    32: 2.88, // AF sep
  };
  for (const [col, w] of Object.entries(widths)) {
    ws.getColumn(Number(col)).width = w;
  }
}

// ── Agrupa itens do dia (todos os pilots) por (pilot, client, type) ──────────
interface RowItem { typeLabel: string; client: string; quantity: number; pilot: string }

function buildDayItems(schedules: PilotSchedule[], day: Date): RowItem[] {
  const dayStr = day.toDateString();
  const result: RowItem[] = [];

  for (const schedule of schedules) {
    const pilotName = schedule.pilot.name;
    const dayAlloc  = schedule.days.find(d => d.date.toDateString() === dayStr);
    if (!dayAlloc || dayAlloc.items.length === 0) continue;

    const acc = new Map<string, number>();
    for (const item of dayAlloc.items) {
      const key = `${item.client}|||${item.type}`;
      acc.set(key, (acc.get(key) ?? 0) + item.quantity);
    }

    for (const [key, qty] of acc) {
      const [client, type] = key.split('|||');
      const t = type as ProductionType;
      result.push({
        typeLabel: PRODUCTION_LABELS[t] ?? type,
        client,
        quantity: qty,
        pilot: pilotName,
      });
    }
  }
  return result;
}

// ── Escreve um bloco de semana na worksheet ──────────────────────────────────
function writeWeekBlock(
  ws: ExcelJS.Worksheet,
  schedules: PilotSchedule[],
  weekDays: Date[],
  baseRow: number,
  weekNum: number
) {
  const semRow  = baseRow;
  const dayRow  = baseRow + 1;
  const headRow = baseRow + 2;
  const dataStart = baseRow + 3;

  // Coleta itens por dia (todos os pilots juntos)
  const dayItems: RowItem[][] = weekDays.map(d => buildDayItems(schedules, d));

  // ── Linha SEMANA ───────────────────────────────────────────────────────────
  ws.mergeCells(semRow, SEM_COL_START, semRow, SEM_COL_END);
  const semCell = ws.getCell(semRow, SEM_COL_START);
  semCell.value = `SEMANA ${weekNum}`;
  styleHeader(semCell, COLOR_SEMANA);
  ws.getRow(semRow).height = 23.25;

  // ── Linha nomes dos dias ───────────────────────────────────────────────────
  // Col B também recebe o roxo claro
  const bCell = ws.getCell(dayRow, COL_NUM);
  bCell.fill      = fill(COLOR_DIA);
  bCell.alignment = align('center') as ExcelJS.Alignment;

  weekDays.forEach((day, di) => {
    const block = DAY_BLOCKS[di];
    if (!block) return;
    ws.mergeCells(dayRow, block.tipo, dayRow, block.redator);
    const cell = ws.getCell(dayRow, block.tipo);
    cell.value = DIA_PT[day.getDay()] ?? '';
    styleHeader(cell, COLOR_DIA);
  });

  ws.getRow(dayRow).height = 19.5;

  // ── Linha cabeçalhos de colunas ───────────────────────────────────────────
  const numHead = ws.getCell(headRow, COL_NUM);
  numHead.value = '#';
  styleHeader(numHead, COLOR_HEADER);

  const dayColNames = ['Tipo ', 'Cliente', 'Qnt.', 'Status', 'Redator'];
  weekDays.forEach((_, di) => {
    const block = DAY_BLOCKS[di];
    if (!block) return;
    [block.tipo, block.cliente, block.qnt, block.status, block.redator].forEach(
      (colIdx, ci) => {
        const cell = ws.getCell(headRow, colIdx);
        cell.value = dayColNames[ci];
        styleHeader(cell, COLOR_HEADER);
      }
    );
  });

  ws.getRow(headRow).height = 19.5;

  // ── 14 linhas de dados ────────────────────────────────────────────────────
  for (let r = 0; r < DATA_ROWS; r++) {
    const rowIdx = dataStart + r;
    ws.getRow(rowIdx).height = 19.5;

    // Número sequencial na col B
    const numCell = ws.getCell(rowIdx, COL_NUM);
    numCell.value = r + 1;
    numCell.font      = font({ bold: true, color: COLOR_NUM }) as ExcelJS.Font;
    numCell.alignment = align('center') as ExcelJS.Alignment;

    // Preenche cada dia
    weekDays.forEach((_, di) => {
      const block = DAY_BLOCKS[di];
      if (!block) return;
      const item = dayItems[di][r];

      const cells = {
        tipo:    ws.getCell(rowIdx, block.tipo),
        cliente: ws.getCell(rowIdx, block.cliente),
        qnt:     ws.getCell(rowIdx, block.qnt),
        status:  ws.getCell(rowIdx, block.status),
        redator: ws.getCell(rowIdx, block.redator),
      };

      if (item) {
        cells.tipo.value    = item.typeLabel;
        cells.cliente.value = item.client;
        cells.qnt.value     = item.quantity;
        cells.status.value  = 'A produzir';
        cells.redator.value = item.pilot;

        for (const cell of Object.values(cells)) {
          cell.font      = font({}) as ExcelJS.Font;
          cell.alignment = align('left') as ExcelJS.Alignment;
        }
        cells.qnt.alignment = align('center') as ExcelJS.Alignment;
      }

      // Status dropdown sempre presente nas 14 linhas
      dropdownStatus(cells.status);
    });
  }

  // ── Bordas dos blocos de dia ──────────────────────────────────────────────
  const dataEnd = dataStart + DATA_ROWS - 1;

  weekDays.forEach((_, di) => {
    const block = DAY_BLOCKS[di];
    if (!block) return;

    if (di === 0) {
      applyBoxBorder(ws, dataStart, dataEnd, COL_NUM, block.redator);
      applyRightBorder(ws, dataStart, dataEnd, COL_NUM);
      applyInnerHLines(ws, dataStart, dataEnd, COL_NUM, block.redator);
    } else {
      applyBoxBorder(ws, dataStart, dataEnd, block.tipo, block.redator);
      applyInnerHLines(ws, dataStart, dataEnd, block.tipo, block.redator);
    }
  });
}

// ── Formatação condicional por status ────────────────────────────────────────
function applyStatusFormatting(ws: ExcelJS.Worksheet, lastDataRow: number) {
  for (const colLetter of STATUS_COL_LETTERS) {
    const ref = `${colLetter}6:${colLetter}${lastDataRow}`;
    STATUS_COLORS.forEach((sc, i) => {
      ws.addConditionalFormatting({
        ref,
        // @ts-ignore
        rules: [{
          type: 'expression',
          formulae: [`$${colLetter}6="${sc.text}"`],
          priority: i + 1,
          style: {
            fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: sc.bg } },
            font: { color: { argb: sc.font } },
          },
        }],
      });
    });
  }
}

// ── Formatação condicional por pilot ─────────────────────────────────────────

const PILOT_PALETTE = ['FFD9D2E9', 'FF9FC5E8', 'FFFFE8A5', 'FFD5A6BD'];

/** Converte índice de coluna (1-based) para letra Excel (A, B, ... AA, AB, ...) */
function colLetter(n: number): string {
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function applyPilotFormatting(
  ws: ExcelJS.Worksheet,
  schedules: PilotSchedule[],
  lastDataRow: number
) {
  if (schedules.length === 0) return;

  const pilots = schedules.map((s, i) => ({
    name: s.pilot.name,
    color: PILOT_PALETTE[i] ?? PILOT_PALETTE[PILOT_PALETTE.length - 1],
  }));

  for (const block of DAY_BLOCKS) {
    const redLetter = colLetter(block.redator);
    const redatorRange = `${redLetter}6:${redLetter}${lastDataRow}`;

    pilots.forEach((pilot, i) => {
      const rule = {
        type: 'expression' as const,
        formulae: [`$${redLetter}6="${pilot.name}"`],
        priority: 50 + i,
        style: {
          fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: pilot.color } },
        },
      };
      // @ts-ignore
      ws.addConditionalFormatting({ ref: redatorRange, rules: [rule] });
    });
  }
}

// ── Aba auxiliar oculta com listas de validação ───────────────────────────────
function buildListsSheet(wb: ExcelJS.Workbook, schedules: PilotSchedule[]) {
  const ws = wb.addWorksheet('Listas');
  ws.state = 'veryHidden';

  // Coluna A: todos os tipos de produção (labels)
  const tipos = Object.values(PRODUCTION_LABELS);
  tipos.forEach((label, i) => { ws.getCell(i + 1, 1).value = label; });

  // Coluna B: clientes únicos de todos os schedules
  const clientSet = new Set<string>();
  for (const schedule of schedules) {
    for (const day of schedule.days) {
      for (const item of day.items) {
        clientSet.add(item.client);
      }
    }
  }
  const clients = [...clientSet].sort();
  clients.forEach((c, i) => { ws.getCell(i + 1, 2).value = c; });

  return { tipoCount: tipos.length, clientCount: clients.length };
}

/** Aplica dropdown de Tipo e Cliente apenas nas 14 linhas de dados de cada semana. */
function applyListValidations(
  ws: ExcelJS.Worksheet,
  numWeeks: number,
  tipoCount: number,
  clientCount: number
) {
  const tipoFormula    = `Listas!$A$1:$A$${tipoCount}`;
  const clienteFormula = `Listas!$B$1:$B$${clientCount}`;

  for (let wi = 0; wi < numWeeks; wi++) {
    const dataStart = WEEK_FIRST_ROW + wi * ROWS_PER_WEEK + 3;
    const dataEnd   = dataStart + DATA_ROWS - 1;

    for (const block of DAY_BLOCKS) {
      for (let r = dataStart; r <= dataEnd; r++) {
        ws.getCell(r, block.tipo).dataValidation = {
          type: 'list', allowBlank: true, formulae: [tipoFormula],
          showErrorMessage: true, errorStyle: 'warning',
          errorTitle: 'Tipo invalido', error: 'Escolha um tipo da lista',
        };

        if (clientCount > 0) {
          ws.getCell(r, block.cliente).dataValidation = {
            type: 'list', allowBlank: true, formulae: [clienteFormula],
            showErrorMessage: true, errorStyle: 'warning',
            errorTitle: 'Cliente invalido', error: 'Escolha um cliente da lista',
          };
        }
      }
    }
  }
}

// ── Aba oculta com snapshot da demanda original ──────────────────────────────
function buildDemandSheet(wb: ExcelJS.Workbook, demandItems: DemandItem[], pilots: Pilot[]) {
  const ws = wb.addWorksheet('_Demanda');
  ws.state = 'veryHidden';

  // Cabeçalho
  const headerRow = ws.addRow(['cliente', 'tipo', 'quantidade', 'pilots_preferenciais', 'prioridade', 'nota']);
  headerRow.eachCell(cell => {
    cell.font = { bold: true, name: FONT_NAME, size: 9 };
    cell.fill = fill('FFE2EFDA');
  });

  // Dados
  for (const item of demandItems) {
    const pilotNames = (item.preferredPilotIds ?? [])
      .map(id => pilots.find(p => p.id === id)?.name ?? '')
      .filter(Boolean)
      .join(';');
    ws.addRow([
      item.client,
      item.type,
      item.quantity,
      pilotNames,
      item.priority ?? '',
      item.note ?? '',
    ]);
  }

  // Larguras legíveis
  ws.getColumn(1).width = 20;
  ws.getColumn(2).width = 30;
  ws.getColumn(3).width = 10;
  ws.getColumn(4).width = 25;
  ws.getColumn(5).width = 12;
  ws.getColumn(6).width = 40;
}

// ── Função principal exportada ───────────────────────────────────────────────
export async function generateMonthlyWorkbook(
  schedules: PilotSchedule[],
  workdays: Date[],
  demandItems?: DemandItem[],
  pilots?: Pilot[]
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Motor de Planejamento';
  wb.created = new Date();

  // Semanas de 5 dias úteis
  const weeks: Date[][] = [];
  for (let i = 0; i < workdays.length; i += 5) {
    weeks.push(workdays.slice(i, i + 5));
  }

  // Aba auxiliar com listas (deve ser criada antes da aba Mensal)
  const { tipoCount, clientCount } = buildListsSheet(wb, schedules);

  const ws = wb.addWorksheet('Mensal');
  ws.views = [{ showGridLines: false }];
  setColumnWidths(ws);

  ws.getRow(1).height = 30.75;
  ws.getRow(2).height = 15.75;

  for (let wi = 0; wi < weeks.length; wi++) {
    const baseRow = WEEK_FIRST_ROW + wi * ROWS_PER_WEEK;
    writeWeekBlock(ws, schedules, weeks[wi], baseRow, wi + 1);
  }

  const lastDataRow = WEEK_FIRST_ROW + weeks.length * ROWS_PER_WEEK;

  applyListValidations(ws, weeks.length, tipoCount, clientCount);
  applyPilotFormatting(ws, schedules, lastDataRow);
  applyStatusFormatting(ws, lastDataRow);

  // Aba oculta com snapshot da demanda (para reimportação futura)
  if (demandItems && pilots) {
    buildDemandSheet(wb, demandItems, pilots);
  }

  return wb.xlsx.writeBuffer();
}
