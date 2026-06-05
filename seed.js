// seed.js — наполняет базу примерами ссылок и переходами (для демонстрации)
import { db, q } from './db.js';

const links = [
  { slug: 'flyer_client', url: 'https://jura.tj/promo/flyer', name: 'Флаер для клиентов',
    description: 'Раздаточный флаер с промокодом на первую поездку', city: 'Душанбе', material_type: 'Флаер' },
  { slug: 'client-poster', url: 'https://jura.tj/promo/poster', name: 'Клиентский постер',
    description: 'Постер А3 в точках выдачи и кафе', city: 'Душанбе', material_type: 'Постер' },
  { slug: 'podgolovnik_komfort_auto', url: 'https://jura.tj/tariff/komfort', name: 'Подголовник «Комфорт»',
    description: 'Карточка на подголовнике о тарифе Комфорт-авто', city: 'Худжанд', material_type: 'Подголовник' },
  { slug: 'app', url: 'https://jura.tj/app', name: 'Ссылка на приложение',
    description: 'Универсальная ссылка на установку приложения', city: 'Душанбе', material_type: 'Приложение' },
  { slug: 'target_driver', url: 'https://jura.tj/drivers', name: 'Таргет для водителей',
    description: 'Реклама набора водителей в соцсетях', city: 'Худжанд', material_type: 'Баннер' },
];

for (const l of links) {
  if (!q.getBySlug.get(l.slug)) q.insertLink.run(l);
}

// Синтетические переходы за последние 30 дней
const devices = ['mobile', 'desktop', 'tablet'];
const oss = ['iOS', 'Android', 'Windows', 'macOS'];
const browsers = ['Chrome', 'Safari', 'Firefox', 'Edge'];
const referers = ['https://instagram.com', 'https://t.me', 'https://facebook.com', ''];

const pick = (a) => a[Math.floor(Math.random() * a.length)];

for (const l of links) {
  for (let d = 30; d >= 0; d--) {
    const n = Math.floor(Math.random() * (l.slug === 'flyer_client' ? 25 : 8));
    for (let i = 0; i < n; i++) {
      const day = new Date(); day.setDate(day.getDate() - d);
      day.setHours(Math.floor(Math.random() * 24));
      q.insertClick.run({
        slug: l.slug, ts: day.toISOString(), ip: '0.0.0.0', country: '',
        device: pick(devices), os: pick(oss), browser: pick(browsers), referer: pick(referers),
      });
    }
  }
}

console.log('База наполнена примерами:', links.length, 'ссылок + переходы.');
