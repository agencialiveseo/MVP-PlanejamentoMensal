"""
Gera Planejamento_Maio_2026_lana.xlsx e Planejamento_Maio_2026_luna.xlsx
com dados realistas no mesmo formato exportado pelo MVP.
"""
import pandas as pd
from openpyxl import Workbook
from openpyxl.styles import Font

EPOCH = pd.Timestamp("1899-12-30")

def date_to_serial(d):
    return (pd.Timestamp(d) - EPOCH).days

def make_file(filename: str, rows: list[dict]):
    wb = Workbook()
    ws = wb.active
    ws.title = "Visão do Mês"
    headers = ["Data", "Cliente", "Tipo", "UP", "Status"]
    ws.append(headers)
    for r in rows:
        ws.append([r["Data"], r["Cliente"], r["Tipo"], r["UP"], r["Status"]])
    wb.save(filename)
    print(f"  -> {filename} ({len(rows)} linhas)")

# Datas úteis de Maio 2026 (serial)
from datetime import date, timedelta
workdays_may = []
d = date(2026, 5, 1)
while d.month == 5:
    if d.weekday() < 5:
        workdays_may.append(d)
    d += timedelta(days=1)

def s(dt): return date_to_serial(dt)

# ── Lana ──────────────────────────────────────────────────────────────────────
rows_lana = [
    # Dia 1 (04/mai - seg)
    {"Data": s(workdays_may[0]), "Cliente": "Loja Eletrica", "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[0]), "Cliente": "Loja Eletrica", "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[0]), "Cliente": "Pet Shop VIP",  "Tipo": "Produzir categoria", "UP": 0.5, "Status": "Pendente"},
    {"Data": s(workdays_may[0]), "Cliente": "Farmácia Plus", "Tipo": "Produzir SERP", "UP": 0.25, "Status": "Pendente"},
    # Dia 2 (05/mai - ter)
    {"Data": s(workdays_may[1]), "Cliente": "Loja Eletrica", "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[1]), "Cliente": "Tech Market",   "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[1]), "Cliente": "Tech Market",   "Tipo": "Produzir categoria", "UP": 0.5, "Status": "Pendente"},
    {"Data": s(workdays_may[1]), "Cliente": "Pet Shop VIP",  "Tipo": "Ajuste Post", "UP": 0, "Status": "Pendente"},
    # Dia 3 (06/mai - qua)
    {"Data": s(workdays_may[2]), "Cliente": "Farmácia Plus", "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[2]), "Cliente": "Farmácia Plus", "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[2]), "Cliente": "Farmácia Plus", "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[2]), "Cliente": "Loja Eletrica", "Tipo": "Tarefas", "UP": 0, "Status": "Pendente"},
    # Dia 6 (semana 2)
    {"Data": s(workdays_may[5]), "Cliente": "Tech Market",   "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[5]), "Cliente": "Tech Market",   "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[5]), "Cliente": "Pet Shop VIP",  "Tipo": "Produzir descrição de produto", "UP": 0.2, "Status": "Pendente"},
    {"Data": s(workdays_may[5]), "Cliente": "Pet Shop VIP",  "Tipo": "Produzir descrição de produto", "UP": 0.2, "Status": "Pendente"},
    {"Data": s(workdays_may[5]), "Cliente": "Pet Shop VIP",  "Tipo": "Produzir descrição de produto", "UP": 0.2, "Status": "Pendente"},
]

# ── Luna ──────────────────────────────────────────────────────────────────────
rows_luna = [
    # Dia 1
    {"Data": s(workdays_may[0]), "Cliente": "AutoPeças BR",  "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[0]), "Cliente": "AutoPeças BR",  "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[0]), "Cliente": "Moda Express",  "Tipo": "Produzir categoria", "UP": 0.5, "Status": "Pendente"},
    # Dia 2
    {"Data": s(workdays_may[1]), "Cliente": "AutoPeças BR",  "Tipo": "Produzir SERP", "UP": 0.25, "Status": "Pendente"},
    {"Data": s(workdays_may[1]), "Cliente": "AutoPeças BR",  "Tipo": "Produzir SERP", "UP": 0.25, "Status": "Pendente"},
    {"Data": s(workdays_may[1]), "Cliente": "Moda Express",  "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[1]), "Cliente": "Moda Express",  "Tipo": "Ajuste Categoria", "UP": 0, "Status": "Pendente"},
    # Dia 4 (qui)
    {"Data": s(workdays_may[3]), "Cliente": "AutoPeças BR",  "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[3]), "Cliente": "AutoPeças BR",  "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[3]), "Cliente": "AutoPeças BR",  "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    # Dia 6 (semana 2)
    {"Data": s(workdays_may[5]), "Cliente": "Moda Express",  "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[5]), "Cliente": "Moda Express",  "Tipo": "Produzir categoria", "UP": 0.5, "Status": "Pendente"},
    {"Data": s(workdays_may[5]), "Cliente": "AutoPeças BR",  "Tipo": "Ajuste SERP", "UP": 0, "Status": "Pendente"},
    # Dia 8 (semana 2)
    {"Data": s(workdays_may[7]), "Cliente": "Moda Express",  "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
    {"Data": s(workdays_may[7]), "Cliente": "Moda Express",  "Tipo": "Produzir blogpost", "UP": 1/3, "Status": "Pendente"},
]

print("Gerando arquivos de amostra...")
make_file("Planejamento_Maio_2026_lana.xlsx", rows_lana)
make_file("Planejamento_Maio_2026_luna.xlsx", rows_luna)
print("Concluído.")
