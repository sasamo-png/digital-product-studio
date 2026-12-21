FROM node:22-alpine AS base
RUN ln -sf /usr/lib/libssl.so.3 /lib/libssl.so.3
FROM base AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund
FROM deps AS build
COPY . .
RUN DPS_PACK=1 npm run build
RUN mkdir /bundle && cp -R .next/standalone/. /bundle/ && cp -R .next/static /bundle/.next/ && cp -R prisma /bundle/ && cp -R node_modules/prisma node_modules/@prisma node_modules/.prisma /bundle/node_modules/ && cp scripts/gateway.cjs /bundle/ && cd /bundle && tar czf /studio.tgz .
FROM scratch AS export
COPY --from=build /studio.tgz /
FROM base AS runtime
WORKDIR /app
COPY --from=build --chown=node:node /bundle/ .
USER node
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
EXPOSE 3000
CMD ["sh","-c","node node_modules/prisma/build/index.js migrate deploy && exec node server.js"]
