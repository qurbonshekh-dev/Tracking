// db.js — слой работы с базой данных (SQLite, встроенный в Node 22)
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Путь к базе настраивается через DATA_DIR — на хостинге укажите смонтированный том (напр. /data)
const DATA_DIR = process.env.DATA_DIR || join(__dirname, 'data');
mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(join(DATA_DIR, 'links.db'));

// Включаем WAL для скорости и параллельного чтения
db.exec('PRAGMA journal_mode = WAL;');

// --- Схема ---------------------------------------------------------------
db.exec(`
CREATE TABLE IF NOT EXISTS links (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  slug          TEXT UNIQUE NOT NULL,
  url           TEXT NOT NULL,
  name          TEXT NOT NULL DEFAULT '',
  description   TEXT NOT NULL DEFAULT '',
  city          TEXT NOT NULL DEFAULT '',
  material_type TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS clicks (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  slug     TEXT NOT NULL,
  ts       TEXT NOT NULL,           -- ISO-время перехода (UTC)
  ip       TEXT,
  country  TEXT,
  device   TEXT,                    -- mobile / desktop / tablet
  os       TEXT,
  browser  TEXT,
  referer  TEXT
);

CREATE INDEX IF NOT EXISTS idx_clicks_slug ON clicks(slug);
CREATE INDEX IF NOT EXISTS idx_clicks_ts   ON clicks(ts);
`);

// --- Подготовленные запросы ----------------------------------------------
export const q = {
  listLinks: db.prepare(`
    SELECT l.*,
      (SELECT COUNT(*) FROM clicks c WHERE c.slug = l.slug) AS clicks_total
    FROM links l
    ORDER BY l.created_at DESC
  `),
  getBySlug: db.prepare('SELECT * FROM links WHERE slug = ?'),
  getById:   db.prepare('SELECT * FROM links WHERE id = ?'),
  insertLink: db.prepare(`
    INSERT INTO links (slug, url, name, description, city, material_type)
    VALUES (@slug, @url, @name, @description, @city, @material_type)
  `),
  updateLink: db.prepare(`
    UPDATE links SET
      slug = @slug, url = @url, name = @name, description = @description,
      city = @city, material_type = @material_type
    WHERE id = @id
  `),
  deleteLink:  db.prepare('DELETE FROM links WHERE id = ?'),
  deleteClicksBySlug: db.prepare('DELETE FROM clicks WHERE slug = ?'),

  insertClick: db.prepare(`
    INSERT INTO clicks (slug, ts, ip, country, device, os, browser, referer)
    VALUES (@slug, @ts, @ip, @country, @device, @os, @browser, @referer)
  `),

  // Аналитика
  byDay: db.prepare(`
    SELECT date(ts) AS day, COUNT(*) AS count
    FROM clicks
    WHERE slug = ? AND date(ts) BETWEEN ? AND ?
    GROUP BY date(ts)
    ORDER BY day ASC
  `),
  totalInRange: db.prepare(`
    SELECT COUNT(*) AS total FROM clicks
    WHERE slug = ? AND date(ts) BETWEEN ? AND ?
  `),
  breakdown: (field) => db.prepare(`
    SELECT COALESCE(NULLIF(${field}, ''), '—') AS label, COUNT(*) AS count
    FROM clicks
    WHERE slug = ? AND date(ts) BETWEEN ? AND ?
    GROUP BY label ORDER BY count DESC LIMIT 8
  `),
};
