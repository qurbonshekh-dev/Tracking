// server.js — основной сервер: редирект-трекер, API, QR, аналитика, админка
import express from 'express';
import QRCode from 'qrcode';
import { UAParser } from 'ua-parser-js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, q } from './db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// --- Конфиг (через переменные окружения) ---------------------------------
const PORT      = process.env.PORT || 3000;
// Базовый адрес ваших коротких ссылок. На проде поставьте https://jura.tj
const BASE_URL  = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
// Простой токен для защиты админки/API. Если пусто — защита выключена.
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';

const app = express();
app.use(express.json());
app.set('trust proxy', true); // чтобы видеть реальный IP за прокси/Nginx

const shortUrl = (slug) => `${BASE_URL}/r/${slug}`;
const SLUG_RE = /^[a-z0-9_-]+$/;
const todayISO = () => new Date().toISOString().slice(0, 10);

// Простейшая защита API токеном (заголовок x-admin-token)
function auth(req, res, next) {
  if (!ADMIN_TOKEN) return next();
  if (req.get('x-admin-token') === ADMIN_TOKEN) return next();
  res.status(401).json({ error: 'Неверный или отсутствует токен' });
}

// =========================================================================
//  1. ПУБЛИЧНЫЙ РЕДИРЕКТ + ТРЕКИНГ  (сердце сервиса)
// =========================================================================
app.get('/r/:slug', (req, res) => {
  const link = q.getBySlug.get(req.params.slug);
  if (!link) return res.status(404).send('Ссылка не найдена');

  // Разбираем входящий запрос → данные для аналитики
  const ua = UAParser(req.get('user-agent') || '');
  const ip = (req.headers['x-forwarded-for']?.split(',')[0] || req.ip || '').trim();

  try {
    q.insertClick.run({
      slug:    link.slug,
      ts:      new Date().toISOString(),
      ip,
      country: '', // место для GeoIP (см. README) — по умолчанию пусто
      device:  ua.device.type || 'desktop',
      os:      ua.os.name || '',
      browser: ua.browser.name || '',
      referer: req.get('referer') || '',
    });
  } catch (e) { /* трекинг не должен ломать редирект */ }

  // 302 — временный редирект, чтобы браузер не кешировал и считал каждый клик
  res.redirect(302, link.url);
});

// =========================================================================
//  2. API УПРАВЛЕНИЯ ССЫЛКАМИ
// =========================================================================
app.get('/api/links', auth, (req, res) => {
  const search = (req.query.search || '').toLowerCase();
  let rows = q.listLinks.all().map((r) => ({ ...r, short_url: shortUrl(r.slug) }));
  if (search) {
    rows = rows.filter((r) =>
      [r.slug, r.name, r.description, r.city, r.material_type]
        .join(' ').toLowerCase().includes(search));
  }
  res.json({ data: rows, base_url: BASE_URL });
});

function genSlug() {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from({ length: 6 }, () => a[Math.floor(Math.random() * a.length)]).join('');
}

app.post('/api/links', auth, (req, res) => {
  const b = req.body || {};
  let slug = (b.slug || '').trim().toLowerCase().replace(/\s+/g, '_') || genSlug();
  if (!SLUG_RE.test(slug))
    return res.status(400).json({ error: 'Slug: только a-z, 0-9, _ и -' });
  if (!b.url || !/^https?:\/\//i.test(b.url))
    return res.status(400).json({ error: 'Укажите корректный URL (http/https)' });
  if (q.getBySlug.get(slug))
    return res.status(409).json({ error: 'Такой slug уже существует' });

  q.insertLink.run({
    slug, url: b.url, name: b.name || '', description: b.description || '',
    city: b.city || '', material_type: b.material_type || '',
  });
  const row = q.getBySlug.get(slug);
  res.status(201).json({ ...row, short_url: shortUrl(slug) });
});

app.patch('/api/links/:id', auth, (req, res) => {
  const cur = q.getById.get(Number(req.params.id));
  if (!cur) return res.status(404).json({ error: 'Не найдено' });
  const b = req.body || {};
  let slug = (b.slug ?? cur.slug).trim().toLowerCase().replace(/\s+/g, '_');
  if (!SLUG_RE.test(slug))
    return res.status(400).json({ error: 'Некорректный slug' });
  const clash = q.getBySlug.get(slug);
  if (clash && clash.id !== cur.id)
    return res.status(409).json({ error: 'Такой slug уже занят' });

  q.updateLink.run({
    id: cur.id, slug,
    url: b.url ?? cur.url,
    name: b.name ?? cur.name,
    description: b.description ?? cur.description,
    city: b.city ?? cur.city,
    material_type: b.material_type ?? cur.material_type,
  });
  const row = q.getById.get(cur.id);
  res.json({ ...row, short_url: shortUrl(row.slug) });
});

app.delete('/api/links/:id', auth, (req, res) => {
  const cur = q.getById.get(Number(req.params.id));
  if (!cur) return res.status(404).json({ error: 'Не найдено' });
  q.deleteLink.run(cur.id);
  // Историю переходов по умолчанию НЕ удаляем (можно раскомментировать):
  // q.deleteClicksBySlug.run(cur.slug);
  res.json({ ok: true });
});

// =========================================================================
//  3. QR-КОД (генерируется из короткой ссылки)
// =========================================================================
// helper: ?download=1 заставляет браузер скачать файл
function disposition(res, name, download) {
  res.set('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${name}"`);
}

// SVG — векторный формат (масштабируется без потери качества, для печати)
app.get('/api/links/:id/qr.svg', auth, async (req, res) => {
  const link = q.getById.get(Number(req.params.id));
  if (!link) return res.status(404).send('Не найдено');
  const svg = await QRCode.toString(shortUrl(link.slug), {
    type: 'svg', margin: 2, color: { dark: '#000000', light: '#ffffff' },
  });
  res.set('Content-Type', 'image/svg+xml; charset=utf-8');
  disposition(res, `${link.slug}.svg`, req.query.download);
  res.send(svg);
});
// PNG для растровых нужд / быстрого шаринга
app.get('/api/links/:id/qr.png', auth, async (req, res) => {
  const link = q.getById.get(Number(req.params.id));
  if (!link) return res.status(404).send('Не найдено');
  const png = await QRCode.toBuffer(shortUrl(link.slug), {
    width: 1024, margin: 2, color: { dark: '#000000', light: '#ffffff' },
  });
  res.set('Content-Type', 'image/png');
  disposition(res, `${link.slug}.png`, req.query.download);
  res.send(png);
});

// =========================================================================
//  4. АНАЛИТИКА ПО SLUG (как на скриншоте: по дням + сводка)
// =========================================================================
app.get('/api/stats/:slug', auth, (req, res) => {
  const link = q.getBySlug.get(req.params.slug);
  if (!link) return res.status(404).json({ error: 'Не найдено' });

  const from = req.query.from || '2000-01-01';
  const to   = req.query.to   || todayISO();

  const series = q.byDay.all(link.slug, from, to);
  const total  = q.totalInRange.get(link.slug, from, to).total;
  const days   = Math.max(1,
    Math.round((new Date(to) - new Date(from)) / 86400000) + 1);

  res.json({
    slug: link.slug,
    name: link.name,
    short_url: shortUrl(link.slug),
    period: { from, to, days },
    total,
    avg_per_day: +(total / days).toFixed(2),
    series, // [{ day, count }]
    breakdown: {
      device:  q.breakdown('device').all(link.slug, from, to),
      os:      q.breakdown('os').all(link.slug, from, to),
      browser: q.breakdown('browser').all(link.slug, from, to),
      referer: q.breakdown('referer').all(link.slug, from, to),
    },
  });
});

// =========================================================================
//  5. АДМИНКА (статические файлы)
// =========================================================================
app.use(express.static(join(__dirname, 'public')));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  Jura Links запущен`);
  console.log(`  Админка:        ${BASE_URL}/`);
  console.log(`  Короткие ссылки: ${BASE_URL}/r/<slug>`);
  if (ADMIN_TOKEN) console.log(`  Защита API:      включена (x-admin-token)`);
  else console.log(`  Защита API:      ВЫКЛЮЧЕНА (задайте ADMIN_TOKEN на проде)`);
  console.log('');
});
