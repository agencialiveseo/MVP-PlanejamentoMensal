"""Analisa estrutura completa da planilha modelo."""
import sys
import io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter
import warnings
warnings.filterwarnings('ignore')

wb = load_workbook(r'C:\Users\user\Downloads\Janeiro_26 _ Planejamento mensal (1).xlsx')

# Analisa a primeira aba Mensal
ws = wb['Alpha | Mensal']

print(f"=== Alpha | Mensal ===")
print(f"Dimensoes: {ws.dimensions}  (max_row={ws.max_row}, max_col={ws.max_column})")
print()

# Mesclas
print("=== MESCLAS ===")
for m in list(ws.merged_cells.ranges)[:30]:
    print(f"  {m}")
print()

# Larguras de colunas
print("=== LARGURAS DE COLUNAS (A..AK) ===")
for i in range(1, ws.max_column + 1):
    col_letter = get_column_letter(i)
    dim = ws.column_dimensions.get(col_letter)
    w = dim.width if dim else None
    print(f"  {col_letter}: {w}")
print()

# Alturas de linhas
print("=== ALTURAS DE LINHAS ===")
for r in range(1, min(ws.max_row + 1, 15)):
    dim = ws.row_dimensions.get(r)
    h = dim.height if dim else None
    print(f"  Linha {r}: {h}")
print()

# Conteudo das primeiras 15 linhas com formatacao
print("=== CONTEUDO + FORMATO (linhas 1-15) ===")
for r in ws.iter_rows(min_row=1, max_row=15):
    for cell in r:
        if cell.value is not None:
            fill = cell.fill
            font = cell.font
            bg = fill.fgColor.rgb if fill and fill.fgColor else 'None'
            bold = font.bold if font else False
            sz = font.size if font else None
            name = font.name if font else None
            fc = font.color.rgb if font and font.color else 'None'
            align = cell.alignment
            ha = align.horizontal if align else None
            print(f"  {cell.coordinate}: val={repr(str(cell.value)[:40])} | bg={bg} | font={name},{sz},bold={bold},color={fc} | align={ha}")
print()

# Estrutura geral — identifica linhas de cabecalho vs dados
print("=== ESTRUTURA (todas as linhas nao vazias) ===")
for r in ws.iter_rows(min_row=1, max_row=ws.max_row):
    vals = [str(c.value)[:25] if c.value is not None else '' for c in r]
    non_empty = [(get_column_letter(i+1), v) for i, v in enumerate(vals) if v]
    if non_empty:
        print(f"  L{r[0].row:03d}: " + "  ".join(f"{k}={v}" for k, v in non_empty[:8]))
