import { getSearchSuggestions, searchAndFilterProducts } from './search.js';
import { buildSearchFromFilters, hasActiveFilters, readFiltersFromSearch } from './urlState.js';

const CACHE_KEY = 'malu_achadinhos_public_cache_v1';
const PAGE_SIZE = 12;

const state = {
  manifest: null,
  products: [],
  categories: [],
  tags: [],
  settings: {},
  filters: readFiltersFromSearch(window.location.search),
  visibleCount: PAGE_SIZE,
  fromCache: false,
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

let toastTimer;
function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} ao carregar ${url}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function loadPublicData() {
  const fallbackBanner = $('fallback-banner');
  try {
    const manifest = await fetchJsonWithTimeout(`./data/manifest.json?ts=${Date.now()}`, { cache: 'no-cache' });
    const v = encodeURIComponent(manifest.version || '1');
    const [productsRes, categoriesRes, tagsRes, settingsRes] = await Promise.all([
      fetchJsonWithTimeout(`./data/products.json?v=${v}`, { cache: 'force-cache' }),
      fetchJsonWithTimeout(`./data/categories.json?v=${v}`, { cache: 'force-cache' }),
      fetchJsonWithTimeout(`./data/tags.json?v=${v}`, { cache: 'force-cache' }),
      fetchJsonWithTimeout(`./data/settings.json?v=${v}`, { cache: 'force-cache' }),
    ]);

    state.manifest = manifest;
    state.products = Array.isArray(productsRes.items) ? productsRes.items : [];
    state.categories = Array.isArray(categoriesRes.items) ? categoriesRes.items : [];
    state.tags = Array.isArray(tagsRes.items) ? tagsRes.items : [];
    state.settings = settingsRes || {};
    state.fromCache = false;
    fallbackBanner.hidden = true;

    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        manifest,
        products: state.products,
        categories: state.categories,
        tags: state.tags,
        settings: state.settings,
        savedAt: new Date().toISOString(),
      }));
    } catch { /* ignore quota errors */ }
  } catch (err) {
    console.warn('Falha ao atualizar vitrine, tentando cache local:', err);
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (cached && Array.isArray(cached.products)) {
        state.manifest = cached.manifest;
        state.products = cached.products;
        state.categories = cached.categories || [];
        state.tags = cached.tags || [];
        state.settings = cached.settings || {};
        state.fromCache = true;
        fallbackBanner.hidden = false;
        $('fallback-banner-text').textContent = 'Não foi possível buscar a atualização agora. Exibindo a última versão salva.';
        return;
      }
    } catch { /* ignore */ }
    fallbackBanner.hidden = false;
    $('fallback-banner-text').textContent = 'Vitrine temporariamente indisponível. Tente novamente em instantes.';
  }
}

function syncUrlFromFilters({ replace = true } = {}) {
  const qs = buildSearchFromFilters(state.filters);
  const nextUrl = `${window.location.pathname}${qs}${window.location.hash || ''}`;
  if (replace) {
    window.history.replaceState(null, '', nextUrl);
  } else {
    window.history.pushState(null, '', nextUrl);
  }
}

function applyFilters(patch, { resetPagination = true, updateUrl = true } = {}) {
  state.filters = { ...state.filters, ...patch };
  if (resetPagination) state.visibleCount = state.settings.page_size || PAGE_SIZE;
  if (updateUrl) syncUrlFromFilters({ replace: true });
  renderAll();
}

function clearAllFilters() {
  state.filters = { categoria: '', tag: '', q: '', loja: '', ordem: 'recentes' };
  state.visibleCount = state.settings.page_size || PAGE_SIZE;
  syncUrlFromFilters({ replace: true });
  $('search-suggestions').hidden = true;
  renderAll();
}

function renderCardHtml(p) {
  const mp = p.marketplace || 'shopee';
  const tagsHtml = (Array.isArray(p.tags) ? p.tags : []).slice(0, 4).map((t) =>
    `<button type="button" class="card-tag-btn" data-card-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`
  ).join('');

  return `
    <article class="product-card" data-product-slug="${escapeHtml(p.slug)}">
      <div class="card-media">
        <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" loading="lazy">
        <span class="code-badge">${escapeHtml(p.code)}</span>
        ${p.discount_pct ? `<span class="discount-badge ${escapeHtml(mp)}">-${p.discount_pct}% OFF</span>` : ''}
      </div>
      <div class="card-body">
        <div class="card-meta-row">
          <span class="cat-label">${escapeHtml(p.category_name || p.category)}</span>
          <span class="store-tag ${escapeHtml(mp)}">${escapeHtml(p.marketplace_label || 'Shopee')}</span>
        </div>
        <h3 class="card-title">${escapeHtml(p.name)}</h3>
        ${p.description ? `<p class="card-desc">${escapeHtml(p.description)}</p>` : ''}
        ${tagsHtml ? `<div class="card-tags">${tagsHtml}</div>` : ''}
        <div class="card-price-row">
          <span class="price-current">${escapeHtml(p.price_formatted)}</span>
          ${p.original_price_formatted ? `<span class="price-previous">${escapeHtml(p.original_price_formatted)}</span>` : ''}
        </div>
        <a href="${escapeHtml(p.buy_url)}" target="_blank" rel="noopener noreferrer sponsored" class="btn-cta">
          QUERO ESSE!
        </a>
      </div>
    </article>
  `;
}

function bindCardTagClicks(rootEl) {
  rootEl.querySelectorAll('[data-card-tag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tag = btn.dataset.cardTag;
      applyFilters({ tag: state.filters.tag === tag ? '' : tag });
      document.querySelector('.controls-bar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function renderBrand() {
  const brand = state.settings.brand_name || 'Achadinhos da Malu';
  $('hero-brand-name').textContent = brand;
  $('footer-brand-name').textContent = brand;
  if (state.settings.tagline) $('hero-tagline').textContent = state.settings.tagline;
  if (state.settings.disclaimer) $('footer-disclaimer').textContent = state.settings.disclaimer;
  if (state.manifest?.version) {
    $('footer-version').textContent = `Versão ${state.manifest.version} • GitHub Pages`;
  }
  const hasPopularity = state.products.some((p) => Number(p.popularity_score || 0) > 0);
  $('sort-populares-opt').hidden = !hasPopularity;
  if (!hasPopularity && state.filters.ordem === 'populares') {
    state.filters.ordem = 'recentes';
  }
}

function renderCategories() {
  const el = $('categories-strip');
  const active = state.filters.categoria;
  const allBtn = `
    <button type="button" class="cat-pill ${!active ? 'active' : ''}" data-cat="">
      <span>Todos</span>
      <span class="pill-num">(${state.products.length})</span>
    </button>
  `;
  const itemsHtml = state.categories
    .filter((c) => c.count > 0 || c.is_featured || c.slug === active)
    .map((c) => `
      <button type="button" class="cat-pill ${active === c.slug ? 'active' : ''}" data-cat="${escapeHtml(c.slug)}">
        <span>${escapeHtml(c.name)}</span>
        <span class="pill-num">(${c.count || 0})</span>
      </button>
    `).join('');
  el.innerHTML = allBtn + itemsHtml;
  el.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slug = btn.dataset.cat;
      applyFilters({ categoria: slug === active ? '' : slug });
    });
  });
}

function renderTags() {
  const el = $('tags-strip');
  const active = state.filters.tag;
  const visibleTags = state.tags.filter((t) => t.count > 0 || t.is_popular || t.slug === active);
  el.innerHTML = visibleTags.map((t) => `
    <button type="button" class="tag-pill ${active === t.slug ? 'active' : ''}" data-tag="${escapeHtml(t.slug)}">
      ${escapeHtml(t.label)}
    </button>
  `).join('');
  el.querySelectorAll('[data-tag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slug = btn.dataset.tag;
      applyFilters({ tag: slug === active ? '' : slug });
    });
  });
}

function renderActiveFilters() {
  const el = $('active-filters');
  const chips = [];
  if (state.filters.categoria) {
    const cat = state.categories.find((c) => c.slug === state.filters.categoria);
    chips.push({ label: `Categoria: ${cat ? cat.name : state.filters.categoria}`, key: 'categoria' });
  }
  if (state.filters.tag) {
    chips.push({ label: `#${state.filters.tag}`, key: 'tag' });
  }
  if (state.filters.q) {
    chips.push({ label: `Busca: "${state.filters.q}"`, key: 'q' });
  }
  if (state.filters.loja) {
    chips.push({ label: `Loja: ${state.filters.loja === 'mercadolivre' ? 'Mercado Livre' : 'Shopee'}`, key: 'loja' });
  }

  el.innerHTML = chips.map((c) => `
    <span class="active-chip">
      <span>${escapeHtml(c.label)}</span>
      <button type="button" data-clear-key="${c.key}" aria-label="Remover filtro">✕</button>
    </span>
  `).join('') || '<span class="meta-count">Mostrando o catálogo completo da Malu</span>';

  el.querySelectorAll('[data-clear-key]').forEach((btn) => {
    btn.addEventListener('click', () => applyFilters({ [btn.dataset.clearKey]: '' }));
  });

  $('btn-clear-all').hidden = !hasActiveFilters(state.filters);
  $('filter-store').value = state.filters.loja || '';
  $('filter-sort').value = state.filters.ordem || 'recentes';
  if ($('search-input').value !== state.filters.q) {
    $('search-input').value = state.filters.q || '';
  }
  $('btn-clear-search').hidden = !state.filters.q;
}

function renderAll() {
  renderBrand();
  renderCategories();
  renderTags();
  renderActiveFilters();

  const filtered = hasActiveFilters(state.filters);
  const featuredSection = $('featured-section');
  const featuredProducts = state.products
    .filter((p) => p.is_featured)
    .sort((a, b) => (a.featured_order || 999) - (b.featured_order || 999));

  if (!filtered && featuredProducts.length > 0) {
    featuredSection.hidden = false;
    $('featured-grid').innerHTML = featuredProducts.map(renderCardHtml).join('');
    bindCardTagClicks($('featured-grid'));
  } else {
    featuredSection.hidden = true;
  }

  const results = searchAndFilterProducts(state.products, state.filters);
  const slice = results.slice(0, state.visibleCount);

  $('catalog-summary-count').textContent = `${state.products.length} achadinho(s) publicado(s)`;
  $('catalog-heading').textContent = filtered ? 'Resultados da sua busca' : 'Todos os achadinhos';
  $('results-count').textContent = `${results.length} encontrado(s)`;

  const grid = $('catalog-grid');
  const empty = $('empty-state');
  const loadMoreWrap = $('load-more-wrap');

  if (results.length === 0) {
    grid.innerHTML = '';
    empty.hidden = false;
    loadMoreWrap.hidden = true;
    $('empty-state-msg').textContent = state.filters.q
      ? `Não encontramos nada para "${state.filters.q}". Tente outro termo ou limpe os filtros!`
      : 'Nenhum produto combina com os filtros selecionados.';
  } else {
    empty.hidden = true;
    grid.innerHTML = slice.map(renderCardHtml).join('');
    bindCardTagClicks(grid);
    if (results.length > state.visibleCount) {
      loadMoreWrap.hidden = false;
      $('pagination-info').textContent = `Exibindo ${slice.length} de ${results.length} achadinhos`;
    } else {
      loadMoreWrap.hidden = true;
    }
  }
}

function renderSuggestions() {
  const input = $('search-input');
  const listEl = $('search-suggestions');
  const items = getSearchSuggestions(input.value, {
    products: state.products,
    categories: state.categories,
    tags: state.tags,
  });

  if (!items.length || document.activeElement !== input) {
    listEl.hidden = true;
    return;
  }

  listEl.innerHTML = items.map((s) => `
    <li class="suggestion-item" role="option" data-s-type="${escapeHtml(s.type)}" data-s-val="${escapeHtml(s.value)}">
      <div class="suggestion-left">
        <span class="suggestion-badge ${escapeHtml(s.type)}">${escapeHtml(s.type === 'tag' ? 'Tag' : (s.type === 'categoria' ? 'Cat.' : 'Item'))}</span>
        <span class="suggestion-label">${escapeHtml(s.label)}</span>
      </div>
      <span class="suggestion-meta">${escapeHtml(s.meta || '')}</span>
    </li>
  `).join('');
  listEl.hidden = false;

  listEl.querySelectorAll('.suggestion-item').forEach((li) => {
    li.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const type = li.dataset.sType;
      const val = li.dataset.sVal;
      listEl.hidden = true;
      if (type === 'tag') applyFilters({ tag: val, q: '' });
      else if (type === 'categoria') applyFilters({ categoria: val, q: '' });
      else applyFilters({ q: val });
    });
  });
}

function bindEvents() {
  const searchInput = $('search-input');
  searchInput.addEventListener('input', () => {
    const val = searchInput.value;
    $('btn-clear-search').hidden = !val;
    state.filters.q = val.trim();
    state.visibleCount = state.settings.page_size || PAGE_SIZE;
    syncUrlFromFilters({ replace: true });
    renderAll();
    renderSuggestions();
  });
  searchInput.addEventListener('focus', renderSuggestions);
  searchInput.addEventListener('blur', () => {
    setTimeout(() => { $('search-suggestions').hidden = true; }, 160);
  });

  $('btn-clear-search').addEventListener('click', () => {
    searchInput.value = '';
    $('search-suggestions').hidden = true;
    applyFilters({ q: '' });
    searchInput.focus();
  });

  $('filter-store').addEventListener('change', (e) => applyFilters({ loja: e.target.value }));
  $('filter-sort').addEventListener('change', (e) => applyFilters({ ordem: e.target.value }));
  $('btn-clear-all').addEventListener('click', clearAllFilters);
  $('btn-empty-reset').addEventListener('click', clearAllFilters);
  $('brand-home-link').addEventListener('click', (e) => {
    e.preventDefault();
    clearAllFilters();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  $('btn-load-more').addEventListener('click', () => {
    state.visibleCount += state.settings.page_size || PAGE_SIZE;
    renderAll();
  });

  $('btn-share-url').addEventListener('click', async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link da busca copiado! Agora é só compartilhar 🧡');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('Link da busca copiado!');
    }
  });

  $('btn-retry-load').addEventListener('click', async () => {
    await loadPublicData();
    renderAll();
    if (!state.fromCache) showToast('Vitrine atualizada!');
  });

  window.addEventListener('popstate', () => {
    state.filters = readFiltersFromSearch(window.location.search);
    renderAll();
  });
}

async function init() {
  bindEvents();
  await loadPublicData();
  renderAll();
}

init();
