import type { DemandItem, Pilot, PilotSchedule, DistributionResult, AllocationItem, Priority } from '../types';
import { UP_CONSTANTS } from '../constants/productions';
import { getWorkdays } from './dates';

const TOLERANCE = 0.05;

/**
 * Returns the valid day index bounds [startDay, endDay] for a given priority level.
 *  alta  → first two calendar weeks (workdays 0–9)
 *  baixa → remainder of the month (workdays 10+) [used internally for Round 2 fallback]
 */
function getPriorityBounds(priority: Priority | 'baixa', numWorkdays: number): [number, number] {
  const maxD = numWorkdays - 1;
  switch (priority) {
    case 'alta':  return [0, Math.min(9, maxD)];
    case 'baixa': return [Math.min(10, maxD), maxD];
    default:      return [0, maxD];
  }
}

/** Allocates a single item unit (quantity = 1). */
function allocate(
  schedules: PilotSchedule[],
  pilotIdx: number,
  dayIdx: number,
  item: DemandItem,
  up: number,
  pilotAllocated: number[],
  missedDirectional = false
) {
  const alloc: AllocationItem = {
    demandId: item.id,
    client: item.client,
    type: item.type,
    quantity: 1,
    up,
    priority: item.priority,
    missedDirectional: missedDirectional || undefined,
    note: item.note || undefined,
  };
  schedules[pilotIdx].days[dayIdx].items.push(alloc);
  schedules[pilotIdx].days[dayIdx].totalUP += up;
  pilotAllocated[pilotIdx] += up;
}

/**
 * Pre-assigns items that have MULTIPLE preferred pilots to a single pilot each,
 * distributing proportionally based on each pilot's targetUP.
 */
function assignMultiPilotItems(items: DemandItem[], pilots: Pilot[]): DemandItem[] {
  type GroupData = {
    pilotIndices: number[];
    count: number[];
    itemIndices: number[];
  };
  const groups = new Map<string, GroupData>();

  items.forEach((item, idx) => {
    const prefIds = item.preferredPilotIds ?? [];
    if (prefIds.length <= 1) return;

    const sortedIds = [...prefIds].sort();
    const pilotIndices = sortedIds
      .map(id => pilots.findIndex(p => p.id === id))
      .filter(i => i >= 0);
    if (pilotIndices.length <= 1) return;

    const key = sortedIds.join('|');
    if (!groups.has(key)) {
      groups.set(key, { pilotIndices, count: new Array(pilotIndices.length).fill(0), itemIndices: [] });
    }
    groups.get(key)!.itemIndices.push(idx);
  });

  if (groups.size === 0) return items;

  const result = [...items];

  groups.forEach(({ pilotIndices, count, itemIndices }) => {
    const totalTarget = pilotIndices.reduce((s, i) => s + pilots[i].targetUP, 0);

    itemIndices.forEach(idx => {
      const item = items[idx];
      const totalAssigned = count.reduce((s, a) => s + a, 0) || 1e-10;

      let bestJ = 0;
      let bestDebt = -Infinity;
      for (let j = 0; j < pilotIndices.length; j++) {
        const proportion = pilots[pilotIndices[j]].targetUP / totalTarget;
        const debt = proportion - count[j] / totalAssigned;
        if (debt > bestDebt) { bestDebt = debt; bestJ = j; }
      }

      count[bestJ]++;
      result[idx] = { ...item, preferredPilotIds: [pilots[pilotIndices[bestJ]].id] };
    });
  });

  return result;
}

/**
 * Deterministic weighted round-robin by client.
 * Keeps each client's internal item order intact and interleaves clients
 * proportionally to their remaining item counts.
 */
function interleaveByClient(items: DemandItem[]): DemandItem[] {
  if (items.length <= 1) return items;

  const clientOrder: string[] = [];
  const buckets = new Map<string, DemandItem[]>();

  for (const item of items) {
    if (!buckets.has(item.client)) {
      buckets.set(item.client, []);
      clientOrder.push(item.client);
    }
    buckets.get(item.client)!.push(item);
  }

  const result: DemandItem[] = [];
  let remaining = items.length;

  while (remaining > 0) {
    const activeClients = clientOrder
      .filter((client) => (buckets.get(client)?.length ?? 0) > 0)
      .sort((a, b) => {
        const remainingA = buckets.get(a)!.length;
        const remainingB = buckets.get(b)!.length;
        if (remainingA !== remainingB) return remainingB - remainingA;
        return clientOrder.indexOf(a) - clientOrder.indexOf(b);
      });

    for (const client of activeClients) {
      const queue = buckets.get(client);
      if (!queue || queue.length === 0) continue;
      result.push(queue.shift()!);
      remaining--;
    }
  }

  return result;
}

/**
 * Distributes unitized demand items across pilots (V7 Algorithm)
 *
 * Changes vs V6:
 *  - Mudança 1: allHigh check → if 100% of items are 'alta', treat all as 'livre'
 *  - Mudança 2: use pilot.maxUP as daily ceiling (replaces targetUP + MAX_DAILY_OVERAGE)
 *  - Mudança 7: Round 3 fallback — Alta items that didn't fit in weeks 1-2 displace
 *               Baixa items from weeks 3-4 (marked displacedByHighPriority: true)
 *
 * Round order:
 *  Round 1 — Alta in window (days 0–9)
 *  Round 2 — Free/Livre items fill remaining space (respects pilotFreeStart when restrictFreeToLowWindow)
 *  Round 3 — Alta fallback: altaOverflow → days 10+; may displace Free/Livre on those days to fit Alta
 *  Round 4 — Reallocate displaced Free/Livre units from Round 3 across workdays; when restrictFreeToLowWindow
 *            is on (and the rule applies), skips days d < pilotFreeStart[pIdx] per pilot like Round 2
 */
export interface DistributeOptions {
  /** Quando true, agrupa todos os itens do mesmo cliente juntos em vez de intercalar */
  groupByClient?: boolean;
  /** Quando true, agrupa por cliente E tipo de produção (ex: todos os blogs da Embeleze juntos, depois todos os cats) */
  groupByClientAndType?: boolean;
  /**
   * Quando true, demandas Livres só são alocadas a partir do último dia em que cada pilot recebeu itens Alta
   * (pilotFreeStart). A mesma regra vale no Round 2 (preenchimento inicial de Livre) e no Round 4
   * (realocação automática de Livre deslocado no Round 3). Com a opção desligada, ou quando todas as
   * demandas são Alta, pilotFreeStart permanece 0 e o comportamento é inalterado.
   */
  restrictFreeToLowWindow?: boolean;
  /** Quando true, planejamentos têm distribuição separada das produções */
  prioritizePlanning?: boolean;
  /** Define onde os planejamentos ficam: 'inicio' = primeiros dias (padrão), 'final' = últimos dias */
  planningPosition?: 'inicio' | 'final';
}

/** Agrupa itens por cliente (todos os itens do cliente A antes de passar para B) */
function groupItemsByClient(items: DemandItem[]): DemandItem[] {
  const clientOrder: string[] = [];
  const buckets = new Map<string, DemandItem[]>();
  for (const item of items) {
    if (!buckets.has(item.client)) {
      buckets.set(item.client, []);
      clientOrder.push(item.client);
    }
    buckets.get(item.client)!.push(item);
  }
  const result: DemandItem[] = [];
  for (const client of clientOrder) result.push(...buckets.get(client)!);
  return result;
}

/**
 * Agrupa itens por cliente+tipo com regra de alternância entre clientes (Opção A do spec).
 *
 * Cada combinação (cliente, tipo) forma um bloco. Os blocos são ordenados de forma
 * greedy para alternar entre clientes sempre que possível, evitando que o Pilot
 * fique o dia inteiro com produções do mesmo cliente (fadiga).
 *
 * Prioridade de próximo bloco:
 *   1. Mesmo tipo, cliente diferente
 *   2. Tipo diferente, cliente diferente
 *   3. Qualquer cliente diferente
 *   4. Tipo diferente, mesmo cliente (último recurso)
 */
function groupItemsByClientAndType(items: DemandItem[]): DemandItem[] {
  if (items.length <= 1) return items;

  // Monta blocos preservando ordem de primeira aparição
  const SEP = '\x00';
  const blockKeyOrder: string[] = [];
  const blockMap = new Map<string, DemandItem[]>();

  for (const item of items) {
    const key = `${item.client}${SEP}${item.type}`;
    if (!blockMap.has(key)) {
      blockMap.set(key, []);
      blockKeyOrder.push(key);
    }
    blockMap.get(key)!.push(item);
  }

  if (blockMap.size <= 1) {
    const result: DemandItem[] = [];
    for (const k of blockKeyOrder) result.push(...blockMap.get(k)!);
    return result;
  }

  // Ordenação greedy dos blocos com alternância entre clientes
  const remaining = new Set(blockKeyOrder);
  const ordered: string[] = [];
  let lastClient = '';
  let lastType = '';

  while (remaining.size > 0) {
    const pool = [...remaining];

    // Prioridade 1: mesmo tipo, cliente diferente
    let pick = pool.find(k => {
      const [c, t] = k.split(SEP);
      return t === lastType && c !== lastClient;
    });

    // Prioridade 2: tipo diferente, cliente diferente
    if (!pick) pick = pool.find(k => {
      const [c, t] = k.split(SEP);
      return c !== lastClient && t !== lastType;
    });

    // Prioridade 3: qualquer cliente diferente
    if (!pick) pick = pool.find(k => k.split(SEP)[0] !== lastClient);

    // Prioridade 4: tipo diferente, mesmo cliente (último recurso)
    if (!pick) pick = pool.find(k => k.split(SEP)[1] !== lastType);

    // Fallback: primeiro restante
    if (!pick) pick = pool[0];

    ordered.push(pick!);
    remaining.delete(pick!);
    [lastClient, lastType] = pick!.split(SEP);
  }

  const result: DemandItem[] = [];
  for (const key of ordered) result.push(...blockMap.get(key)!);
  return result;
}

/**
 * Força dos planejamentos — quanto menor o número, mais cedo o tipo aparece na fila.
 * Tipos não listados aqui são considerados produções (sem prioridade de planejamento).
 */
const PLANNING_STRENGTH: Partial<Record<string, number>> = {
  blogpost_plan: 0,
  category_plan: 1,
  product_description_plan: 2,
};

/**
 * Separa itens em planejamentos e produções, aplica o orderFn em cada sub-fila
 * e concatena: [planejamentos ordenados] + [produções ordenadas].
 * Dentro dos planejamentos, ordena por força (blogpost_plan → category_plan → product_description_plan).
 */
function applyWithPlanningPriority(
  items: DemandItem[],
  orderFn: (items: DemandItem[]) => DemandItem[]
): DemandItem[] {
  const planning = [...items.filter(i => i.type in PLANNING_STRENGTH)]
    .sort((a, b) => (PLANNING_STRENGTH[a.type] ?? 99) - (PLANNING_STRENGTH[b.type] ?? 99));
  const nonPlanning = items.filter(i => !(i.type in PLANNING_STRENGTH));
  return [...orderFn(planning), ...orderFn(nonPlanning)];
}

export function distribute(
  demandItems: DemandItem[],
  pilots: Pilot[],
  year: number,
  month: number,
  options?: DistributeOptions
): DistributionResult {
  const { groupByClient = false, groupByClientAndType = false, restrictFreeToLowWindow = false, prioritizePlanning = false, planningPosition = 'inicio' } = options ?? {};
  const workdays = getWorkdays(year, month);
  const numWorkdays = workdays.length;
  const numPilots = pilots.length;

  const schedules: PilotSchedule[] = pilots.map((pilot) => ({
    pilot,
    days: workdays.map((date) => ({ date, items: [], totalUP: 0 })),
  }));

  const pilotCapacities = pilots.map((p) => p.maxUP * numWorkdays);
  const totalCapacityUP = pilotCapacities.reduce((s, c) => s + c, 0);

  // 1. Expand demands into quantity=1 blocks
  const expandedItems: DemandItem[] = [];
  demandItems.forEach((baseItem) => {
    const qty = Math.round(baseItem.quantity);
    for (let i = 0; i < qty; i++) {
      expandedItems.push({
        ...baseItem,
        originalIndex: baseItem.originalIndex,
        quantity: 1,
        upPerUnit: 1 / UP_CONSTANTS[baseItem.type],
      });
    }
  });

  const totalDemandUP = expandedItems.reduce((sum, item) => sum + item.upPerUnit, 0);
  const directionalStats = { requested: 0, obeyed: 0, overflowed: 0 };
  const unassignedItems: AllocationItem[] = [];

  if (expandedItems.length === 0 || numPilots === 0 || numWorkdays === 0) {
    return {
      schedules, totalDemandUP: 0, totalCapacityUP, allocatedUP: 0,
      coveragePercent: 0, workdays, status: 'idle', diffUP: totalCapacityUP,
      directionalStats, unassignedItems, idlePilots: [],
    };
  }

  const pilotAllocated = new Array(numPilots).fill(0);

  const dailyClientsArray = pilots.map(() =>
    workdays.map(() => new Set<string>())
  );

  // Separate directed (alta) and free items
  let directedItems = expandedItems
    .filter(i => i.priority === 'alta')
    .sort((a, b) => a.originalIndex - b.originalIndex);
  let freeItems = expandedItems
    .filter(i => !i.priority)
    .sort((a, b) => a.originalIndex - b.originalIndex);

  // Mudança 1: if ALL items from this engineer are 'alta', treat them all as 'livre'
  const hasAltaItems = expandedItems.some(item => item.priority === 'alta');
  const allItemsAreAlta =
    expandedItems.length > 0 && expandedItems.every(item => item.priority === 'alta');
  if (allItemsAreAlta) {
    freeItems = [...directedItems, ...freeItems].sort((a, b) => a.originalIndex - b.originalIndex);
    directedItems = [];
  }

  // Pre-assign multi-pilot items proportionally
  directedItems = assignMultiPilotItems(directedItems, pilots);
  freeItems = assignMultiPilotItems(freeItems, pilots);

  // Ordenação dos pools: define orderFn base e aplica (com ou sem prioridade de planejamento)
  const orderFn = groupByClientAndType
    ? groupItemsByClientAndType
    : groupByClient
      ? groupItemsByClient
      : interleaveByClient;

  if (prioritizePlanning) {
    directedItems = applyWithPlanningPriority(directedItems, orderFn);
    freeItems = applyWithPlanningPriority(freeItems, orderFn);
  } else {
    directedItems = orderFn(directedItems);
    freeItems = orderFn(freeItems);
  }

  directionalStats.requested = directedItems.length;

  /** Is this pilot an allowed destination for this item (respecting preferredPilotIds)? */
  function itemAllowedForPilot(item: DemandItem, pIdx: number): boolean {
    const prefIds = item.preferredPilotIds ?? [];
    if (prefIds.length === 0) return true;
    return prefIds.some(id => pilots[pIdx].id === id);
  }

  /** Try to place a single item on (pIdx, d). Returns true on success. */
  function tryPlaceItemOnPilotDay(
    item: DemandItem,
    pIdx: number,
    d: number,
    allowClientOverflow: boolean
  ): boolean {
    const dailyCap = pilots[pIdx].maxUP;
    const day = schedules[pIdx].days[d];
    const room = dailyCap - day.totalUP;
    if (item.upPerUnit > room + TOLERANCE) return false;
    if (!allowClientOverflow) {
      const cl = dailyClientsArray[pIdx][d];
      if (cl.size >= 3 && !cl.has(item.client)) return false;
    }
    allocate(schedules, pIdx, d, item, item.upPerUnit, pilotAllocated, false);
    dailyClientsArray[pIdx][d].add(item.client);
    return true;
  }

  /**
   * Fill pilot (pIdx) on day (d) by drawing items from the shared pool
   * until reaching maxUP or exhausting eligible items.
   * Respects preferredPilotIds. Applies 3-client limit first, then relaxes it.
   * Removes placed items from the pool in-place.
   */
  function fillPilotDay(pIdx: number, d: number, pool: DemandItem[]) {
    const dailyCap = pilots[pIdx].maxUP;
    for (const allowClientOverflow of [false, true]) {
      let i = 0;
      while (i < pool.length) {
        if (schedules[pIdx].days[d].totalUP >= dailyCap - TOLERANCE) return;
        const item = pool[i];
        if (!itemAllowedForPilot(item, pIdx)) { i++; continue; }
        if (tryPlaceItemOnPilotDay(item, pIdx, d, allowClientOverflow)) {
          pool.splice(i, 1);
        } else {
          i++;
        }
      }
    }
  }

  // ── Round 1: Alta in window (days 0–9), sequential (day → pilot) ─────────
  let altaPool: DemandItem[] = [...directedItems];
  const altaBounds = getPriorityBounds('alta', numWorkdays);
  if (prioritizePlanning && directedItems.some(i => i.type in PLANNING_STRENGTH)) {
    const altaPlanPool = directedItems.filter(i => i.type in PLANNING_STRENGTH);
    const altaProdPool = directedItems.filter(i => !(i.type in PLANNING_STRENGTH));
    const altaPilotPlanDays: Set<number>[] = pilots.map(() => new Set<number>());
    // Planning sub-pass: only planning items on days 0-9
    for (let d = altaBounds[0]; d <= altaBounds[1]; d++) {
      for (let pIdx = 0; pIdx < numPilots; pIdx++) {
        const cnt = schedules[pIdx].days[d].items.length;
        fillPilotDay(pIdx, d, altaPlanPool);
        if (schedules[pIdx].days[d].items.length > cnt) altaPilotPlanDays[pIdx].add(d);
      }
    }
    // Production sub-pass: only on days that didn't receive planning items
    for (let d = altaBounds[0]; d <= altaBounds[1]; d++) {
      for (let pIdx = 0; pIdx < numPilots; pIdx++) {
        if (altaPilotPlanDays[pIdx].has(d)) continue;
        fillPilotDay(pIdx, d, altaProdPool);
      }
    }
    altaPool = [...altaPlanPool, ...altaProdPool];
  } else {
    for (let d = altaBounds[0]; d <= altaBounds[1]; d++) {
      for (let pIdx = 0; pIdx < numPilots; pIdx++) {
        fillPilotDay(pIdx, d, altaPool);
      }
    }
  }
  directionalStats.obeyed = directionalStats.requested - altaPool.length;
  directionalStats.overflowed = altaPool.length;
  const altaOverflow: DemandItem[] = [...altaPool];

  // ── Round 2: Free items fill available days, sequential (day → pilot) ──────
  // Se restrictFreeToLowWindow, calcula dinamicamente por pilot o primeiro dia livre:
  // é o dia seguinte ao último dia em que o pilot recebeu algum item Alta.
  // Garante que nenhum dia terá Alta + Livre misturados.
  // Só restringe se: checkbox ativo + existem itens Alta + não é o caso allHigh.
  const pilotFreeStart: number[] = new Array(numPilots).fill(0);
  if (restrictFreeToLowWindow && hasAltaItems && !allItemsAreAlta) {
    for (let pIdx = 0; pIdx < numPilots; pIdx++) {
      for (let d = numWorkdays - 1; d >= 0; d--) {
        if (schedules[pIdx].days[d].items.some(item => item.priority === 'alta')) {
          // Começa no próprio último dia de Alta: se sobrar capacidade, Livre preenche ali mesmo
          pilotFreeStart[pIdx] = d;
          break;
        }
      }
    }
  }

  if (prioritizePlanning && freeItems.some(i => i.type in PLANNING_STRENGTH)) {
    const freePlanPool = freeItems.filter(i => i.type in PLANNING_STRENGTH);
    const freeProdPool = freeItems.filter(i => !(i.type in PLANNING_STRENGTH));

    if (planningPosition === 'final') {
      // ── Modo "Final do mês": produções primeiro, planejamentos nos últimos dias ──
      // Pass 1: produções preenchem os dias do início
      for (let d = 0; d < numWorkdays; d++) {
        for (let pIdx = 0; pIdx < numPilots; pIdx++) {
          if (d < pilotFreeStart[pIdx]) continue;
          fillPilotDay(pIdx, d, freeProdPool);
        }
      }
      // Pass 2: planejamentos preenchem capacidade restante de trás para frente
      for (let d = numWorkdays - 1; d >= 0; d--) {
        for (let pIdx = 0; pIdx < numPilots; pIdx++) {
          if (d < pilotFreeStart[pIdx]) continue;
          fillPilotDay(pIdx, d, freePlanPool);
        }
      }
    } else {
      // ── Modo "Início do mês" (padrão): planejamentos primeiro, produções depois ──
      const freePilotPlanDays: Set<number>[] = pilots.map(() => new Set<number>());
      // Pass 1: planejamentos nos primeiros dias disponíveis
      for (let d = 0; d < numWorkdays; d++) {
        for (let pIdx = 0; pIdx < numPilots; pIdx++) {
          if (d < pilotFreeStart[pIdx]) continue;
          const cnt = schedules[pIdx].days[d].items.length;
          fillPilotDay(pIdx, d, freePlanPool);
          if (schedules[pIdx].days[d].items.length > cnt) freePilotPlanDays[pIdx].add(d);
        }
      }
      // Pass 2: produções nos dias sem planejamentos
      for (let d = 0; d < numWorkdays; d++) {
        for (let pIdx = 0; pIdx < numPilots; pIdx++) {
          if (d < pilotFreeStart[pIdx]) continue;
          if (freePilotPlanDays[pIdx].has(d)) continue;
          fillPilotDay(pIdx, d, freeProdPool);
        }
      }
    }

    for (const item of [...freePlanPool, ...freeProdPool]) {
      unassignedItems.push({
        demandId: item.id,
        client: item.client,
        type: item.type,
        quantity: 1,
        up: item.upPerUnit,
        note: item.note || undefined,
      });
    }
  } else {
    const freePool: DemandItem[] = [...freeItems];
    for (let d = 0; d < numWorkdays; d++) {
      for (let pIdx = 0; pIdx < numPilots; pIdx++) {
        if (d < pilotFreeStart[pIdx]) continue;
        fillPilotDay(pIdx, d, freePool);
      }
    }
    for (const item of freePool) {
      unassignedItems.push({
        demandId: item.id,
        client: item.client,
        type: item.type,
        quantity: 1,
        up: item.upPerUnit,
        note: item.note || undefined,
      });
    }
  }

  // ── Round 3 (Mudança 7): Alta fallback — try days 10+ ────────────────────
  const displacedPool: AllocationItem[] = [];
  if (altaOverflow.length > 0) {
    const fallbackStart = getPriorityBounds('baixa', numWorkdays)[0];
    const fallbackEnd = numWorkdays - 1;

    for (const altaItem of altaOverflow) {
      const upPerUnit = altaItem.upPerUnit;

      const preferredIdxList: number[] = (altaItem.preferredPilotIds ?? [])
        .map((id) => pilots.findIndex((p) => p.id === id))
        .filter((idx) => idx >= 0);
      const candidates =
        preferredIdxList.length > 0 ? preferredIdxList : pilots.map((_, i) => i);

      let placed = false;

      for (const p of candidates) {
        if (placed) break;
        const dailyCap = pilots[p].maxUP;

        for (let d = fallbackStart; d <= fallbackEnd; d++) {
          const day = schedules[p].days[d];
          const room = dailyCap - day.totalUP;

          if (room >= upPerUnit - TOLERANCE) {
            // Slot has room — place directly
            allocate(schedules, p, d, altaItem, upPerUnit, pilotAllocated, false);
            dailyClientsArray[p][d].add(altaItem.client);
            placed = true;
            break;
          }

          // No room — try to displace a free/livre item to make space.
          // Só desloca se o item Alta couber após a remoção (evita ultrapassar maxUP).
          const displaceIdx = day.items.findIndex(it => {
            if (it.priority || it.displacedByHighPriority) return false;
            const roomAfter = dailyCap - day.totalUP + it.up;
            return roomAfter >= upPerUnit - TOLERANCE;
          });
          if (displaceIdx !== -1) {
            const displaced = day.items[displaceIdx];
            // Remove displaced item from day
            day.items.splice(displaceIdx, 1);
            day.totalUP -= displaced.up;
            pilotAllocated[p] -= displaced.up;

            // Keep displaced items in a pool to try automatic reallocation in Round 4
            displacedPool.push(displaced);

            // Place alta item in freed slot
            allocate(schedules, p, d, altaItem, upPerUnit, pilotAllocated, false);
            dailyClientsArray[p][d].add(altaItem.client);
            placed = true;
            break;
          }
        }
      }

      if (!placed) {
        // Still couldn't place — add to unassigned
        unassignedItems.push({
          demandId: altaItem.id,
          client: altaItem.client,
          type: altaItem.type,
          quantity: 1,
          up: upPerUnit,
          missedDirectional: true,
          note: altaItem.note || undefined,
        });
      }
    }
  }

  // ── Round 4: realocar Livre deslocado no Round 3; se restrictFreeToLowWindow, respeita pilotFreeStart ──
  if (displacedPool.length > 0) {
    const displacedDemandPool: DemandItem[] = displacedPool.map((item, idx) => ({
      id: item.demandId || `displaced-${idx}`,
      client: item.client,
      type: item.type,
      quantity: 1,
      remainingQty: 1,
      upPerUnit: item.up,
      originalIndex: Number.MAX_SAFE_INTEGER - displacedPool.length + idx,
      note: item.note || '',
    }));

    for (let d = 0; d < numWorkdays; d++) {
      for (let pIdx = 0; pIdx < numPilots; pIdx++) {
        if (d < pilotFreeStart[pIdx]) continue;
        fillPilotDay(pIdx, d, displacedDemandPool);
      }
    }

    // Anything still left stays as displaced-by-high-priority unassigned
    for (const item of displacedDemandPool) {
      unassignedItems.push({
        demandId: item.id,
        client: item.client,
        type: item.type,
        quantity: 1,
        up: item.upPerUnit,
        displacedByHighPriority: true,
        note: item.note || undefined,
      });
    }
  }

  // Change 5: Count empty days per pilot for actionable alerts
  const idlePilots = [];
  for (let i = 0; i < numPilots; i++) {
    if (pilotAllocated[i] < pilotCapacities[i] - TOLERANCE) {
      const emptyDays = schedules[i].days.filter(d => d.totalUP < TOLERANCE).length;
      idlePilots.push({
        name: pilots[i].name,
        planned: pilotAllocated[i],
        target: pilotCapacities[i],
        emptyDays,
      });
    }
  }

  const allocatedTotal = pilotAllocated.reduce((a, b) => a + b, 0);
  const diff = totalCapacityUP - totalDemandUP;
  const status: DistributionResult['status'] =
    Math.abs(diff) <= TOLERANCE ? 'balanced' : diff > 0 ? 'idle' : 'excess';

  return {
    schedules, totalDemandUP, totalCapacityUP,
    allocatedUP: allocatedTotal,
    coveragePercent: totalDemandUP > 0 ? (allocatedTotal / totalDemandUP) * 100 : 100,
    workdays, status, diffUP: Math.abs(diff),
    directionalStats, unassignedItems, idlePilots,
  };
}
