import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DemandItem, Pilot, ProductionType, Priority } from '../types';
import type { DistributeOptions } from '../utils/algorithm';
import { PRIORITY_OPTIONS, PRIORITY_LABELS } from '../types';
import { PRODUCTION_LABELS, PRODUCTION_TYPES, DEMAND_TYPES, calcUP } from '../constants/productions';
import { getWorkdays, MONTH_NAMES } from '../utils/dates';

interface Props {
  demandItems: DemandItem[];
  pilots: Pilot[];
  month: number;
  year: number;
  distributeOptions: DistributeOptions;
  onDemandChange: (items: DemandItem[]) => void;
  onOptionsChange: (opts: DistributeOptions) => void;
  onBack: () => void;
  onGenerate: () => void;
}

const MAX_PILOTS = 4;

function newItem(index: number): DemandItem {
  return { id: crypto.randomUUID(), client: '', type: 'blogpost_produce', quantity: 1, remainingQty: 1, upPerUnit: 1, originalIndex: index, preferredPilotIds: [], priority: null, note: '' };
}

/** Normalise a production type string from CSV (label or key). */
function parseProductionType(raw: string): ProductionType | null {
  const trimmed = raw.trim();
  if (PRODUCTION_TYPES.includes(trimmed as ProductionType)) return trimmed as ProductionType;
  const byLabel = PRODUCTION_TYPES.find(
    (t) => PRODUCTION_LABELS[t].toLowerCase() === trimmed.toLowerCase(),
  );
  return byLabel ?? null;
}

/** Download a string as a file. */
function downloadFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Multi-pilot checkbox dropdown for one demand row. */
function PilotMultiSelect({
  pilots,
  selectedIds,
  onChange,
}: {
  pilots: Pilot[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const label =
    selectedIds.length === 0
      ? 'Qualquer'
      : pilots
        .filter((p) => selectedIds.includes(p.id))
        .map((p) => p.name)
        .join(', ');

  function toggle(id: string) {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      if (selectedIds.length >= MAX_PILOTS) return;
      onChange([...selectedIds, id]);
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full text-left border border-slate-200 rounded px-2 py-1 text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm truncate"
      >
        <span className={selectedIds.length === 0 ? 'text-slate-400' : ''}>{label}</span>
        <span className="float-right text-slate-400 ml-1">▾</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute z-20 top-full mt-1 left-0 min-w-max bg-white border border-slate-200 rounded-lg shadow-lg py-1">
            {pilots.map((p) => {
              const checked = selectedIds.includes(p.id);
              const disabled = !checked && selectedIds.length >= MAX_PILOTS;
              return (
                <label
                  key={p.id}
                  className={`flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer hover:bg-slate-50 ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggle(p.id)}
                    className="accent-blue-600"
                  />
                  {p.name}
                </label>
              );
            })}
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="w-full text-left px-3 py-1.5 text-xs text-slate-400 hover:text-red-500 hover:bg-slate-50 border-t border-slate-100 mt-0.5"
              >
                Limpar seleção
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function StepDemand({
  demandItems, pilots, month, year,
  distributeOptions, onDemandChange, onOptionsChange, onBack, onGenerate,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [openNoteIds, setOpenNoteIds] = useState<Set<string>>(() => new Set());
  const [showGroupHelp, setShowGroupHelp] = useState(false);
  const [helpTab, setHelpTab] = useState<'ativado' | 'desativado'>('ativado');
  const [helpTabDir, setHelpTabDir] = useState<'left' | 'right'>('right');
  const [helpTabSwitched, setHelpTabSwitched] = useState(false);

  function openGroupHelp() {
    setHelpTab('ativado');
    setHelpTabSwitched(false);
    setShowGroupHelp(true);
  }

  function switchHelpTab(tab: 'ativado' | 'desativado') {
    setHelpTabDir(tab === 'desativado' ? 'right' : 'left');
    setHelpTabSwitched(true);
    setHelpTab(tab);
  }

  const [showRestrictHelp, setShowRestrictHelp] = useState(false);
  const [restrictHelpTab, setRestrictHelpTab] = useState<'ativado' | 'desativado'>('ativado');
  const [restrictHelpTabDir, setRestrictHelpTabDir] = useState<'left' | 'right'>('right');
  const [restrictHelpTabSwitched, setRestrictHelpTabSwitched] = useState(false);

  function openRestrictHelp() {
    setRestrictHelpTab('ativado');
    setRestrictHelpTabSwitched(false);
    setShowRestrictHelp(true);
  }

  function switchRestrictHelpTab(tab: 'ativado' | 'desativado') {
    setRestrictHelpTabDir(tab === 'desativado' ? 'right' : 'left');
    setRestrictHelpTabSwitched(true);
    setRestrictHelpTab(tab);
  }

  const [showPlanningHelp, setShowPlanningHelp] = useState(false);
  const [planningHelpTab, setPlanningHelpTab] = useState<'início do mês' | 'final do mês'>('início do mês');
  const [planningHelpTabDir, setPlanningHelpTabDir] = useState<'left' | 'right'>('right');
  const [planningHelpTabSwitched, setPlanningHelpTabSwitched] = useState(false);

  function openPlanningHelp() {
    setPlanningHelpTab('início do mês');
    setPlanningHelpTabSwitched(false);
    setShowPlanningHelp(true);
  }

  function switchPlanningHelpTab(tab: 'início do mês' | 'final do mês') {
    setPlanningHelpTabDir(tab === 'final do mês' ? 'right' : 'left');
    setPlanningHelpTabSwitched(true);
    setPlanningHelpTab(tab);
  }

  function toggleNote(id: string) {
    setOpenNoteIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  const workdays = getWorkdays(year, month);

  function updateItem(id: string, changes: Partial<DemandItem>) {
    onDemandChange(demandItems.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  }
  function removeItem(id: string) {
    onDemandChange(demandItems.filter((item) => item.id !== id));
  }
  function addItem() {
    onDemandChange([...demandItems, newItem(demandItems.length)]);
  }

  // ── CSV template download ─────────────────────────────────────────────────
  function downloadTemplate() {
    const header = 'cliente,tipo,quantidade,pilots_preferenciais,prioridade,nota';
    const ex1 = `Loja Exemplo,${PRODUCTION_TYPES[0]},4,${pilots[0]?.name ?? 'PilotA'},alta,`;
    const ex2 = `Cliente Beta,${PRODUCTION_TYPES[1]},2,${pilots[0]?.name ?? 'PilotA'};${pilots[1]?.name ?? 'PilotB'},,palavra-chave aqui`;
    downloadFile([header, ex1, ex2].join('\n'), 'modelo_demanda.csv', 'text/csv');
  }

  // ── CSV import ────────────────────────────────────────────────────────────
  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!fileInputRef.current) return;
    fileInputRef.current.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = (ev.target?.result as string) ?? '';
        const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
        if (lines.length < 2) throw new Error('O arquivo precisa ter pelo menos uma linha de dados além do cabeçalho.');

        const sep = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';

        const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase());
        const colCliente = headers.indexOf('cliente');
        const colTipo = headers.indexOf('tipo');
        const colQtd = headers.indexOf('quantidade');
        const colPilots = headers.indexOf('pilots_preferenciais');
        const colSemana = headers.indexOf('prioridade');
        const colNota = headers.indexOf('nota');

        if (colCliente === -1 || colTipo === -1 || colQtd === -1) {
          throw new Error('Colunas obrigatórias não encontradas. O CSV precisa ter: cliente, tipo, quantidade.');
        }

        const newItems: DemandItem[] = [];
        for (let i = 1; i < lines.length; i++) {
          const cols = parseCSVLine(lines[i], sep);
          const client = cols[colCliente]?.trim() ?? '';
          const typeRaw = cols[colTipo]?.trim() ?? '';
          const qtyRaw = cols[colQtd]?.trim() ?? '';

          const type = parseProductionType(typeRaw);
          if (!type) throw new Error(`Linha ${i + 1}: tipo "${typeRaw}" não reconhecido.`);

          const quantity = parseInt(qtyRaw, 10);
          if (isNaN(quantity) || quantity < 1) throw new Error(`Linha ${i + 1}: quantidade inválida "${qtyRaw}".`);

          let preferredPilotIds: string[] = [];
          if (colPilots !== -1 && cols[colPilots]) {
            const names = cols[colPilots].split(';').map((n) => n.trim()).filter(Boolean);
            preferredPilotIds = names
              .map((name) => pilots.find((p) => p.name.toLowerCase() === name.toLowerCase())?.id)
              .filter((id): id is string => id !== undefined)
              .slice(0, MAX_PILOTS);
          }

          let priority: Priority | null = null;
          if (colSemana !== -1 && cols[colSemana]) {
            const pInfo = cols[colSemana].trim() as Priority;
            if (PRIORITY_OPTIONS.includes(pInfo)) {
              priority = pInfo;
            }
          }

          const note = colNota !== -1 ? (cols[colNota]?.trim() ?? '') : '';

          newItems.push({
            id: crypto.randomUUID(),
            client,
            type,
            quantity,
            remainingQty: quantity,
            upPerUnit: calcUP(type, 1),
            originalIndex: demandItems.length + newItems.length + i,
            preferredPilotIds,
            priority,
            note,
          });
        }

        setCsvError(null);
        onDemandChange([...demandItems, ...newItems]);
      } catch (err) {
        setCsvError(err instanceof Error ? err.message : 'Erro ao processar o CSV.');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  return (
    <div className="flex gap-6">
      {/* Painel lateral — Configurações Opcionais (lado esquerdo) */}
      <div className="w-80 flex-shrink-0">
        <div className="sticky top-6">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4">
              <span className="text-sm font-semibold text-slate-700">Configurações Opcionais</span>
            </div>

            <div className="border-t border-slate-200 px-5 py-4 flex flex-col gap-3">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Opções de distribuição <span className="normal-case font-normal text-slate-400">(pode ser mais de 1)</span></p>

              {/* Checkbox — Manter tipos juntos por cliente */}
              <div className={`flex items-start gap-2 rounded-lg border p-3 transition-colors ${distributeOptions.groupByClientAndType ? 'border-blue-300 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                <input
                  type="checkbox"
                  checked={distributeOptions.groupByClientAndType ?? false}
                  onChange={(e) => onOptionsChange({ ...distributeOptions, groupByClientAndType: e.target.checked, groupByClient: false })}
                  className="w-4 h-4 accent-blue-600 mt-0.5 flex-shrink-0 cursor-pointer"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-medium text-slate-700">Manter tipos de produção juntos por cliente</p>
                    <button
                      type="button"
                      onClick={() => openGroupHelp()}
                      className="w-5 h-5 rounded-full border-2 border-slate-400 hover:border-blue-500 bg-white hover:bg-blue-50 text-slate-500 hover:text-blue-600 text-xs font-bold flex items-center justify-center flex-shrink-0 transition-colors"
                      title="Ver exemplo"
                    >?</button>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5"><br />Tenta fazer todas as produções de um cliente em um dia, ao invez de repartir por mais dias.</p>
                </div>
              </div>

              {/* Modal de exemplo — Apple style */}
              {showGroupHelp && createPortal(
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center p-6"
                  style={{ backgroundColor: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(10px)' }}
                  onClick={() => setShowGroupHelp(false)}
                >
                  <style>{`
                      @keyframes slideFromRight {
                        from { transform: translateX(56px); opacity: 0; }
                        to   { transform: translateX(0);    opacity: 1; }
                      }
                      @keyframes slideFromLeft {
                        from { transform: translateX(-56px); opacity: 0; }
                        to   { transform: translateX(0);     opacity: 1; }
                      }
                      .help-slide-right { animation: slideFromRight 0.28s cubic-bezier(0.25,0.46,0.45,0.94); }
                      .help-slide-left  { animation: slideFromLeft  0.28s cubic-bezier(0.25,0.46,0.45,0.94); }
                    `}</style>

                  <div
                    className="bg-white rounded-3xl flex flex-col"
                    style={{ width: '1024px', height: '489.75px', maxWidth: 'calc(100vw - 48px)', maxHeight: 'calc(100vh - 48px)', boxShadow: '0 40px 100px rgba(0,0,0,0.28)' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between px-7 pt-6 pb-4 flex-shrink-0">
                      <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Exemplo</p>
                      <button
                        onClick={() => setShowGroupHelp(false)}
                        className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors text-sm font-bold"
                      >×</button>
                    </div>

                    {/* Segmented control — Apple style */}
                    <div className="flex justify-center px-7 pb-5 flex-shrink-0">
                      <div className="inline-flex bg-slate-100 rounded-xl p-1 gap-1">
                        <button
                          type="button"
                          onClick={() => switchHelpTab('ativado')}
                          className={`px-8 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${helpTab === 'ativado'
                            ? 'bg-white text-slate-800 shadow-sm'
                            : 'text-slate-500 hover:text-slate-700'
                            }`}
                        >
                          Ativado
                        </button>
                        <button
                          type="button"
                          onClick={() => switchHelpTab('desativado')}
                          className={`px-8 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${helpTab === 'desativado'
                            ? 'bg-white text-slate-800 shadow-sm'
                            : 'text-slate-500 hover:text-slate-700'
                            }`}
                        >
                          Desativado
                        </button>
                      </div>
                    </div>

                    {/* Image area — animated on tab switch */}
                    <div className="flex-1 overflow-y-auto px-7 pb-7" style={{ overflowX: 'hidden' }}>
                      <div
                        key={helpTab}
                        className={`rounded-2xl overflow-hidden border border-slate-100 ${helpTabSwitched ? (helpTabDir === 'right' ? 'help-slide-right' : 'help-slide-left') : ''}`}
                        style={{ boxShadow: '0 4px 24px rgba(0,0,0,0.08)' }}
                      >
                        {helpTab === 'ativado' ? (
                          <img src="/help/group-ativado.PNG" alt="Ativado" className="w-full block" />
                        ) : (
                          <img src="/help/group-desativado.PNG" alt="Desativado" className="w-full block" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>,
                document.body
              )}

              {/* Checkbox — Priorizar planejamentos */}
              <div className="border-t border-slate-100 pt-3">
                <div className={`flex items-start gap-2 rounded-lg border p-3 transition-colors ${distributeOptions.prioritizePlanning ? 'border-blue-300 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <input
                    type="checkbox"
                    checked={distributeOptions.prioritizePlanning ?? false}
                    onChange={(e) => onOptionsChange({ ...distributeOptions, prioritizePlanning: e.target.checked })}
                    className="w-4 h-4 accent-blue-600 mt-0.5 flex-shrink-0 cursor-pointer"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-medium text-slate-700">Priorizar planejamentos no mês</p>
                      <button
                        type="button"
                        onClick={() => openPlanningHelp()}
                        className="w-5 h-5 rounded-full border-2 border-slate-400 hover:border-blue-500 bg-white hover:bg-blue-50 text-slate-500 hover:text-blue-600 text-xs font-bold flex items-center justify-center flex-shrink-0 transition-colors"
                        title="Ver exemplo"
                      >?</button>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      <br />Planejamentos ficam separados das produções no calendário.
                      <br />- Ordem: Planejar blogpost → Planejar categoria → Planejar descrição de produto.
                    </p>
                    {distributeOptions.prioritizePlanning && (
                      <div className="mt-2.5">
                        <p className="text-xs text-slate-500 font-medium mb-1.5">Posição no mês</p>
                        <div className="inline-flex bg-slate-200/70 rounded-xl p-1 gap-1">
                          <button
                            type="button"
                            onClick={() => onOptionsChange({ ...distributeOptions, planningPosition: 'inicio' })}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 ${(distributeOptions.planningPosition ?? 'inicio') === 'inicio'
                              ? 'bg-white text-slate-800 shadow-sm'
                              : 'text-slate-500 hover:text-slate-700'
                              }`}
                          >
                            Início do mês
                          </button>
                          <button
                            type="button"
                            onClick={() => onOptionsChange({ ...distributeOptions, planningPosition: 'final' })}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 ${distributeOptions.planningPosition === 'final'
                              ? 'bg-white text-slate-800 shadow-sm'
                              : 'text-slate-500 hover:text-slate-700'
                              }`}
                          >
                            Final do mês
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Modal de exemplo — Priorizar planejamentos */}
                {showPlanningHelp && createPortal(
                  <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-6"
                    style={{ backgroundColor: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(10px)' }}
                    onClick={() => setShowPlanningHelp(false)}
                  >
                    <style>{`
                        @keyframes slideFromRight3 {
                          from { transform: translateX(56px); opacity: 0; }
                          to   { transform: translateX(0);    opacity: 1; }
                        }
                        @keyframes slideFromLeft3 {
                          from { transform: translateX(-56px); opacity: 0; }
                          to   { transform: translateX(0);     opacity: 1; }
                        }
                        .planning-slide-right { animation: slideFromRight3 0.28s cubic-bezier(0.25,0.46,0.45,0.94); }
                        .planning-slide-left  { animation: slideFromLeft3  0.28s cubic-bezier(0.25,0.46,0.45,0.94); }
                      `}</style>

                    <div
                      className="bg-white rounded-3xl flex flex-col"
                      style={{ width: '1024px', height: '489.75px', maxWidth: 'calc(100vw - 48px)', maxHeight: 'calc(100vh - 48px)', boxShadow: '0 40px 100px rgba(0,0,0,0.28)' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between px-7 pt-6 pb-4 flex-shrink-0">
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Exemplo</p>
                        <button
                          onClick={() => setShowPlanningHelp(false)}
                          className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors text-sm font-bold"
                        >×</button>
                      </div>

                      <div className="flex justify-center px-7 pb-5 flex-shrink-0">
                        <div className="inline-flex bg-slate-100 rounded-xl p-1 gap-1">
                          <button
                            type="button"
                            onClick={() => switchPlanningHelpTab('início do mês')}
                            className={`px-8 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${planningHelpTab === 'início do mês' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                          >início do mês</button>
                          <button
                            type="button"
                            onClick={() => switchPlanningHelpTab('final do mês')}
                            className={`px-8 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${planningHelpTab === 'final do mês' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                          >final do mês</button>
                        </div>
                      </div>

                      <div className="flex-1 overflow-y-auto px-7 pb-7" style={{ overflowX: 'hidden' }}>
                        <div
                          key={planningHelpTab}
                          className={`rounded-2xl overflow-hidden border border-slate-100 ${planningHelpTabSwitched ? (planningHelpTabDir === 'right' ? 'planning-slide-right' : 'planning-slide-left') : ''}`}
                          style={{ boxShadow: '0 4px 24px rgba(0,0,0,0.08)' }}
                        >
                          {planningHelpTab === 'início do mês'
                            ? <img src="/help/planning-ativado.PNG" alt="inicio do mes" className="w-full block" />
                            : <img src="/help/planning-desativado.PNG" alt="fim do mes" className="w-full block" />
                          }
                        </div>
                      </div>
                    </div>
                  </div>,
                  document.body
                )}
              </div>

              {/* Checkbox — Bloquear demandas livres */}
              <div className="border-t border-slate-100 pt-3">
                <div className={`flex items-start gap-2 rounded-lg border p-3 transition-colors ${distributeOptions.restrictFreeToLowWindow ? 'border-blue-300 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <input
                    type="checkbox"
                    checked={distributeOptions.restrictFreeToLowWindow ?? false}
                    onChange={(e) => onOptionsChange({ ...distributeOptions, restrictFreeToLowWindow: e.target.checked })}
                    className="w-4 h-4 accent-blue-600 mt-0.5 flex-shrink-0 cursor-pointer"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-medium text-slate-700">Bloquear "demandas livres" na semana de prioridade alta</p>
                      <button
                        type="button"
                        onClick={() => openRestrictHelp()}
                        className="w-5 h-5 rounded-full border-2 border-slate-400 hover:border-blue-500 bg-white hover:bg-blue-50 text-slate-500 hover:text-blue-600 text-xs font-bold flex items-center justify-center flex-shrink-0 transition-colors"
                        title="Ver exemplo"
                      >?</button>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      <br /> <li> Demandas livres não preenchem espaços vazios na janela de prioridade alta. </li>
                    </p>
                  </div>
                </div>

                {/* Aviso inline — opção sem efeito */}
                {(() => {
                  if (!distributeOptions.restrictFreeToLowWindow || demandItems.length === 0) return null;
                  const allAlta = demandItems.every(i => i.priority === 'alta');
                  const allLivre = demandItems.every(i => !i.priority);
                  if (!allAlta && !allLivre) return null;
                  const msg = allAlta
                    ? 'Todos os itens são Alta. Esta opção não terá efeito.'
                    : 'Nenhum item com prioridade Alta — esta opção não terá efeito.';
                  return (
                    <div className="mt-2 flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      <span className="text-amber-500 text-sm flex-shrink-0 mt-0.5">⚠</span>
                      <p className="text-xs text-amber-700">{msg}</p>
                    </div>
                  );
                })()}

                {/* Modal de exemplo — Bloquear demandas livres */}
                {showRestrictHelp && createPortal(
                  <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-6"
                    style={{ backgroundColor: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(10px)' }}
                    onClick={() => setShowRestrictHelp(false)}
                  >
                    <style>{`
                        @keyframes slideFromRight2 {
                          from { transform: translateX(56px); opacity: 0; }
                          to   { transform: translateX(0);    opacity: 1; }
                        }
                        @keyframes slideFromLeft2 {
                          from { transform: translateX(-56px); opacity: 0; }
                          to   { transform: translateX(0);     opacity: 1; }
                        }
                        .restrict-slide-right { animation: slideFromRight2 0.28s cubic-bezier(0.25,0.46,0.45,0.94); }
                        .restrict-slide-left  { animation: slideFromLeft2  0.28s cubic-bezier(0.25,0.46,0.45,0.94); }
                      `}</style>

                    <div
                      className="bg-white rounded-3xl flex flex-col"
                      style={{ width: '1024px', height: '489.75px', maxWidth: 'calc(100vw - 48px)', maxHeight: 'calc(100vh - 48px)', boxShadow: '0 40px 100px rgba(0,0,0,0.28)' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {/* Header */}
                      <div className="flex items-center justify-between px-7 pt-6 pb-4 flex-shrink-0">
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Exemplo</p>
                        <button
                          onClick={() => setShowRestrictHelp(false)}
                          className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors text-sm font-bold"
                        >×</button>
                      </div>

                      {/* Segmented control */}
                      <div className="flex justify-center px-7 pb-5 flex-shrink-0">
                        <div className="inline-flex bg-slate-100 rounded-xl p-1 gap-1">
                          <button
                            type="button"
                            onClick={() => switchRestrictHelpTab('ativado')}
                            className={`px-8 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${restrictHelpTab === 'ativado'
                              ? 'bg-white text-slate-800 shadow-sm'
                              : 'text-slate-500 hover:text-slate-700'
                              }`}
                          >
                            Ativado
                          </button>
                          <button
                            type="button"
                            onClick={() => switchRestrictHelpTab('desativado')}
                            className={`px-8 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${restrictHelpTab === 'desativado'
                              ? 'bg-white text-slate-800 shadow-sm'
                              : 'text-slate-500 hover:text-slate-700'
                              }`}
                          >
                            Desativado
                          </button>
                        </div>
                      </div>

                      {/* Image area */}
                      <div className="flex-1 overflow-y-auto px-7 pb-7" style={{ overflowX: 'hidden' }}>
                        <div
                          key={restrictHelpTab}
                          className={`rounded-2xl overflow-hidden border border-slate-100 ${restrictHelpTabSwitched ? (restrictHelpTabDir === 'right' ? 'restrict-slide-right' : 'restrict-slide-left') : ''}`}
                          style={{ boxShadow: '0 4px 24px rgba(0,0,0,0.08)' }}
                        >
                          {restrictHelpTab === 'ativado' ? (
                            <img src="/help/restrict-ativado.png" alt="Ativado" className="w-full block" />
                          ) : (
                            <img src="/help/restrict-desativado.PNG" alt="Desativado" className="w-full block" />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>,
                  document.body
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <h2 className="text-2xl font-semibold text-slate-800 mb-1">Entrada de demanda</h2>
        <p className="text-slate-500 mb-6">
          {MONTH_NAMES[month]} {year} · {pilots.length} Pilot{pilots.length !== 1 ? 's' : ''} · {workdays.length} dias úteis
        </p>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-visible mb-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="text-left px-3 py-3 font-semibold text-slate-600 rounded-tl-xl">Cliente</th>
                <th className="text-left px-3 py-3 font-semibold text-slate-600">Tipo de produção</th>
                <th className="text-right px-3 py-3 font-semibold text-slate-600">Qtd.</th>
                <th className="text-right px-3 py-3 font-semibold text-slate-600">UP</th>
                <th className="text-left px-3 py-3 font-semibold text-slate-600">Pilots preferenciais</th>
                <th className="text-left px-3 py-3 font-semibold text-slate-600">Prioridade</th>
                <th className="px-3 py-3 font-semibold text-slate-600 text-center" title="Nota para o Pilot">📝</th>
                <th className="px-3 py-3 rounded-tr-xl" />
              </tr>
            </thead>
            <tbody>
              {demandItems.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center text-slate-400 py-8">
                    Nenhum item adicionado. Clique em "Adicionar linha" ou importe um CSV.
                  </td>
                </tr>
              )}
              {demandItems.map((item, idx) => {
                const hasNote = !!item.note?.trim();
                const noteOpen = openNoteIds.has(item.id);
                return (
                  <>
                    <tr key={item.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={item.client}
                          onChange={(e) => updateItem(item.id, { client: e.target.value })}
                          placeholder="Cliente..."
                          className="w-full border border-slate-200 rounded px-2 py-1 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={item.type}
                          onChange={(e) => updateItem(item.id, { type: e.target.value as ProductionType })}
                          className="w-full border border-slate-200 rounded px-2 py-1 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          {DEMAND_TYPES.map((t) => (
                            <option key={t} value={t}>{PRODUCTION_LABELS[t]}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={1}
                          value={item.quantity}
                          onChange={(e) => updateItem(item.id, { quantity: Math.max(1, Number(e.target.value)) })}
                          className="w-16 text-right border border-slate-200 rounded px-2 py-1 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700 font-medium whitespace-nowrap">
                        {calcUP(item.type, item.quantity).toFixed(2)}
                      </td>
                      <td className="px-3 py-2 min-w-[160px]">
                        <PilotMultiSelect
                          pilots={pilots}
                          selectedIds={item.preferredPilotIds ?? []}
                          onChange={(ids) => updateItem(item.id, { preferredPilotIds: ids })}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={item.priority || ''}
                          onChange={(e) => updateItem(item.id, { priority: (e.target.value as Priority) || null })}
                          className="w-full border border-slate-200 rounded px-2 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                        >
                          <option value="">Livre</option>
                          {PRIORITY_OPTIONS.map((p) => (
                            <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2 text-center">
                        <button
                          onClick={() => toggleNote(item.id)}
                          title={hasNote ? 'Ver/editar nota' : 'Adicionar nota'}
                          className={`text-base transition-all rounded px-1 ${hasNote ? 'text-amber-500 hover:text-amber-600' : 'text-slate-300 hover:text-amber-400'}`}
                        >
                          📝
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        <button
                          onClick={() => removeItem(item.id)}
                          className="text-slate-400 hover:text-red-500 transition-colors"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                    {noteOpen && (
                      <tr key={`note-${item.id}`} className={idx % 2 === 0 ? 'bg-amber-50/60' : 'bg-amber-50/40'}>
                        <td colSpan={8} className="px-4 py-2">
                          <div className="flex items-start gap-2">
                            <span className="text-amber-500 mt-1.5 text-sm flex-shrink-0">📝</span>
                            <textarea
                              value={item.note ?? ''}
                              onChange={(e) => updateItem(item.id, { note: e.target.value })}
                              placeholder="Nota para o Pilot: palavra-chave, FAQs, referências..."
                              rows={2}
                              className="flex-1 border border-amber-200 rounded-lg px-3 py-1.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400 bg-white resize-none"
                            />
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Action buttons row */}
        <div className="flex gap-3 mb-2">
          <button
            onClick={addItem}
            className="flex-1 border-2 border-dashed border-slate-300 hover:border-blue-400 text-slate-500 hover:text-blue-600 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            + Adicionar linha
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 border-2 border-dashed border-emerald-300 hover:border-emerald-400 text-emerald-600 hover:text-emerald-700 px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            ⬆ Importar CSV
          </button>
          <button
            onClick={downloadTemplate}
            className="flex items-center gap-2 text-slate-400 hover:text-blue-600 px-3 py-2 rounded-lg text-xs font-medium transition-colors border border-transparent hover:border-slate-200"
            title="Baixar modelo CSV"
          >
            ↓ Modelo CSV
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>

        {/* CSV error message */}
        {csvError && (
          <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm flex items-start gap-2">
            <span className="mt-0.5">⚠</span>
            <span>{csvError}</span>
            <button onClick={() => setCsvError(null)} className="ml-auto text-red-400 hover:text-red-600">✕</button>
          </div>
        )}

        {/* CSV format hint */}
        <p className="text-xs text-slate-400 mb-4">
          Formato CSV: <code className="bg-slate-100 px-1 rounded">cliente, tipo, quantidade, pilots_preferenciais, prioridade, nota</code> — prioridade: <code className="bg-slate-100 px-1 rounded">alta</code> ou vazio
        </p>

        <div className="flex justify-between">
          <button
            onClick={onBack}
            className="text-slate-600 hover:text-slate-800 px-6 py-3 rounded-lg font-medium border border-slate-300 hover:border-slate-400 transition-colors"
          >
            ← Voltar
          </button>
          <button
            onClick={onGenerate}
            disabled={demandItems.length === 0}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white px-8 py-3 rounded-lg font-medium text-base transition-colors"
          >
            Gerar planejamento →
          </button>
        </div>
      </div>
    </div>
  );
}

/** Parse a single CSV line respecting quoted fields. */
function parseCSVLine(line: string, sep: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === sep && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}
