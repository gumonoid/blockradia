FROM node:25-alpine AS ui
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY app/ app/
COPY components/ components/
COPY lib/ lib/
COPY web/ web/
COPY scripts/build-ui.mjs scripts/build-ui.mjs
RUN npm run build

FROM node:25-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY app/api/explorer/route.ts app/api/explorer/route.ts
COPY lib/solana-throttle.ts lib/solana-throttle.ts
COPY lib/remote-explorer.ts lib/remote-explorer.ts
COPY lib/alchemy.ts lib/alchemy.ts
COPY lib/archive-history.ts lib/archive-history.ts
COPY lib/network-statistics.ts lib/network-statistics.ts
COPY lib/network-fees.ts lib/network-fees.ts
COPY lib/market-data.ts lib/market-data.ts
COPY lib/exchange-candles.ts lib/exchange-candles.ts
COPY lib/ lib/
COPY server/ server/
COPY --from=ui /app/dist/ web-dist/
USER node
ENV NODE_ENV=production PORT=8080 BLOCKRADIA_WEB_DIR=/app/web-dist
EXPOSE 8080
CMD ["node", "--experimental-strip-types", "server/start.mjs"]
