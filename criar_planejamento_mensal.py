"""
criar_planejamento_mensal.py
Lê todos os arquivos Planejamento_*.xlsx da pasta atual e gera
Planejamento_Mensal_Maio_2026.xlsx com aba "Mensal" formatada por semana/dia.
"""

import glob
import os
import re
from datetime import date, timedelta
from collections import defaultdict

import pandas as pd
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

# ── Configurações ─────────────────────────────────────────────────────────────

OUTPUT_FILE = "Planejamento_Mensal_Maio_2026.xlsx"
SHEET_NAME  = "Mensal"

TIPO_SEM_QNT = {
    "Tarefas", "Ajuste Post", "Ajuste Categoria", "Ajuste SERP"
}

DIA_PT = {0: "Segunda", 1: "Terça", 2: "Quarta", 3: "Quinta", 4: "Sexta"}

COLOR_HEADER_SEMANA = "1F3864"   # azul escuro
COLOR_DIA_BG        = "D9D9D9"   # cinza claro
COLOR_COL_HEADER    = "F2F2F2"   # cinza bem claro

EXCEL_EPOCH = pd.Timestamp("1899-12-30")

# ── Helpers ───────────────────────────────────────────────────────────────────

def serial_to_date(serial) -> date:
    """Converte número serial do Excel para date."""
    try:
        s = float(serial)
        return (EXCEL_EPOCH + pd.Timedelta(days=s)).date()
    except Exception:
        if isinstance(serial, (pd.Timestamp, date)):
            return pd.Timestamp(serial).date()
        raise ValueError(f"Não foi possível converter serial: {serial!r}")

def get_workdays_for_month(year: int, month: int) -> list[date]:
    """Retorna lista de dias úteis (seg–sex) do mês."""
    workdays = []
    d = date(year, month, 1)
    while d.month == month:
        if d.weekday() < 5:
            workdays.append(d)
        d += timedelta(days=1)
    return workdays

def weeks_of_workdays(workdays: list[date]) -> list[list[date]]:
    """Agrupa dias úteis em semanas de 5."""
    return [workdays[i:i+5] for i in range(0, len(workdays), 5)]

def pilot_name_from_file(path: str) -> str:
    """Extrai nome do Pilot do nome do arquivo."""
    base = os.path.splitext(os.path.basename(path))[0]
    match = re.search(r"Planejamento_[A-Za-z]+_\d{4}_(.+)$", base, re.IGNORECASE)
    if match:
        return match.group(1).capitalize()
    # fallback: última parte do underscore
    return base.split("_")[-1].capitalize()

# ── Leitura e agrupamento ─────────────────────────────────────────────────────

def load_and_group(files: list[str]) -> dict[date, list[dict]]:
    """
    Lê todos os arquivos, agrupa por (pilot, date, cliente, tipo)
    e retorna dict: date → lista de linhas prontas para output.
    """
    day_rows: dict[date, list[dict]] = defaultdict(list)

    for filepath in sorted(files):
        pilot = pilot_name_from_file(filepath)
        # Detecta aba: procura "visão" ou usa a primeira
        _wb_tmp = load_workbook(filepath, read_only=True)
        sheet_name = _wb_tmp.sheetnames[0]
        for s in _wb_tmp.sheetnames:
            if "vis" in s.lower():
                sheet_name = s
                break
        _wb_tmp.close()
        df = pd.read_excel(filepath, sheet_name=sheet_name)

        df.columns = [c.strip() for c in df.columns]
        df["_date"] = df["Data"].apply(serial_to_date)
        df["_pilot"] = pilot

        # Agrupa (pilot, date, cliente, tipo)
        group_cols = ["_pilot", "_date", "Cliente", "Tipo"]
        agg = df.groupby(group_cols, sort=False).agg(
            Qnt=("UP", "count")   # conta unidades (cada linha = 1 unidade)
        ).reset_index()

        for _, row in agg.iterrows():
            day_rows[row["_date"]].append({
                "pilot": row["_pilot"],
                "cliente": row["Cliente"],
                "tipo": row["Tipo"],
                "qnt": row["Qnt"] if row["Tipo"] not in TIPO_SEM_QNT else None,
                "status": "A produzir",
            })

    return day_rows

# ── Estilos ───────────────────────────────────────────────────────────────────

def mk_font(bold=False, size=10, color="000000", name="Arial"):
    return Font(name=name, size=size, bold=bold, color=color)

def mk_fill(hex_color):
    return PatternFill("solid", start_color=hex_color, fgColor=hex_color)

def mk_border(bottom=True):
    thin = Side(style="thin")
    return Border(bottom=thin if bottom else None)

def center():
    return Alignment(horizontal="center", vertical="center")

def left():
    return Alignment(horizontal="left", vertical="center")

# ── Escrita da aba ────────────────────────────────────────────────────────────

COLS = ["#", "Tipo", "Cliente", "Qnt.", "Status", "Redator"]
NUM_COLS = len(COLS)

def write_mensal(ws, day_rows: dict[date, list[dict]], workdays: list[date]):
    weeks = weeks_of_workdays(workdays)
    row = 1

    for week_num, week_days in enumerate(weeks, start=1):
        # ── Cabeçalho SEMANA ──────────────────────────────────────────────────
        ws.merge_cells(
            start_row=row, start_column=1,
            end_row=row, end_column=NUM_COLS
        )
        cell = ws.cell(row=row, column=1, value=f"SEMANA {week_num}")
        cell.font  = mk_font(bold=True, size=12, color="FFFFFF")
        cell.fill  = mk_fill(COLOR_HEADER_SEMANA)
        cell.alignment = center()
        row += 1

        for day_date in week_days:
            day_name = DIA_PT[day_date.weekday()]
            date_str = day_date.strftime("%d/%m/%Y")

            # ── Cabecalho do dia ─────────────────────────────────────────────
            ws.merge_cells(
                start_row=row, start_column=1,
                end_row=row, end_column=NUM_COLS
            )
            cell = ws.cell(row=row, column=1,
                           value=f"{day_name} - {date_str}")
            cell.font  = mk_font(bold=True, size=11)
            cell.fill  = mk_fill(COLOR_DIA_BG)
            cell.alignment = left()
            row += 1

            # ── Cabeçalho de colunas ─────────────────────────────────────────
            for col_i, col_name in enumerate(COLS, start=1):
                cell = ws.cell(row=row, column=col_i, value=col_name)
                cell.font  = mk_font(bold=True)
                cell.fill  = mk_fill(COLOR_COL_HEADER)
                cell.alignment = center()
            row += 1

            # ── Dados do dia ─────────────────────────────────────────────────
            items = day_rows.get(day_date, [])
            if not items:
                # Dia vazio — linha em branco para manter estrutura
                ws.cell(row=row, column=1, value="—").font = mk_font(color="999999")
                row += 1
            else:
                for seq, item in enumerate(items, start=1):
                    values = [
                        seq,
                        item["tipo"],
                        item["cliente"],
                        item["qnt"],
                        item["status"],
                        item["pilot"],
                    ]
                    for col_i, val in enumerate(values, start=1):
                        cell = ws.cell(row=row, column=col_i, value=val)
                        cell.font      = mk_font()
                        cell.alignment = left() if col_i > 1 else center()
                    row += 1

        # Linha em branco entre semanas
        row += 1

    # ── Largura das colunas ───────────────────────────────────────────────────
    col_widths = [5, 35, 28, 8, 14, 14]
    for i, width in enumerate(col_widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = width

# ── Main ──────────────────────────────────────────────────────────────────────

def main():
    files = sorted(
        f for f in glob.glob("Planejamento_*.xlsx")
        if not os.path.basename(f).startswith("Planejamento_Mensal_")
    )
    if not files:
        print("Nenhum arquivo Planejamento_*.xlsx encontrado na pasta atual.")
        return

    print(f"Arquivos encontrados: {files}")

    day_rows = load_and_group(files)

    # Detecta ano/mês a partir do primeiro arquivo
    sample_name = os.path.basename(files[0])
    match = re.search(r"Planejamento_([A-Za-z]+)_(\d{4})", sample_name, re.IGNORECASE)
    month_names_pt = {
        "Janeiro":1,"Fevereiro":2,"Março":3,"Abril":4,"Maio":5,"Junho":6,
        "Julho":7,"Agosto":8,"Setembro":9,"Outubro":10,"Novembro":11,"Dezembro":12,
    }
    if match:
        month_name = match.group(1).capitalize()
        year = int(match.group(2))
        month = month_names_pt.get(month_name, 5)
    else:
        month, year = 5, 2026  # fallback

    workdays = get_workdays_for_month(year, month)
    print(f"Dias úteis de {month_name} {year}: {len(workdays)}")

    wb = Workbook()
    ws = wb.active
    ws.title = SHEET_NAME
    ws.sheet_view.showGridLines = False

    write_mensal(ws, day_rows, workdays)

    wb.save(OUTPUT_FILE)
    print(f"\nArquivo gerado: {OUTPUT_FILE}")

    # ── Verificacao ───────────────────────────────────────────────────────────
    wb2 = load_workbook(OUTPUT_FILE)
    assert SHEET_NAME in wb2.sheetnames, f"Aba '{SHEET_NAME}' não encontrada!"
    ws2 = wb2[SHEET_NAME]
    max_row = ws2.max_row
    max_col = ws2.max_column
    print(f"Verificação OK — Aba '{SHEET_NAME}': {max_row} linhas × {max_col} colunas")
    print("Primeiras 5 células com conteúdo:")
    count = 0
    for r in ws2.iter_rows():
        for cell in r:
            if cell.value not in (None, ""):
                print(f"  {cell.coordinate}: {cell.value!r}")
                count += 1
                if count >= 5:
                    break
        if count >= 5:
            break

if __name__ == "__main__":
    main()
