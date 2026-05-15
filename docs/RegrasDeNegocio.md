# Regras de Negócio — Motor de Planejamento Mensal (liveSEO)

> **Gerado em:** 2026-05-14
> **Revisão:** be5a371 (último commit disponível)
> **Cobertura:** TypeScript + React (SPA) · Vite · Algoritmo V7

---

## Índice

1. [Resumo Executivo](#resumo-executivo)
2. [Glossário](#glossário)
3. [Atores e Permissões](#atores-e-permissões)
4. [Casos de Uso](#casos-de-uso)
5. [Regras de Negócio](#regras-de-negócio)
6. [Máquinas de Estado](#máquinas-de-estado)
7. [Políticas e Restrições](#políticas-e-restrições)
8. [Cenários BDD](#cenários-bdd)
9. [Lacunas e Inconsistências](#lacunas-e-inconsistências)

---

## Resumo Executivo

O **Motor de Planejamento Mensal** é uma SPA (Single Page Application) usada pelo **Engenheiro** da liveSEO para distribuir automaticamente a demanda de produção de conteúdo entre os **Pilots** (redatores) do esquadrão, gerando um calendário de tarefas diárias para o mês inteiro.

O problema de negócio que resolve é a alocação manual de centenas de unidades de produção — blogposts, categorias, descrições de produto, SERPs, revisões e planejamentos — para múltiplos redatores com capacidades diferentes, respeitando prioridades de clientes, preferências de atribuição e o teto de trabalho diário de cada Pilot. O resultado final é exportado como um arquivo Excel (.xlsx) entregue individualmente a cada Pilot para acompanhamento diário.

---

## Glossário

| Termo | Definição | Referências no Código |
|-------|-----------|----------------------|
| **UP (Unidade de Produção)** | Métrica de peso de trabalho. Calculado como `quantidade ÷ constante_do_tipo`. Representa o custo relativo de cada entrega. | `src/constants/productions.ts:L7-24`, `src/utils/algorithm.ts:L319` |
| **Pilot** | Redator/produtor de conteúdo que recebe o planejamento e executa as tarefas diárias. | `src/types/index.ts:L44-53` |
| **Engenheiro** | Usuário que opera o Motor: configura o time, lança a demanda e ajusta o planejamento gerado. | `business_rules.md:L1` |
| **DemandItem** | Pedido de produção de um cliente: define o tipo de conteúdo, quantidade, Pilots preferidos e prioridade. | `src/types/index.ts:L28-41` |
| **AllocationItem** | Unidade alocada (quantidade = 1) no calendário de um Pilot em um dia específico. | `src/types/index.ts:L55-69` |
| **PilotSchedule** | Calendário completo de um Pilot para o mês: todos os dias com suas alocações. | `src/types/index.ts:L77-80` |
| **DistributionResult** | Resultado da execução do algoritmo: schedules, estatísticas e itens não-alocados. | `src/types/index.ts:L92-108` |
| **Spillover** | Redirecionamento de um item para um Pilot que não estava na lista de preferidos, por falta de capacidade. | `src/types/index.ts:L82-90` |
| **Missed Directional** | Item de prioridade Alta que não coube em nenhuma janela de tempo e foi parar nos não-alocados. | `src/types/index.ts:L65`, `src/utils/algorithm.ts:L614` |
| **Displaced by High Priority** | Item Livre deslocado do calendário por um item Alta durante o Round 3 do algoritmo. | `src/types/index.ts:L68`, `src/utils/algorithm.ts:L596` |
| **Dia Útil** | Segunda a sexta-feira. Sábados, domingos e feriados excluídos (feriados ignorados no MVP). | `src/utils/dates.ts:L1-18` |
| **Janela Alta** | Primeiros 10 dias úteis do mês (índices 0–9). Período reservado a itens de prioridade Alta. | `src/utils/algorithm.ts:L14-16` |
| **Janela Baixa/Livre** | Dias úteis restantes (índice 10+). Itens sem prioridade e fallback de Alta. | `src/utils/algorithm.ts:L17` |
| **Excess Mode** | Regime de saturação sistêmica: a demanda total supera a capacidade total do esquadrão. | `src/utils/algorithm.ts:L676-678` |
| **Idle Mode** | Regime de ociosidade: a capacidade total supera a demanda. | `src/utils/algorithm.ts:L676-678` |
| **Balanced** | Estado ideal: demanda ≈ capacidade (diferença ≤ 0,05 UP). | `src/utils/algorithm.ts:L5`, `L676` |

---

## Atores e Permissões

| Ator | Responsabilidades | Permissões | Arquivos/Linhas |
|------|-------------------|------------|-----------------|
| **Engenheiro** | Configura mês/ano, monta o time de Pilots, lança a demanda (manual ou CSV), executa o algoritmo, ajusta alocações manualmente e exporta o Excel. | Acesso total à aplicação: configurar, importar, gerar, editar, exportar, imprimir. | `src/App.tsx:L26-154` |
| **Pilot** | Recebe o arquivo Excel exportado, acompanha sua agenda diária e atualiza o status de cada tarefa (A produzir → Produzido, Atrasado, etc.). | Edição dos dropdowns de Status na planilha Excel. Não acessa a SPA. | `src/utils/exportExcel.ts:L35-45` |
| **Motor de Planejamento** | Processa a demanda e gera as alocações automaticamente via algoritmo V7. | Leitura de demanda + pilots; escrita dos schedules. | `src/utils/algorithm.ts:L290-687` |

```mermaid
graph TD
  Eng([Engenheiro]) --> UC1[Configurar mês e Pilots]
  Eng --> UC2[Importar/lançar demanda]
  Eng --> UC3[Gerar planejamento automático]
  Eng --> UC4[Ajustar alocações manualmente]
  Eng --> UC5[Trocar produções não-alocadas]
  Eng --> UC6[Exportar Excel]
  Eng --> UC7[Imprimir calendário]
  Motor([Motor de Planejamento]) --> UC3
  Pilot([Pilot]) --> UC8[Atualizar status das tarefas no Excel]
```

---

## Casos de Uso

### UC-001 — Configurar Período e Equipe

| Campo | Valor |
|-------|-------|
| **Atores** | Engenheiro |
| **Pré-condições** | Aplicação carregada no navegador |
| **Fluxo Principal** | 1. Selecionar mês e ano do planejamento. 2. Adicionar Pilots pelo nome. 3. Definir minUP/dia e maxUP/dia para cada Pilot. 4. Clicar em "Continuar → Demanda". |
| **Fluxos Alternativos** | A1: Pilot com maxUP < minUP → campo destacado em vermelho, botão desabilitado. A2: Sem Pilots → botão desabilitado. |
| **Pós-condições** | Time configurado com pelo menos 1 Pilot válido; etapa 2 liberada. |
| **Regras Aplicadas** | RB-001, RB-019, RB-020 |
| **Referências** | `src/components/StepConfig.tsx:L28-206` |

---

### UC-002 — Lançar Demanda (Manual ou CSV)

| Campo | Valor |
|-------|-------|
| **Atores** | Engenheiro |
| **Pré-condições** | UC-001 concluído (ao menos 1 Pilot válido) |
| **Fluxo Principal** | 1. Adicionar linhas manualmente (cliente, tipo, quantidade, Pilots preferenciais, prioridade, nota). 2. OU importar arquivo CSV com o formato padrão. 3. Configurar opções de distribuição (agrupamento, priorização de planejamentos, bloqueio de livres). 4. Clicar em "Gerar planejamento →". |
| **Fluxos Alternativos** | A1: CSV com colunas obrigatórias ausentes → erro exibido, nenhum item importado. A2: Tipo de produção não reconhecido → erro na linha específica. A3: Quantidade < 1 → erro na linha. A4: Nome de Pilot preferencial não encontrado → ignorado silenciosamente. |
| **Pós-condições** | Lista de demanda validada; algoritmo de distribuição executado; calendário gerado. |
| **Regras Aplicadas** | RB-005, RB-009, RB-018, RB-022, RB-029 |
| **Referências** | `src/components/StepDemand.tsx:L215-294` |

---

### UC-003 — Gerar Planejamento Automático

| Campo | Valor |
|-------|-------|
| **Atores** | Engenheiro, Motor de Planejamento |
| **Pré-condições** | Ao menos 1 item de demanda; ao menos 1 Pilot; período configurado |
| **Fluxo Principal** | 1. Motor expande cada demanda em unidades individuais (quantity = 1). 2. Separa itens em pool Alta e pool Livre. 3. Round 1: aloca itens Alta nos dias 0–9. 4. Round 2: itens Livres preenchem capacidade restante. 5. Round 3: Alta que não coube em 0–9 tenta dias 10+, deslocando Livres. 6. Round 4: tenta realocar itens deslocados pelo Round 3. 7. Retorna schedules, estatísticas e não-alocados. |
| **Fluxos Alternativos** | A1: Todos itens são Alta → tratar todos como Livre (exceção allHigh). A2: Demanda > capacidade → Excess Mode. A3: Capacidade > demanda → Idle Mode com simulador. |
| **Pós-condições** | Calendário mensal visível; alertas de não-alocados, ociosidade e excesso exibidos. |
| **Regras Aplicadas** | RB-001 a RB-017, RB-023, RB-026 |
| **Referências** | `src/utils/algorithm.ts:L290-687` |

---

### UC-004 — Ajustar Alocações Manualmente

| Campo | Valor |
|-------|-------|
| **Atores** | Engenheiro |
| **Pré-condições** | Planejamento gerado (etapa 3) |
| **Fluxo Principal** | 1. Clicar em um item na grade → modal de edição (cliente, tipo, quantidade, nota). 2. OU arrastar item entre dias/pilots. 3. OU trocar dias inteiros de um Pilot. 4. OU trocar produção não-alocada com produção alocada (modal Swap). |
| **Fluxos Alternativos** | A1: Excluir item pelo modal → item removido, totalUP do dia recalculado. |
| **Pós-condições** | Schedules locais atualizados; estatísticas recalculadas. |
| **Regras Aplicadas** | RB-004 (teto não re-validado na edição manual — comportamento intencional: Engineer tem autonomia total) |
| **Referências** | `src/components/StepPlanning.tsx:L105-295` |

---

### UC-005 — Exportar Planilha Excel

| Campo | Valor |
|-------|-------|
| **Atores** | Engenheiro |
| **Pré-condições** | Ao menos 1 item alocado no calendário |
| **Fluxo Principal** | 1. Clicar em "↓ Baixar Planilha (.xlsx)". 2. Motor gera workbook com: aba "Mensal" (blocos por semana/dia, dropdowns de status, formatação condicional por pilot), aba "Listas" (oculta, validações), aba "_Demanda" (snapshot da demanda original, oculta). 3. Arquivo salvo como `Planejamento_Mensal_{Mês}_{Ano}.xlsx`. |
| **Fluxos Alternativos** | A1: Nenhum item alocado → alert de bloqueio. |
| **Pós-condições** | Arquivo .xlsx disponível para distribuição aos Pilots. |
| **Regras Aplicadas** | RB-024, RB-025 |
| **Referências** | `src/utils/exportExcel.ts:L483-526`, `src/components/StepPlanning.tsx:L297-323` |

---

### UC-006 — Trocar Produções Não-Alocadas

| Campo | Valor |
|-------|-------|
| **Atores** | Engenheiro |
| **Pré-condições** | Existem itens na lista de não-alocados |
| **Fluxo Principal** | 1. Clicar em "↔ Trocar" em um item não-alocado. 2. Selecionar grupo cedente (já alocado). 3. Definir quantidade a trocar. 4. Confirmar: item entrante entra no calendário no lugar do cedente; cedente vai para não-alocados. |
| **Pós-condições** | Calendário atualizado; lista de não-alocados atualizada; toast de confirmação exibido. |
| **Regras Aplicadas** | RB-004 (teto não re-validado na troca — comportamento intencional) |
| **Referências** | `src/components/StepPlanning.tsx:L196-265` |

---

## Regras de Negócio

| ID | Status | Descrição | Onde Aplicada | Invariantes/Validações | Erros/Avisos | Arquivos/Linhas |
|----|--------|-----------|---------------|------------------------|--------------|-----------------|
| RB-001 | ✅ | O planejamento opera **estritamente em dias úteis** (segunda a sexta-feira). Sábados e domingos recebem carga nula. | UC-001, UC-003 | `date.getDay() !== 0 && !== 6` | — | `src/utils/dates.ts:L5-18` |
| RB-002 | ✅ | **Feriados não são considerados** no cálculo de dias úteis neste MVP. O calendário trata todos os dias seg–sex como úteis. | UC-003 | Comentário explícito no código | — | `src/utils/dates.ts:L2-4` |
| RB-003 | ✅ | **Capacidade mensal de um Pilot** = `targetUP × número de dias úteis do mês`. Usada para cálculos de cobertura e status. | UC-003 | `pilotCapacities[i] = p.maxUP * numWorkdays` (capacidade real usa maxUP) | — | `src/utils/algorithm.ts:L307` |
| RB-004 | ✅ | **Teto diário rígido (maxUP)**: o sistema não aloca mais do que `maxUP` UPs para um Pilot em um único dia durante a distribuição automática. Tolerância: ±0,05. Edições manuais pós-geração não revalidam este teto — o Engineer tem autonomia total sobre ajustes manuais. | UC-003 | `item.upPerUnit > room + TOLERANCE` → bloqueia alocação automática | — | `src/utils/algorithm.ts:L396-397` |
| RB-005 | ✅ | **Cálculo de UP**: `UP = quantidade ÷ constante_do_tipo`. Cada tipo de produção possui uma constante divisora fixa definida na tabela `UP_CONSTANTS`. | UC-002, UC-003 | Constante > 0 para todos os tipos com peso | — | `src/constants/productions.ts:L7-24` |
| RB-006 | ✅ | **Prioridade Alta** = item deve ser alocado dentro dos primeiros 10 dias úteis do mês (índices 0–9 no calendário de trabalho). | UC-003 (Round 1) | `case 'alta': return [0, Math.min(9, maxD)]` | Item não-alocado marcado como "Missed Directional" | `src/utils/algorithm.ts:L13-16` |
| RB-007 | ✅ | **Itens Livres (sem prioridade)** não possuem restrição temporal. Preenchem a capacidade restante após o Round 1 (Alta). | UC-003 (Round 2) | Itens com `priority === null || undefined` | — | `src/utils/algorithm.ts:L348`, `L464-552` |
| RB-008 | ✅ | **Exceção allHigh**: se **100% dos itens** da demanda forem de prioridade Alta, o motor trata todos como Livres, eliminando a janela restrita. | UC-003 | `allItemsAreAlta = expandedItems.every(i => i.priority === 'alta')` | Aviso inline na UI: "Todos os itens são Alta. Esta opção não terá efeito." | `src/utils/algorithm.ts:L351-357` |
| RB-009 | ✅ | **Pilots preferenciais**: cada item de demanda aceita até **4 Pilots preferidos**. O motor tenta alocar no preferido 1; se esgotado, tenta o 2; e assim sucessivamente. | UC-002, UC-003 | `MAX_PILOTS = 4`, `selectedIds.length >= MAX_PILOTS → return` | — | `src/components/StepDemand.tsx:L22`, `L73` |
| RB-010 | ✅ | **Pré-atribuição proporcional** de itens com múltiplos Pilots preferidos: antes do Round 1, o motor divide esses itens entre os Pilots proporcionalmente ao `targetUP` de cada um. | UC-003 | Algoritmo de debt proporcional em `assignMultiPilotItems` | — | `src/utils/algorithm.ts:L50-100` |
| RB-011 | ✅ | **Spillover (Redirecionamento Global)**: se todos os Pilots preferidos estiverem sem capacidade, o motor busca no esquadrão inteiro o Pilot com maior ociosidade e aloca lá. O item recebe etiqueta visual laranja "↩ REDIRECIONADO". | UC-003 | `isSpillover = true` nas alocações fora da preferência | Alerta na tela de não-alocados | `src/utils/algorithm.ts:L380-385`, `src/types/index.ts:L62` |
| RB-012 | ✅ | **Limite de 3 clientes por dia por Pilot** (regra soft): em primeira passagem, o motor não coloca mais de 3 clientes diferentes no dia de um Pilot. Em segunda passagem, este limite é relaxado se houver capacidade. | UC-003 | `cl.size >= 3 && !cl.has(item.client) → return false` | — | `src/utils/algorithm.ts:L399-401` |
| RB-013 | ✅ | **Excess Mode**: quando a demanda total supera a capacidade total do esquadrão, o motor distribui igualitariamente até todos os Pilots atingirem seus limites máximos. O saldo não absorvido vai para a lista de não-alocados. | UC-003 | `diff < 0 → status = 'excess'` | Warning de excesso exibido na tela de planejamento | `src/utils/algorithm.ts:L677-678` |
| RB-014 | ✅ | **Round 3 — Alta Fallback**: itens Alta que não couberam nos dias 0–9 tentam ser alocados nos dias 10+. Se não houver espaço livre, o motor **desloca itens Livres** (sem prioridade) para abrir vaga ao item Alta. | UC-003 | Item deslocado removido do dia; item Alta inserido no lugar | Item deslocado vai ao pool do Round 4 | `src/utils/algorithm.ts:L554-626` |
| RB-015 | ✅ | **Round 4 — Realocar Deslocados**: itens Livres deslocados pelo Round 3 tentam ser realocados em qualquer dia/Pilot com capacidade disponível. Quando `restrictFreeToLowWindow` está ativo, aplica `pilotFreeStart[pIdx]` antes de tentar cada dia (`if (d < pilotFreeStart[pIdx]) continue`), alinhado ao comportamento do Round 2. `pilotFreeStart` fica zerado (sem restrição) quando o checkbox está desligado, quando todos os itens são Alta (`allHigh`) ou quando não há itens Alta. Itens que não couberem aparecem como não-alocados com flag `displacedByHighPriority = true`. | UC-003 | Gerado a partir de `displacedPool`; `pilotFreeStart` aplicado quando `restrictFreeToLowWindow && hasAltaItems && !allItemsAreAlta` | Alerta "Deslocado por Alta" na tela | `src/utils/algorithm.ts:L629-659` |
| RB-016 | ✅ | **Missed Directional**: item que não conseguiu ser alocado em nenhuma rodada vai para a lista de `unassignedItems` marcado como `missedDirectional = true`. O Engineer deve realocar manualmente. Exibido em laranja com ação "↔ Trocar". | UC-003, UC-006 | `unassignedItems.push({ ..., missedDirectional: true })` | "N produções fora da janela de prioridade — Engineer, realoque manualmente" | `src/utils/algorithm.ts:L612-624`, `src/components/StepPlanning.tsx:L659-669` |
| RB-017 | ✅ | **Limit de 3 itens Idle Pilot**: Pilots com capacidade planejada inferior à capacidade total geram alerta de "dias sem conteúdo" contendo o número de dias vazios, UPs planejadas e meta. | UC-003 | `pilotAllocated[i] < pilotCapacities[i] - TOLERANCE` | "Pilots com dias sem conteúdo — Engineer, busque produções para preencher!" | `src/utils/algorithm.ts:L662-673` |
| RB-018 | ✅ | **Quantidade mínima de demanda = 1**. O campo quantidade aceita apenas inteiros ≥ 1. | UC-002 | `Math.max(1, Number(...))` no onChange; `parseInt(...) < 1 → erro` no CSV | "quantidade inválida" | `src/components/StepDemand.tsx:L253`, `L712` |
| RB-019 | ✅ | **Pilot inválido** se qualquer um dos critérios: `minUP < 1`, `maxUP < 1`, ou `maxUP < minUP`. Pilots inválidos bloqueiam o avanço para a etapa de demanda. | UC-001 | `isInvalidPilot = p.minUP < MIN_UP || p.maxUP < MIN_UP || p.maxUP < p.minUP` | Campos em vermelho, botão "Continuar" desabilitado | `src/components/StepConfig.tsx:L59-60`, `L198` |
| RB-020 | ✅ | **Pelo menos 1 Pilot** deve estar cadastrado para avançar da etapa de configuração. | UC-001 | `pilots.length === 0 → button disabled` | — | `src/components/StepConfig.tsx:L198` |
| RB-021 | ✅ | **Ordem de priorização de planejamentos**: quando a opção "Priorizar planejamentos" está ativa, a ordem de execução dentro do pool de planejamentos é: `blogpost_plan (0)` → `category_plan (1)` → `product_description_plan (2)`. | UC-003 | `PLANNING_STRENGTH` record com índices 0, 1, 2 | — | `src/utils/algorithm.ts:L269-273` |
| RB-022 | ✅ | **Tipos sem peso UP** (`tarefas`, `ajuste_post`, `ajuste_cat`, `ajuste_serp`) não estão disponíveis no seletor de demanda padrão. São inseridos apenas manualmente via "Adicionar linha" na etapa 2. Não impactam métricas de capacidade. | UC-002 | `UP_CONSTANTS[type] === Infinity` → filtrado de `DEMAND_TYPES` | Exibidos como "sem peso" na legenda | `src/constants/productions.ts:L47-49`, `src/components/StepPlanning.tsx:L803-808` |
| RB-023 | ✅ | **Status do planejamento** (`status`): `balanced` se `|demanda − capacidade| ≤ 0,05`; `excess` se demanda > capacidade; `idle` se capacidade > demanda. | UC-003 | `Math.abs(diff) <= TOLERANCE ? 'balanced' : diff > 0 ? 'idle' : 'excess'` | Alertas visuais com ícones distintos | `src/utils/algorithm.ts:L677-678` |
| RB-024 | ✅ | **Planilha Excel exportada** inclui: dropdowns de status por tarefa (`Produzido`, `A produzir`, `Atrasado`, `Backlog`, `Terceiros`), formatação condicional por status e por Pilot (paleta de cores), e validação de lista para Tipo e Cliente. | UC-005 | `STATUS_LIST`, `dropdownStatus`, `applyStatusFormatting`, `applyPilotFormatting` | — | `src/utils/exportExcel.ts:L35-45`, `L132-141`, `L320-385` |
| RB-025 | ✅ | **Snapshot de demanda** salvo em aba oculta `_Demanda` do Excel exportado, com colunas: `cliente`, `tipo`, `quantidade`, `pilots_preferenciais`, `prioridade`, `nota`. Formato compatível com reimportação CSV. | UC-005 | `buildDemandSheet` sempre executada quando `demandItems && pilots` disponíveis | — | `src/utils/exportExcel.ts:L446-480` |
| RB-026 | ✅ | **Tolerância de ponto flutuante**: todas as comparações de capacidade usam `TOLERANCE = 0.05 UP` para evitar erros de arredondamento ao somar UPs decimais. | UC-003 | `item.upPerUnit > room + TOLERANCE` | — | `src/utils/algorithm.ts:L5` |
| RB-027 | ✅ | **Opção "Bloquear demandas livres na semana de prioridade alta"**: quando ativada, o Pilot só começa a receber itens Livres a partir do último dia em que recebeu um item Alta (`pilotFreeStart`). Aplica-se ao **Round 2** (alocação de Livres) e ao **Round 4** (realocação de Livres deslocados pelo Round 3). `pilotFreeStart` fica zerado (sem restrição) quando o checkbox está desligado, quando todos os itens são Alta (`allHigh`) ou quando não há itens Alta. Não tem efeito se todos os itens são Alta ou nenhum é Alta. | UC-003 | `restrictFreeToLowWindow && hasAltaItems && !allItemsAreAlta` | Aviso inline quando sem efeito | `src/utils/algorithm.ts:L470-480`, `L629-659`, `src/components/StepDemand.tsx:L556-570` |
| RB-028 | ✅ | **Opção "Priorizar planejamentos no mês"**: separa planejamentos das produções no calendário. Modo "início do mês" (padrão): planejamentos alocados primeiro. Modo "final do mês": produções alocadas primeiro, planejamentos preenchem o final de trás pra frente. | UC-003 | `prioritizePlanning`, `planningPosition: 'inicio' | 'final'` | — | `src/utils/algorithm.ts:L482-552` |
| RB-029 | ✅ | **Opção "Manter tipos de produção juntos por cliente"**: em vez de intercalar clientes (padrão), agrupa todos os itens de um mesmo cliente por tipo antes de passar para o próximo cliente. Estratégia greedy alterna clientes para evitar fadiga. | UC-003 | `groupByClientAndType`, `groupItemsByClientAndType` | — | `src/utils/algorithm.ts:L202-263` |

---

## Máquinas de Estado

### Status do Planejamento (`DistributionResult.status`)

```mermaid
stateDiagram-v2
  [*] --> Calculando : distribute() chamado
  Calculando --> balanced : |demanda - capacidade| ≤ 0.05 UP
  Calculando --> idle : capacidade > demanda + 0.05
  Calculando --> excess : demanda > capacidade + 0.05
  balanced --> [*] : planejamento equilibrado
  idle --> [*] : capacidade ociosa disponível
  excess --> [*] : itens não-alocados gerados
```

| Transição | Condição | Ação | Referência |
|-----------|----------|------|------------|
| → `balanced` | `Math.abs(diff) <= 0.05` | Alerta verde "Planejamento equilibrado" | `src/utils/algorithm.ts:L677` |
| → `idle` | `diff > 0.05` | Alerta azul com simulador "o que cabe" | `src/utils/algorithm.ts:L677` |
| → `excess` | `diff < -0.05` | Warning de excesso; itens em `unassignedItems` | `src/utils/algorithm.ts:L678` |

---

### Status de um Item Alocado (`AllocationItem`)

```mermaid
stateDiagram-v2
  [*] --> Normal : Alocado no Pilot preferencial, na janela correta
  Normal --> Spillover : Pilot preferencial esgotado → redirecionado a outro
  [*] --> MissedDirectional : Janela de prioridade esgotada → não alocado
  [*] --> DisplacedByHighPriority : Removido do calendário pelo Round 3 (Alta fallback)
```

| Estado | Flag | Cor Visual | Ação do Engineer |
|--------|------|------------|-----------------|
| Normal | — | Cor do tipo de produção | Nenhuma necessária |
| Spillover | `isSpillover: true` | Laranja "↩ REDIRECIONADO" | Verificar se aceito |
| MissedDirectional | `missedDirectional: true` | Laranja — lista de não-alocados | Realocar manualmente |
| DisplacedByHighPriority | `displacedByHighPriority: true` | Laranja "Deslocado por Alta" | Realocar se necessário |

---

### Status de Tarefa no Excel (Pilot)

```mermaid
stateDiagram-v2
  [*] --> A_Produzir : Item gerado pelo Motor
  A_Produzir --> Produzido : Pilot conclui a tarefa
  A_Produzir --> Atrasado : Prazo não cumprido
  A_Produzir --> Backlog : Tarefa postergada
  A_Produzir --> Terceiros : Realizado por terceiros (aspira/b20/multirao)
```

| Transição | Condição | Quem realiza | Referência |
|-----------|----------|--------------|------------|
| → `A produzir` | Gerado pelo Motor | Motor (exportação) | `src/utils/exportExcel.ts:L282` |
| → `Produzido` | Pilot conclui | Pilot (Excel) | `src/utils/exportExcel.ts:L36` |
| → `Atrasado` | Prazo não cumprido | Pilot (Excel) | `src/utils/exportExcel.ts:L38` |
| → `Backlog` | Tarefa postergada | Pilot (Excel) | `src/utils/exportExcel.ts:L39` |
| → `Terceiros` | Produção terceirizada | Pilot (Excel) | `src/utils/exportExcel.ts:L40` |

---

## Políticas e Restrições

| Política | Descrição | Valor/Regra | Referência |
|----------|-----------|-------------|------------|
| **Tolerância de arredondamento UP** | Margem para comparações de capacidade e balanço | 0,05 UP | `src/utils/algorithm.ts:L5` |
| **Janela Alta** | Dias reservados para itens de prioridade Alta | Dias úteis 0–9 (primeiros ~10 dias úteis) | `src/utils/algorithm.ts:L14-16` |
| **Janela Livre/Baixa** | Dias disponíveis para itens sem prioridade | Dias úteis 10+ | `src/utils/algorithm.ts:L17` |
| **Máximo de Pilots preferenciais por item** | Limite de seleção no seletor multi-pilot | 4 Pilots | `src/components/StepDemand.tsx:L22` |
| **Limite de clientes por dia por Pilot** | Máximo de clientes diferentes num mesmo dia (soft) | 3 clientes (relaxado na 2ª passagem) | `src/utils/algorithm.ts:L399` |
| **minUP global** | Valor mínimo aceitável para qualquer campo UP de Pilot | 1 UP | `src/components/StepConfig.tsx:L5` |
| **Constante divisora — blogpost_produce** | Peso de produção de blogpost | 1,5 (≈ 0,667 UP/un) | `src/constants/productions.ts:L8` |
| **Constante divisora — category_produce** | Peso de produção de categoria | 1,67 (≈ 0,599 UP/un) | `src/constants/productions.ts:L9` |
| **Constante divisora — product_description_produce** | Peso de produção de descrição de produto | 1,79 (≈ 0,559 UP/un) | `src/constants/productions.ts:L10` |
| **Constante divisora — serp_produce** | Peso de produção SERP | 135 (≈ 0,0074 UP/un) | `src/constants/productions.ts:L11` |
| **Constante divisora — blogpost_plan** | Peso de planejamento de blogpost | 5,73 (≈ 0,175 UP/un) | `src/constants/productions.ts:L12` |
| **Constante divisora — category_plan** | Peso de planejamento de categoria | 9,28 (≈ 0,108 UP/un) | `src/constants/productions.ts:L13` |
| **Constante divisora — revisar_blogpost** | Peso de revisão de blogpost | 4,06 (≈ 0,246 UP/un) | `src/constants/productions.ts:L19` |
| **Constante divisora — revisar_categoria** | Peso de revisão de categoria | 6,19 (≈ 0,162 UP/un) | `src/constants/productions.ts:L20` |
| **Constante divisora — revisar_descricao_produto** | Peso de revisão de descrição de produto | 8,76 (≈ 0,114 UP/un) | `src/constants/productions.ts:L21` |
| **Tipos sem peso** | Tarefas, ajustes (post/cat/SERP) — registrados, sem impacto em capacidade | `Infinity` | `src/constants/productions.ts:L16-18` |
| **Formato CSV de importação** | Colunas obrigatórias e opcionais | `cliente, tipo, quantidade [, pilots_preferenciais, prioridade, nota]`. Separador: `,` ou `;` | `src/components/StepDemand.tsx:L238-243` |
| **Formato de prioridade no CSV** | Valor aceito na coluna `prioridade` | `alta` (único valor válido) ou vazio (= Livre) | `src/components/StepDemand.tsx:L265-269` |
| **Semana Livre no calendário** | ~~Indicador visual nos últimos 5 dias úteis do mês~~ **Descontinuado** — remover `freeWeekStartIdx` da UI. | — | `src/components/StepPlanning.tsx:L79` |
| **Persistência** | Nenhuma infraestrutura de banco de dados | Totalmente stateless; estado vive apenas na sessão do navegador | `business_rules.md:L48` |

---

## Cenários BDD

### Distribuição com Prioridade Alta

```gherkin
Funcionalidade: Alocação de itens com prioridade Alta

  Cenário: Item Alta alocado dentro da janela correta
    Dado que o mês tem 22 dias úteis
    E existe 1 Pilot com maxUP = 6 UP/dia
    E existe 1 DemandItem com prioridade "alta" e 3 UP totais
    Quando o motor executa o planejamento
    Então o item deve ser alocado em um dos dias úteis 0 a 9
    E o item NÃO deve aparecer na lista de não-alocados

  Cenário: Janela Alta esgotada — item vira Missed Directional
    Dado que o mês tem 22 dias úteis
    E existe 1 Pilot com maxUP = 2 UP/dia
    E existem 25 UP totais com prioridade "alta"
    Quando o motor executa o planejamento
    Então os primeiros 20 UP (10 dias × 2 UP) são alocados nos dias 0–9
    E os 5 UP restantes tentam dias 10+ (Round 3)
    E os itens que ainda não couberem aparecem em "fora da janela de prioridade"
    E cada item não-alocado tem "missedDirectional = true"

  Cenário: Exceção allHigh — todos os itens são Alta
    Dado que todos os 50 itens da demanda têm prioridade "alta"
    Quando o motor executa o planejamento
    Então o motor trata todos os itens como "Livres"
    E não há restrição de janela temporal
    E a UI exibe aviso "Todos os itens são Alta. Esta opção não terá efeito."
```

---

### Distribuição com Múltiplos Pilots

```gherkin
Funcionalidade: Pilots preferenciais e Spillover

  Cenário: Item alocado no Pilot preferencial
    Dado que existem 3 Pilots: A, B e C
    E um DemandItem tem preferência pelo Pilot A
    E o Pilot A tem capacidade disponível
    Quando o motor executa o planejamento
    Então o item é alocado para o Pilot A
    E "isSpillover" é false

  Cenário: Spillover para Pilot não preferido
    Dado que existem 3 Pilots: A, B e C
    E um DemandItem tem preferência apenas pelo Pilot A
    E o Pilot A não tem mais capacidade no mês
    Quando o motor executa o planejamento
    Então o item é alocado para o Pilot com maior ociosidade (B ou C)
    E "isSpillover" é true
    E o item exibe etiqueta laranja "↩ REDIRECIONADO"

  Cenário: Pré-atribuição proporcional com 2 Pilots preferidos
    Dado que existem 2 Pilots: A (targetUP = 6) e B (targetUP = 3)
    E um DemandItem tem 9 unidades com preferência pelos Pilots A e B
    Quando o motor executa a pré-atribuição
    Então aproximadamente 6 unidades são destinadas ao Pilot A
    E aproximadamente 3 unidades são destinadas ao Pilot B
```

---

### Exportação Excel

```gherkin
Funcionalidade: Exportação do planejamento em planilha

  Cenário: Exportação bem-sucedida
    Dado que o planejamento foi gerado com pelo menos 1 item alocado
    Quando o Engineer clica em "↓ Baixar Planilha (.xlsx)"
    Então um arquivo "Planejamento_Mensal_{Mês}_{Ano}.xlsx" é gerado
    E a aba "Mensal" contém blocos por semana com dias úteis
    E cada linha de dado possui dropdown de Status com 5 opções
    E a aba "_Demanda" contém o snapshot da demanda original
    E a aba "Listas" está oculta e contém validações de tipo e cliente

  Cenário: Bloqueio de exportação sem itens
    Dado que o calendário não tem nenhum item alocado
    Quando o Engineer tenta exportar
    Então um alert é exibido: "Nenhum item alocado para exportar."
    E nenhum arquivo é gerado
```

---

## Lacunas e Inconsistências

| # | Tipo | Descrição | Impacto | Recomendação |
|---|------|-----------|---------|--------------|
| I-001 | 🔧 Tarefa | **Remover Semana Livre da UI**: o destaque visual dos últimos 5 dias úteis (`freeWeekStartIdx`) foi descontinuado. A lógica de redução de carga nunca foi implementada no algoritmo e não será. Remover o indicador visual e qualquer referência a "Semana Livre" da interface. | Baixo — apenas visual; sem impacto no algoritmo. | Remover `freeWeekStartIdx` de `StepPlanning.tsx` e limpar referências na documentação interna. |
| L-001 | Lacuna | **Ausência de persistência de sessão**: o estado completo (pilots, demanda, planejamento) vive apenas na memória do navegador. Recarregar a página ou fechar a aba apaga tudo. | Alto — risco de perda de trabalho; obriga o Engineer a refazer o processo do zero. | Implementar `localStorage` ou exportação/importação do estado em JSON para reutilização entre sessões. |
| L-002 | Lacuna | **Feriados não considerados**: a função `getWorkdays` trata todos os dias seg–sex como úteis, sem lista de feriados. O planejamento pode alocar tarefas em feriados nacionais ou estaduais. | Médio — Pilots teriam tarefas planejadas em dias em que não trabalham. | Integrar uma lista de feriados configurável por estado/região, ou permitir que o Engineer marque dias como "não-úteis" antes de gerar o planejamento. |
| L-003 | ✅ Comportamento intencional | **Teto diário não revalidado em edições manuais**: ao mover ou adicionar itens manualmente na etapa de planejamento, o sistema não revalida o `maxUP` do dia. O Engineer tem autonomia total sobre ajustes manuais pós-algoritmo. | — | Nenhuma ação necessária. |
| L-004 | Lacuna | **Sem autenticação ou controle de acesso**: qualquer pessoa com a URL da aplicação pode acessar e modificar o planejamento. | Baixo no contexto de uso interno; risco maior se publicada externamente. | Para uso interno em rede local ou intranet, aceitável. Para publicação pública, implementar autenticação básica. |
