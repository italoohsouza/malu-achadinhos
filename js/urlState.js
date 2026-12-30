/**
 * Shareable URL query parameter state management compatible with GitHub Pages.
 * Supports: ?categoria=beleza&tag=baratinho&busca=fones&loja=shopee&ordem=menor-preco
 */

import { normalizeToken } from './search.js';

export const ALLOWED_SORTS = new Set(['recentes', 'menor-preco', 'maior-desconto', 'populares']);
export const ALLOWED_STORES = new Set(['shopee', 'mercadolivre', 'outro']);

export function readFiltersFromSearch(searchString = '') {
  const params = new URLSearchParams(searchString || '');
  const categoriaRaw = String(params.get('categoria') || '').trim().toLowerCase();
  const tagRaw = normalizeToken(params.get('tag') || '');
  const buscaRaw = String(params.get('busca') || '').trim();
  const lojaRaw = String(params.get('loja') || '').trim().toLowerCase();
  const ordemRaw = String(params.get('ordem') || 'recentes').trim().toLowerCase();

  return {
    categoria: categoriaRaw && categoriaRaw !== 'all' ? categoriaRaw : '',
    tag: tagRaw,
    q: buscaRaw,
    loja: ALLOWED_STORES.has(lojaRaw) ? lojaRaw : '',
    ordem: ALLOWED_SORTS.has(ordemRaw) ? ordemRaw : 'recentes',
  };
}

export function buildSearchFromFilters(filters = {}) {
  const params = new URLSearchParams();
  if (filters.categoria) params.set('categoria', String(filters.categoria).trim().toLowerCase());
  if (filters.tag) params.set('tag', normalizeToken(filters.tag));
  if (filters.q && String(filters.q).trim()) params.set('busca', String(filters.q).trim());
  if (filters.loja && ALLOWED_STORES.has(String(filters.loja).toLowerCase())) {
    params.set('loja', String(filters.loja).toLowerCase());
  }
  if (filters.ordem && ALLOWED_SORTS.has(filters.ordem) && filters.ordem !== 'recentes') {
    params.set('ordem', filters.ordem);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function hasActiveFilters(filters = {}) {
  return Boolean(filters.categoria || filters.tag || (filters.q && filters.q.trim()) || filters.loja);
}
