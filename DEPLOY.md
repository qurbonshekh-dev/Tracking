# Деплой Jura Links (чтобы данные сохранялись)

Вся база — это один файл `links.db`. Главное правило: **папка с базой должна
лежать на постоянном диске (volume), который переживает передеплой**, и её нужно
бэкапить. Путь к базе настраивается переменной `DATA_DIR`.

Ниже два проверенных пути. Выберите один.

---

## Вариант A — Railway (проще всего, без сервера и команд)

Подходит, если не хотите возиться с Linux. Деплой из GitHub за несколько кликов.

1. Залейте проект в репозиторий GitHub (`git init`, коммит, push).
2. На railway.app → **New Project → Deploy from GitHub repo** → выберите репозиторий.
   Railway сам увидит `Dockerfile` и соберёт образ.
3. **Добавьте постоянный том (Volume)** — это ключевой шаг для сохранности данных:
   в сервисе → **Volumes → New Volume**, точка монтирования: `/data`.
4. В **Variables** задайте переменные окружения:
   - `BASE_URL = https://jura.tj` (ваш домен)
   - `ADMIN_TOKEN = <длинный_секрет>` (защита админки)
   - `DATA_DIR = /data` (совпадает с точкой монтирования тома)
5. **Settings → Networking → Custom Domain** → добавьте `jura.tj`, пропишите в DNS
   CNAME, который покажет Railway. SSL подключится автоматически.

После этого данные лежат на томе `/data` и не теряются при обновлениях.
> Тот же принцип у Railway описан для SQLite-приложений: данные хранятся в одной
> папке, которую нужно смонтировать как постоянный том.

**Render** работает аналогично (Dockerfile + Persistent Disk на платном тарифе);
на бесплатном тарифе сервис «засыпает» при простое и медленно стартует — для боевого
сервиса берите платный, чтобы не было задержек и был постоянный диск.

---

## Вариант B — свой VPS (полный контроль, дешевле всего на длинной дистанции)

Подходит, если хотите всё держать у себя (Hetzner, DigitalOcean, локальный провайдер).
SQLite-файл просто лежит на диске сервера.

```bash
# на сервере (Ubuntu)
# 1) Node 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
sudo apt-get install -y nodejs nginx

# 2) Код + зависимости
git clone <ваш-репозиторий> jura-links && cd jura-links
npm install --omit=dev

# 3) Запуск под управлением pm2 (автоперезапуск)
sudo npm i -g pm2
DATA_DIR=/var/lib/jura-links \
BASE_URL=https://jura.tj \
ADMIN_TOKEN=ваш-секрет \
pm2 start "node --experimental-sqlite server.js" --name jura-links
pm2 save && pm2 startup
```

4. **Nginx** как реверс-прокси на порт 3000 + **SSL** через certbot:
```nginx
server {
  server_name jura.tj;
  location / { proxy_pass http://127.0.0.1:3000; proxy_set_header Host $host;
               proxy_set_header X-Forwarded-For $remote_addr; }
}
```
```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d jura.tj
```
База будет в `/var/lib/jura-links/links.db` — вне папки кода, переживает обновления.

> Альтернатива «как Railway, но на своём сервере» — панель **Coolify** (self-hosted,
> деплой из GitHub через UI). Удобно, но вы сами отвечаете за обновления безопасности.

---

## Бэкап (обязательно при любом варианте)

SQLite — это один файл, бэкап делается копированием. Поставьте задачу в cron:

```bash
# ежедневный бэкап в 3:00
0 3 * * * cp /var/lib/jura-links/links.db /var/backups/links-$(date +\%F).db
```
На Railway/Render периодически скачивайте `links.db` с тома (или подключите внешнее
хранилище). Храните несколько последних копий.

---

## Когда перерастёте SQLite

SQLite отлично держит тысячи переходов в день и один сервер. Если понадобится
несколько серверов или очень большая нагрузка — переходите на PostgreSQL
(Neon, Supabase, Railway Postgres): меняется только слой `db.js`, остальная логика
и интерфейс остаются прежними.
