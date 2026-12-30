/**
 * Pure search, filtering, sorting, and suggestion helpers for Achadinhos da Malu.
 * Zero DOM dependency so it runs identically in browsers and Node test runners.
 */

export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s#-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeToken(value) {
  return normalizeText(value).replace(/^#+/, '').trim();
}

function buildSearchableText(product) {
  const parts = [
    product.code,
    product.name,
    product.description,
    product.category_name,
    product.category,
    product.keywords,
    product.marketplace_label,
    product.marketplace,
    ...(Array.isArray(product.tags) ? product.tags : []),
    ...(Array.isArray(product.hashtags) ? product.hashtags : []),
  ];
  return normalizeText(parts.join(' '));
}

export function searchAndFilterProducts(products, filters = {}) {
  const list = Array.isArray(products) ? products : [];
  const rawQuery = String(filters.q || '').trim();
  const category = String(filters.categoria || '').trim().toLowerCase();
  const tag = normalizeToken(filters.tag || '');
  const store = String(filters.loja || '').trim().toLowerCase();
  const sort = String(filters.ordem || 'recentes').trim().toLowerCase();

  // Support searching directly by hashtag (e.g. "#baratinho") or multi-word queries
  const tokens = rawQuery
    ? rawQuery
      .split(/\s+/)
      .map(normalizeToken)
      .filter(Boolean)
    : [];

  let filtered = list.filter((p) => {
    if (category && category !== 'all' && String(p.category || '').toLowerCase() !== category) {
      return false;
    }

    if (tag) {
      const productTags = (Array.isArray(p.tags) ? p.tags : []).map(normalizeToken);
      const productHashtags = (Array.isArray(p.hashtags) ? p.hashtags : []).map(normalizeToken);
      if (!productTags.includes(tag) && !productHashtags.includes(tag)) {
        return false;
      }
    }

    if (store && store !== 'all' && String(p.marketplace || '').toLowerCase() !== store) {
      return false;
    }

    if (tokens.length > 0) {
      const haystack = buildSearchableText(p);
      // Every token must match somewhere in the normalized product document
      for (const token of tokens) {
        if (!haystack.includes(token)) return false;
      }
    }

    return true;
  });

  filtered = [...filtered];

  if (sort === 'menor-preco') {
    filtered.sort((a, b) => (a.price_cents || 0) - (b.price_cents || 0));
  } else if (sort === 'maior-desconto') {
    filtered.sort((a, b) => {
      const da = Number(a.discount_pct || 0);
      const db = Number(b.discount_pct || 0);
      if (db !== da) return db - da;
      return (a.price_cents || 0) - (b.price_cents || 0);
    });
  } else if (sort === 'populares') {
    filtered.sort((a, b) => {
      const pa = Number(a.popularity_score || 0);
      const pb = Number(b.popularity_score || 0);
      if (pb !== pa) return pb - pa;
      return String(b.published_at || '').localeCompare(String(a.published_at || ''));
    });
  } else {
    // recentes (default)
    filtered.sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || '')));
  }

  return filtered;
}

export function getSearchSuggestions(query, { products = [], categories = [], tags = [] } = {}, limit = 6) {
  const norm = normalizeToken(query);
  if (!norm || norm.length < 2) return [];

  const suggestions = [];
  const seen = new Set();

  const push = (item) => {
    const key = `${item.type}:${item.value}`;
    if (seen.has(key) || suggestions.length >= limit) return;
    seen.add(key);
    suggestions.push(item);
  };

  for (const tag of tags) {
    if (normalizeToken(tag.slug).includes(norm) || normalizeToken(tag.label).includes(norm)) {
      push({ type: 'tag', label: tag.label, value: tag.slug, meta: `${tag.count || 0} item(ns)` });
    }
  }

  for (const cat of categories) {
    if (normalizeToken(cat.name).includes(norm) || normalizeToken(cat.slug).includes(norm)) {
      push({ type: 'categoria', label: cat.name, value: cat.slug, meta: 'Categoria' });
    }
  }

  for (const p of products) {
    if (buildSearchableText(p).includes(norm)) {
      push({ type: 'produto', label: p.name, value: p.name, meta: p.price_formatted || p.code });
    }
  }

  return suggestions;
}
