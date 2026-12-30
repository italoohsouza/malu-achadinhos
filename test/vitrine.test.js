import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSearchSuggestions, normalizeText, searchAndFilterProducts } from '../js/search.js';
import { buildSearchFromFilters, hasActiveFilters, readFiltersFromSearch } from '../js/urlState.js';
import { validatePublicDirectory } from '../scripts/validate-public-data.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const SAMPLE_PRODUCTS = [
  {
    id: 1,
    code: '#001',
    name: 'Fone de Ouvido TWS Sem Fio',
    description: 'Áudio nítido com estojo de recarga compacto.',
    keywords: 'fone bluetooth ouvido sem fio musica academia',
    category: 'tecnologia',
    category_name: 'Tecnologia',
    marketplace: 'shopee',
    price_cents: 5990,
    price_formatted: 'R$ 59,90',
    discount_pct: 50,
    tags: ['tecnologia', 'achadinho', 'promocao'],
    hashtags: ['#tecnologia', '#achadinho', '#promocao'],
    published_at: '2026-12-28T10:00:00Z',
    popularity_score: 200,
  },
  {
    id: 2,
    code: '#002',
    name: 'Luminária LED Sensor de Movimento',
    description: 'Iluminação prática para armários e corredores.',
    keywords: 'luz led armario organizacao casa',
    category: 'casa',
    category_name: 'Casa',
    marketplace: 'shopee',
    price_cents: 3490,
    price_formatted: 'R$ 34,90',
    discount_pct: 30,
    tags: ['baratinho', 'organizacao', 'ate50reais'],
    hashtags: ['#baratinho', '#organizacao', '#ate50reais'],
    published_at: '2026-12-29T10:00:00Z',
    popularity_score: 120,
  },
  {
    id: 3,
    code: '#003',
    name: 'Escova Secadora Modeladora',
    description: 'Alisa e seca os cabelos rapidamente.',
    keywords: 'cabelo secador beleza escova',
    category: 'beleza',
    category_name: 'Beleza',
    marketplace: 'mercadolivre',
    price_cents: 12990,
    price_formatted: 'R$ 129,90',
    discount_pct: 20,
    tags: ['beleza', 'baratinho'],
    hashtags: ['#beleza', '#baratinho'],
    published_at: '2026-12-30T10:00:00Z',
    popularity_score: 350,
  },
];

test('normalizeText strips accents and punctuation', () => {
  assert.equal(normalizeText('Luminária LED — Promoção!'), 'luminaria led promocao');
});

test('smart search matches keywords, ignores accents/case, multi-word, and #hashtags', () => {
  const fone = searchAndFilterProducts(SAMPLE_PRODUCTS, { q: 'fone bluetooth' });
  assert.equal(fone.length, 1);
  assert.equal(fone[0].code, '#001');

  const lum = searchAndFilterProducts(SAMPLE_PRODUCTS, { q: 'luminaria' });
  assert.equal(lum.length, 1);
  assert.equal(lum[0].code, '#002');

  const hash = searchAndFilterProducts(SAMPLE_PRODUCTS, { q: '#baratinho' });
  assert.equal(hash.length, 2);

  const combo = searchAndFilterProducts(SAMPLE_PRODUCTS, { categoria: 'beleza', tag: 'baratinho' });
  assert.equal(combo.length, 1);
  assert.equal(combo[0].code, '#003');
});

test('sorting orders by price, discount, popularity, and recency', () => {
  const byPrice = searchAndFilterProducts(SAMPLE_PRODUCTS, { ordem: 'menor-preco' });
  assert.deepEqual(byPrice.map((p) => p.code), ['#002', '#001', '#003']);

  const byDiscount = searchAndFilterProducts(SAMPLE_PRODUCTS, { ordem: 'maior-desconto' });
  assert.deepEqual(byDiscount.map((p) => p.code), ['#001', '#002', '#003']);

  const byPop = searchAndFilterProducts(SAMPLE_PRODUCTS, { ordem: 'populares' });
  assert.deepEqual(byPop.map((p) => p.code), ['#003', '#001', '#002']);

  const byRecent = searchAndFilterProducts(SAMPLE_PRODUCTS, { ordem: 'recentes' });
  assert.deepEqual(byRecent.map((p) => p.code), ['#003', '#002', '#001']);
});

test('search suggestions find tags, categories, and products', () => {
  const suggestions = getSearchSuggestions('bel', {
    products: SAMPLE_PRODUCTS,
    categories: [{ slug: 'beleza', name: 'Beleza' }],
    tags: [{ slug: 'beleza', label: '#beleza', count: 1 }],
  });
  assert.ok(suggestions.some((s) => s.type === 'tag' && s.value === 'beleza'));
  assert.ok(suggestions.some((s) => s.type === 'categoria' && s.value === 'beleza'));
});

test('URL query params round-trip cleanly for GitHub Pages shareable links', () => {
  const f1 = readFiltersFromSearch('?categoria=casa&tag=organizacao');
  assert.equal(f1.categoria, 'casa');
  assert.equal(f1.tag, 'organizacao');
  assert.equal(hasActiveFilters(f1), true);
  assert.equal(buildSearchFromFilters(f1), '?categoria=casa&tag=organizacao');

  const f2 = readFiltersFromSearch('?busca=fone&categoria=tecnologia&ordem=menor-preco');
  assert.equal(f2.q, 'fone');
  assert.equal(f2.categoria, 'tecnologia');
  assert.equal(f2.ordem, 'menor-preco');
  assert.equal(buildSearchFromFilters(f2), '?categoria=tecnologia&busca=fone&ordem=menor-preco');

  const cleared = buildSearchFromFilters({ categoria: '', tag: '', q: '', loja: '', ordem: 'recentes' });
  assert.equal(cleared, '');
  assert.equal(hasActiveFilters(readFiltersFromSearch(cleared)), false);
});

test('real synced /data/ directory passes integrity validator when present', () => {
  if (!fs.existsSync(path.join(ROOT, 'data', 'manifest.json'))) {
    // Before first sync from malu-admin, skip data directory check
    return;
  }
  const result = validatePublicDirectory();
  assert.equal(result.ok, true, `Erros: ${result.errors.join('; ')}`);
});
