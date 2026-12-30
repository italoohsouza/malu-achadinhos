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
  loadFailed: false,
};

// Traços dos ícones de categoria, pela chave `icon` de data/categories.json.
const CATEGORY_ICONS = {
  all: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  sparkles: '<path d="M12 4l1.7 4.8L18.5 10.5l-4.8 1.7L12 17l-1.7-4.8L5.5 10.5l4.8-1.7z"/><path d="M19 15.5v4M17 17.5h4M5 4v3M3.5 5.5h3"/>',
  shirt: '<path d="M9 4 4 6.5 5.5 11 8 10.2V20h8v-9.8l2.5.8L20 6.5 15 4a3 3 0 0 1-6 0z"/>',
  home: '<path d="m4 11 8-7 8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  utensils: '<path d="M7 4v16M4.5 4v4.5a2.5 2.5 0 0 0 5 0V4"/><path d="M17 20V4c-2.2 1-3.5 3.5-3.5 6.5V14H17"/>',
  cpu: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3"/>',
  watch: '<circle cx="12" cy="12" r="5.5"/><path d="M12 9.5V12l1.6 1.2M9 7l.6-3.5h4.8L15 7M9 17l.6 3.5h4.8L15 17"/>',
  headphones: '<path d="M4.5 15v-2.5a7.5 7.5 0 0 1 15 0V15"/><rect x="3.5" y="14" width="4" height="6" rx="1.5"/><rect x="16.5" y="14" width="4" height="6" rx="1.5"/>',
  layers: '<path d="m12 4 8.5 4.5L12 13 3.5 8.5z"/><path d="m4 12.5 8 4.2 8-4.2M4 16.3l8 4.2 8-4.2"/>',
  baby: '<circle cx="12" cy="12.5" r="7.5"/><path d="M9.5 11.5v.1M14.5 11.5v.1M9.5 15c1.5 1.3 3.5 1.3 5 0M12 5c-.2-1.2.6-2 1.8-2"/>',
  tag: '<path d="M4 4h7.5l8 8a1.8 1.8 0 0 1 0 2.5l-5 5a1.8 1.8 0 0 1-2.5 0l-8-8z"/><path d="M8.3 8.3v.1"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  hash: '<path d="M5 9.5h15M4 14.5h15M10.5 4 8.5 20M15.5 4l-2 16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

function icon(name, size = 24) {
  const paths = CATEGORY_ICONS[name] || CATEGORY_ICONS.tag;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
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
  state.loadFailed = false;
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
        $('fallback-banner-text').textContent = 'Sem conexão com a vitrine agora. Estes são os achadinhos da sua última visita.';
        return;
      }
    } catch { /* ignore */ }
    state.loadFailed = true;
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
  closeSuggestions();
  renderAll();
}

function priceHtml(p) {
  return `
    <span class="price-current">${escapeHtml(p.price_formatted)}</span>
    ${p.original_price_formatted ? `<s class="price-previous"><span class="sr-only">Antes: </span>${escapeHtml(p.original_price_formatted)}</s>` : ''}`;
}

/* Nota, avaliações e vendas do anúncio: cada parte só existe se foi preenchida no painel. */
function proofHtml(p, { full = false } = {}) {
  const [rating, reviews, sales] = [p.rating, p.reviews_count, p.sales_count].map((n) => Number(n) || 0);
  // Rótulo com "+" ou "mil" vem pronto do anúncio; número exato encolhe no card.
  const count = (n, label) => (/[+a-z]/i.test(label || '') ? escapeHtml(label) : n.toLocaleString('pt-BR', full ? {} : { notation: 'compact' }));
  const reviewsCount = count(reviews, p.reviews_label);
  const score = rating.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const reviewsWord = reviews === 1 ? 'avaliação' : 'avaliações';
  // No card, ao lado da nota, o total vai entre parênteses para caber no celular.
  const reviewsText = rating > 0 && !full
    ? `<span aria-hidden="true">(${reviewsCount})</span><span class="sr-only">${reviewsCount} ${reviewsWord}</span>`
    : `${reviewsCount} ${reviewsWord}`;
  const parts = [
    rating > 0 && `<span class="proof-rating"><svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.5 1.2 6.4L12 17.3l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg><span class="sr-only">Nota </span><strong>${score}</strong>${full ? ' de 5' : '<span class="sr-only"> de 5</span>'}</span>`,
    reviews > 0 && `<span>${reviewsText}</span>`,
    sales > 0 && `<span>${count(sales, p.sales_label)} ${sales === 1 ? 'vendido' : 'vendidos'}</span>`,
  ].filter(Boolean);
  return parts.length ? `<div class="proof">${parts.join('')}</div>` : '';
}

function storeTagHtml(p) {
  return `<span class="store-tag ${escapeHtml(p.marketplace || 'shopee')}">${escapeHtml(p.marketplace_label || 'Shopee')}</span>`;
}

function buyLinkHtml(p, className = '') {
  const store = p.marketplace_label || 'Shopee';
  return `<a href="${escapeHtml(p.buy_url)}" target="_blank" rel="noopener noreferrer sponsored" class="btn btn-primary btn-buy btn-block ${className}" aria-label="Quero esse! ${escapeHtml(p.name)}, abre ${escapeHtml(store)} em nova aba">Quero esse!</a>`;
}

function renderCardHtml(p) {
  return `
    <article class="product-card" data-product-slug="${escapeHtml(p.slug)}">
      <div class="card-media">
        <img src="${escapeHtml(p.image)}" alt="" loading="lazy" decoding="async">
        ${p.discount_pct ? `<span class="discount-badge">-${p.discount_pct}%</span>` : ''}
      </div>
      <div class="card-body">
        <h3 class="card-title"><button type="button" class="card-open" aria-haspopup="dialog">${escapeHtml(p.name)}</button></h3>
        <div class="card-price">${priceHtml(p)}</div>
        ${proofHtml(p)}
        <div class="card-foot">${storeTagHtml(p)}<span class="card-code">${escapeHtml(p.code)}</span></div>
        ${buyLinkHtml(p)}
      </div>
    </article>
  `;
}

function renderSkeletons() {
  $('catalog-grid').innerHTML = Array.from({ length: 10 }, () => `
    <div class="product-card skeleton-card" aria-hidden="true">
      <span class="skeleton media"></span>
      <div class="card-body">
        <span class="skeleton"></span>
        <span class="skeleton" style="width:65%"></span>
        <span class="skeleton" style="width:45%;height:22px"></span>
        <span class="skeleton button"></span>
      </div>
    </div>`).join('');
  $('results-count').textContent = 'Carregando...';
}

/* Detalhes: descrição, hashtags e link do produto ficam aqui para o card respirar. */
function openProductDetail(slug) {
  const p = state.products.find((item) => item.slug === slug);
  if (!p) return;
  const tags = Array.isArray(p.tags) ? p.tags : [];
  $('product-dialog-body').innerHTML = `
    <div class="detail">
      <button type="button" class="btn btn-icon detail-close" data-dialog-close aria-label="Fechar detalhes">${icon('close', 18)}</button>
      <div class="card-media detail-media"><img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}"></div>
      <div class="detail-body">
        <div class="detail-meta">${storeTagHtml(p)}<span>${escapeHtml(p.category_name || p.category)}</span><span>${escapeHtml(p.code)}</span></div>
        <h2 id="dialog-title">${escapeHtml(p.name)}</h2>
        ${proofHtml(p, { full: true })}
        <div class="detail-price">${priceHtml(p)}${p.discount_pct ? `<span class="discount-badge">-${p.discount_pct}%</span>` : ''}</div>
        ${p.description ? `<p class="detail-desc">${escapeHtml(p.description)}</p>` : ''}
        <div class="detail-actions">
          ${buyLinkHtml(p, 'btn-lg')}
          <button type="button" class="btn btn-ghost" data-copy-product="${escapeHtml(p.code)}">Copiar link deste achadinho</button>
        </div>
        ${tags.length ? `<div class="detail-tags">${tags.map((t) => `<button type="button" class="chip" data-card-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`).join('')}</div>` : ''}
      </div>
    </div>`;
  $('product-dialog').showModal();
}

function handleDialogClick(e) {
  const dialog = $('product-dialog');
  if (e.target === dialog || e.target.closest('[data-dialog-close]')) {
    dialog.close();
    return;
  }
  const copyBtn = e.target.closest('[data-copy-product]');
  if (copyBtn) {
    const qs = buildSearchFromFilters({ q: copyBtn.dataset.copyProduct });
    copyToClipboard(`${window.location.origin}${window.location.pathname}${qs}`, 'Link do achadinho copiado!', dialog);
    return;
  }
  const tagBtn = e.target.closest('[data-card-tag]');
  if (tagBtn) {
    dialog.close();
    applyFilters({ tag: tagBtn.dataset.cardTag });
    window.scrollTo({ top: 0 });
  }
}

async function copyToClipboard(text, message, host = document.body) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    host.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  // Dentro de um <dialog> modal o aviso precisa estar na mesma camada para aparecer.
  host.appendChild($('toast'));
  showToast(message);
}

function renderBrand() {
  const brand = state.settings.brand_name || 'Achadinhos da Malu';
  $('hero-brand-name').textContent = brand;
  $('footer-brand-name').textContent = brand;
  if (state.settings.tagline) $('hero-tagline').textContent = state.settings.tagline;
  if (state.settings.disclaimer) $('footer-disclaimer').textContent = state.settings.disclaimer;
  const updated = new Date(state.manifest?.published_at || NaN);
  $('footer-version').textContent = Number.isNaN(updated.getTime()) ? '' : `Atualizado em ${updated.toLocaleDateString('pt-BR')}`;
  const hasPopularity = state.products.some((p) => Number(p.popularity_score || 0) > 0);
  $('sort-populares-opt').hidden = !hasPopularity;
  if (!hasPopularity && state.filters.ordem === 'populares') {
    state.filters.ordem = 'recentes';
  }
}

function renderCategories() {
  const el = $('categories-strip');
  const active = state.filters.categoria;
  const tile = (slug, name, iconName, count) => `
    <button type="button" class="cat-tile ${active === slug ? 'active' : ''}" data-cat="${escapeHtml(slug)}" aria-pressed="${active === slug}" title="${escapeHtml(plural(count, 'achadinho', 'achadinhos'))}">
      <span class="cat-icon">${icon(iconName, 26)}</span>
      <span>${escapeHtml(name)}</span>
    </button>`;
  const allBtn = tile('', 'Todos', 'all', state.products.length);
  const itemsHtml = state.categories
    .filter((c) => c.count > 0 || c.is_featured || c.slug === active)
    .map((c) => tile(c.slug, c.name, c.icon, c.count || 0))
    .join('');
  el.innerHTML = allBtn + itemsHtml;
  el.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slug = btn.dataset.cat;
      applyFilters({ categoria: slug === active ? '' : slug });
      $('categories-strip').querySelector('.active')?.focus({ preventScroll: true });
    });
  });
}

function renderTags() {
  const el = $('tags-strip');
  const active = state.filters.tag;
  const visibleTags = state.tags.filter((t) => t.count > 0 || t.is_popular || t.slug === active);
  el.innerHTML = visibleTags.map((t) => `
    <button type="button" class="chip ${active === t.slug ? 'active' : ''}" aria-pressed="${active === t.slug}" data-tag="${escapeHtml(t.slug)}">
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
    chips.push({ label: `${cat ? cat.name : state.filters.categoria}`, key: 'categoria' });
  }
  if (state.filters.tag) {
    chips.push({ label: `#${state.filters.tag}`, key: 'tag' });
  }
  if (state.filters.q) {
    chips.push({ label: `“${state.filters.q}”`, key: 'q' });
  }
  if (state.filters.loja) {
    const storeNames = { shopee: 'Shopee', mercadolivre: 'Mercado Livre', outro: 'Outras lojas' };
    chips.push({ label: storeNames[state.filters.loja] || state.filters.loja, key: 'loja' });
  }

  el.innerHTML = chips.map((c) => `
    <span class="chip active-chip">
      <span>${escapeHtml(c.label)}</span>
      <button type="button" data-clear-key="${c.key}" aria-label="Remover ${escapeHtml(c.label)}">${icon('close', 14)}</button>
    </span>
  `).join('');

  el.querySelectorAll('[data-clear-key]').forEach((btn) => {
    btn.addEventListener('click', () => applyFilters({ [btn.dataset.clearKey]: '' }));
  });

  $('btn-clear-all').hidden = !hasActiveFilters(state.filters);
  $('filter-store').querySelectorAll('[data-store]').forEach((btn) => {
    const isActive = btn.dataset.store === (state.filters.loja || '');
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });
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
  const catalogEmpty = state.products.length === 0;
  // Com filtro ativo a apresentação sai da frente e o resultado sobe na tela.
  document.body.classList.toggle('is-filtering', filtered);
  $('browse-section').hidden = catalogEmpty;
  $('controls-bar').hidden = catalogEmpty;
  const featuredSection = $('featured-section');
  const featuredProducts = state.products
    .filter((p) => p.is_featured)
    .sort((a, b) => (a.featured_order || 999) - (b.featured_order || 999));

  if (!filtered && featuredProducts.length > 0) {
    featuredSection.hidden = false;
    $('featured-grid').innerHTML = featuredProducts.map(renderCardHtml).join('');
  } else {
    featuredSection.hidden = true;
  }

  const results = searchAndFilterProducts(state.products, state.filters);
  const slice = results.slice(0, state.visibleCount);

  $('catalog-summary-count').textContent = catalogEmpty ? '' : plural(state.products.length, 'achadinho publicado', 'achadinhos publicados');
  $('catalog-heading').textContent = filtered && !catalogEmpty ? 'O que a Malu encontrou' : 'Todos os achadinhos';
  $('results-count').textContent = catalogEmpty ? '' : plural(results.length, 'achadinho', 'achadinhos');
  $('catalog-grid').removeAttribute('aria-busy');

  const grid = $('catalog-grid');
  const empty = $('empty-state');
  const loadMoreWrap = $('load-more-wrap');

  if (results.length === 0) {
    grid.innerHTML = '';
    empty.hidden = false;
    loadMoreWrap.hidden = true;
    renderEmptyState(catalogEmpty);
  } else {
    empty.hidden = true;
    grid.innerHTML = slice.map(renderCardHtml).join('');
    if (results.length > state.visibleCount) {
      loadMoreWrap.hidden = false;
      $('pagination-info').textContent = `Exibindo ${slice.length} de ${results.length} achadinhos`;
    } else {
      loadMoreWrap.hidden = true;
    }
  }
}

/* Três motivos diferentes para não ter card na tela, cada um com a sua saída. */
function renderEmptyState(catalogEmpty) {
  const set = (img, title, msg, action) => {
    $('empty-state-img').hidden = !img; // sem imagem quando a Malu já está na apresentação logo acima
    if (img) $('empty-state-img').src = `./assets/malu/${img}.png`;
    $('empty-state-title').textContent = title;
    $('empty-state-msg').textContent = msg;
    $('btn-empty-reset').textContent = action || '';
    $('btn-empty-reset').hidden = !action;
  };
  if (state.loadFailed) {
    set('', 'Não consegui abrir a vitrine', 'Confira sua conexão e tente de novo. Os achadinhos continuam aqui.', 'Tentar de novo');
  } else if (catalogEmpty) {
    set('', 'A Malu está escolhendo os próximos achadinhos', 'A vitrine ainda não tem ofertas publicadas. Volte daqui a pouco para ver as novidades.', '');
  } else if (state.filters.q) {
    set('open_hands', `Nada para “${state.filters.q}”`, 'Tente uma palavra mais simples, uma #hashtag ou o código que aparece no vídeo.', 'Ver todos os achadinhos');
  } else {
    set('open_hands', 'Nada por aqui com esses filtros', 'Tire um dos filtros acima ou veja a lista completa.', 'Ver todos os achadinhos');
  }
}

let activeSuggestion = -1;

function closeSuggestions() {
  $('search-suggestions').hidden = true;
  $('search-input').setAttribute('aria-expanded', 'false');
  $('search-input').removeAttribute('aria-activedescendant');
  activeSuggestion = -1;
}

function pickSuggestion(li) {
  const type = li.dataset.sType;
  const val = li.dataset.sVal;
  closeSuggestions();
  if (type === 'tag') applyFilters({ tag: val, q: '' });
  else if (type === 'categoria') applyFilters({ categoria: val, q: '' });
  else applyFilters({ q: val });
}

function handleSearchKeys(e) {
  const listEl = $('search-suggestions');
  const items = [...listEl.querySelectorAll('.suggestion-item')];
  const open = !listEl.hidden && items.length > 0;
  if (e.key === 'Escape' && open) {
    e.preventDefault();
    closeSuggestions();
  } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && open) {
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    activeSuggestion = activeSuggestion < 0 && step < 0
      ? items.length - 1
      : (activeSuggestion + step + items.length) % items.length;
    items.forEach((li, i) => li.setAttribute('aria-selected', String(i === activeSuggestion)));
    items[activeSuggestion].scrollIntoView({ block: 'nearest' });
    $('search-input').setAttribute('aria-activedescendant', items[activeSuggestion].id);
  } else if (e.key === 'Enter') {
    if (open && activeSuggestion >= 0) pickSuggestion(items[activeSuggestion]);
    else {
      closeSuggestions();
      $('search-input').blur(); // recolhe o teclado do celular e mostra o resultado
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
    closeSuggestions();
    return;
  }

  activeSuggestion = -1;
  input.removeAttribute('aria-activedescendant');
  const icons = { tag: 'hash', categoria: 'all', produto: 'search' };
  listEl.innerHTML = items.map((s, i) => `
    <li class="suggestion-item" id="suggestion-${i}" role="option" aria-selected="false" data-s-type="${escapeHtml(s.type)}" data-s-val="${escapeHtml(s.value)}">
      ${icon(icons[s.type], 20)}
      <span class="suggestion-label">${escapeHtml(s.label)}</span>
      <span class="suggestion-meta">${escapeHtml(s.type === 'tag' ? 'Hashtag' : (s.meta || ''))}</span>
    </li>
  `).join('');
  listEl.hidden = false;
  input.setAttribute('aria-expanded', 'true');

  listEl.querySelectorAll('.suggestion-item').forEach((li) => {
    li.addEventListener('mousedown', (e) => {
      e.preventDefault();
      pickSuggestion(li);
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
  searchInput.addEventListener('keydown', handleSearchKeys);
  searchInput.addEventListener('blur', () => {
    setTimeout(closeSuggestions, 160);
  });

  $('btn-clear-search').addEventListener('click', () => {
    searchInput.value = '';
    closeSuggestions();
    applyFilters({ q: '' });
    searchInput.focus();
  });

  $('filter-store').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-store]');
    if (btn) applyFilters({ loja: btn.dataset.store });
  });
  $('filter-sort').addEventListener('change', (e) => applyFilters({ ordem: e.target.value }));
  $('btn-clear-all').addEventListener('click', clearAllFilters);
  $('btn-empty-reset').addEventListener('click', () => (state.loadFailed ? reloadData() : clearAllFilters()));
  $('brand-home-link').addEventListener('click', (e) => {
    e.preventDefault();
    clearAllFilters();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  $('btn-load-more').addEventListener('click', () => {
    state.visibleCount += state.settings.page_size || PAGE_SIZE;
    renderAll();
  });

  $('btn-share-url').addEventListener('click', () => {
    copyToClipboard(window.location.href, 'Link copiado! Agora é só compartilhar.');
  });

  $('btn-retry-load').addEventListener('click', reloadData);

  [$('catalog-grid'), $('featured-grid')].forEach((grid) => {
    grid.addEventListener('click', (e) => {
      if (e.target.closest('.card-open')) openProductDetail(e.target.closest('.product-card').dataset.productSlug);
    });
  });
  const dialog = $('product-dialog');
  dialog.addEventListener('click', handleDialogClick);
  dialog.addEventListener('close', () => document.body.appendChild($('toast')));

  // `error` de imagem não borbulha: escuta na captura.
  document.addEventListener('error', (e) => {
    if (e.target instanceof HTMLImageElement) e.target.closest('.card-media')?.classList.add('is-broken');
  }, true);

  window.addEventListener('popstate', () => {
    state.filters = readFiltersFromSearch(window.location.search);
    renderAll();
  });
}

async function reloadData() {
  await loadPublicData();
  renderAll();
  if (!state.fromCache && !state.loadFailed) showToast('Vitrine atualizada!');
}

async function init() {
  bindEvents();
  renderSkeletons();
  await loadPublicData();
  renderAll();
}

init();
