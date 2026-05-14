import type { ProductionType } from '../types';

/**
 * Constante divisora para cada tipo de produção.
 * UP = quantidade / constante
 */
export const UP_CONSTANTS: Record<ProductionType, number> = {
  blogpost_produce: 1.5,
  category_produce: 1.67,
  product_description_produce: 1.79,
  serp_produce: 135.0,
  blogpost_plan: 5.73,
  category_plan: 9.28,
  product_description_plan: 9.28,
  tarefas: Infinity,
  ajuste_post: Infinity,
  ajuste_cat: Infinity,
  ajuste_serp: Infinity,
  revisar_blogpost: 4.06,
  revisar_categoria: 6.19,
  revisar_descricao_produto: 8.76,
  revisao_atualizar_blogpost: 4.07,
  revisao_atualizar_categoria: 6.19,
};

export const PRODUCTION_LABELS: Record<ProductionType, string> = {
  blogpost_produce: 'Produzir blogpost',
  category_produce: 'Produzir categoria',
  product_description_produce: 'Produzir descrição de produto',
  serp_produce: 'Produzir SERP',
  blogpost_plan: 'Planejar blogpost',
  category_plan: 'Planejar categoria',
  product_description_plan: 'Planejar descrição de produto',
  tarefas: 'Tarefas',
  ajuste_post: 'Ajuste Post',
  ajuste_cat: 'Ajuste Categoria',
  ajuste_serp: 'Ajuste SERP',
  revisar_blogpost: 'Revisar blogpost',
  revisar_categoria: 'Revisar categoria',
  revisar_descricao_produto: 'Revisar descrição de produto',
  revisao_atualizar_blogpost: 'Revisão Atualizar Blog Post',
  revisao_atualizar_categoria: 'Revisão Atualizar Categoria',
};

export const PRODUCTION_TYPES = Object.keys(UP_CONSTANTS) as ProductionType[];

/** Tipos disponíveis na entrada de demanda (excluí tipos sem peso UP — apenas via +Add manual) */
export const DEMAND_TYPES = PRODUCTION_TYPES.filter(
  t => UP_CONSTANTS[t] !== Infinity
);

export function calcUP(type: ProductionType, quantity: number): number {
  return quantity / UP_CONSTANTS[type];
}
