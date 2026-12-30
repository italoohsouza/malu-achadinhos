import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');

const FORBIDDEN_KEYS = new Set([
  'commission_rate',
  'commission_cents',
  'shopee_app_secret',
  'ml_access_token',
  'gemini_api_key',
  'telegram_bot_token',
  'instagram_access_token',
  'tiktok_access_token',
  'youtube_access_token',
  'github_token',
  'github_app_private_key',
]);

function readJson(filename) {
  const full = path.join(DATA_DIR, filename);
  if (!fs.existsSync(full)) throw new Error(`Arquivo ausente: data/${filename}`);
  return JSON.parse(fs.readFileSync(full, 'utf8'));
}

function scanForbidden(obj, trail, errors) {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => scanForbidden(v, `${trail}[${i}]`, errors));
    return;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN_KEYS.has(k) || /secret|token|private_key|commission/i.test(k)) {
      errors.push(`Campo sensível proibido encontrado: ${trail}.${k}`);
    }
    scanForbidden(v, `${trail}.${k}`, errors);
  }
}

export function validatePublicDirectory() {
  const errors = [];
  const manifest = readJson('manifest.json');
  const productsDoc = readJson('products.json');
  const categoriesDoc = readJson('categories.json');
  const tagsDoc = readJson('tags.json');
  const settingsDoc = readJson('settings.json');

  if (!manifest.version) errors.push('manifest.json sem version.');
  if (!Array.isArray(productsDoc.items)) errors.push('products.json.items não é array.');
  if (!Array.isArray(categoriesDoc.items)) errors.push('categories.json.items não é array.');
  if (!Array.isArray(tagsDoc.items)) errors.push('tags.json.items não é array.');
  if (!settingsDoc.brand_name) errors.push('settings.json sem brand_name.');

  scanForbidden(productsDoc, 'products', errors);
  scanForbidden(categoriesDoc, 'categories', errors);
  scanForbidden(tagsDoc, 'tags', errors);
  scanForbidden(settingsDoc, 'settings', errors);

  const catSlugs = new Set((categoriesDoc.items || []).map((c) => c.slug));
  const seenIds = new Set();
  const seenSlugs = new Set();

  for (const p of productsDoc.items || []) {
    if (p.publish_status && p.publish_status !== 'published') {
      errors.push(`Produto não publicado vazou: ${p.code || p.id} (${p.publish_status})`);
    }
    if (seenIds.has(String(p.id))) errors.push(`ID duplicado: ${p.id}`);
    seenIds.add(String(p.id));
    if (seenSlugs.has(p.slug)) errors.push(`Slug duplicado: ${p.slug}`);
    seenSlugs.add(p.slug);

    if (!p.name || !p.code || !p.description) errors.push(`Campos obrigatórios ausentes em ${p.code || p.id}`);
    if (!Number.isInteger(p.price_cents) || p.price_cents <= 0) errors.push(`price_cents inválido em ${p.code}`);
    if (p.rating != null && !(p.rating > 0 && p.rating <= 5)) errors.push(`Nota inválida em ${p.code}: ${p.rating}`);
    for (const key of ['reviews_count', 'sales_count']) {
      if (p[key] != null && !(Number.isInteger(p[key]) && p[key] > 0)) errors.push(`${key} inválido em ${p.code}: ${p[key]}`);
    }
    if (!/^https?:\/\//.test(p.buy_url || '')) errors.push(`buy_url inválida em ${p.code}`);
    if (!catSlugs.has(p.category)) errors.push(`Categoria inexistente em ${p.code}: ${p.category}`);
    if (p.image && p.image.startsWith('./assets/')) {
      const imgAbs = path.join(ROOT, p.image.replace(/^\.\//, ''));
      if (!fs.existsSync(imgAbs)) errors.push(`Imagem local ausente em ${p.code}: ${p.image}`);
    }
    for (const tag of p.tags || []) {
      if (!/^[a-z0-9]+$/.test(tag)) errors.push(`Tag não normalizada em ${p.code}: "${tag}"`);
    }
  }

  return { ok: errors.length === 0, errors, counts: manifest.counts };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const result = validatePublicDirectory();
  if (!result.ok) {
    console.error('Validação dos dados públicos FALHOU:\n' + result.errors.map((e) => ` - ${e}`).join('\n'));
    process.exit(1);
  }
  console.log(`Validação OK: ${result.counts.products} produtos, ${result.counts.categories} categorias, ${result.counts.tags} tags.`);
}
