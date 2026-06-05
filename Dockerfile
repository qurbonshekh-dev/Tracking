# Dockerfile — образ для деплоя на любой платформе
FROM node:22-alpine

WORKDIR /app

# Сначала зависимости (кэшируется отдельным слоем)
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

# Затем код
COPY . .

# База лежит на постоянном томе, смонтированном в /data
ENV DATA_DIR=/data
ENV PORT=3000
VOLUME ["/data"]
EXPOSE 3000

# node:sqlite требует флага --experimental-sqlite
CMD ["node", "--experimental-sqlite", "server.js"]
