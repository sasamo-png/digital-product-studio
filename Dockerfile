FROM node:22-alpine AS base
RUN ln -sf /usr/lib/libssl.so.3 /lib/libssl.so.3
FROM base AS browser
RUN apk add --no-cache chromium font-noto && mkdir -p /radar/lib /radar/fonts && \
    cp -a /usr/lib/chromium /radar/ && \
    ldd /usr/lib/chromium/chromium | awk '$2=="=>" && $3 ~ /^\/usr\/lib\// { print $3 }' | sort -u | xargs -I '{}' cp -L '{}' /radar/lib/ && \
    cp -L /usr/lib/libnssckbi.so /usr/lib/libsoftokn3.so /usr/lib/libfreebl*.so /radar/lib/ && \
    cp /usr/share/fonts/noto/NotoSans-Regular.ttf /radar/fonts/
# NSS loads its token module dynamically on first TLS use. Chromium's own
# dependency list does not include the SQLite library required by that module.
RUN cp -L /usr/lib/libsqlite3.so.0 /radar/lib/
FROM base AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund
FROM deps AS worker
COPY --from=browser /radar /bundle/radar
COPY scripts/pack-radar.cjs scripts/
COPY scripts/radar-worker.mjs lib/radar-scroll.mjs /bundle/radar/
RUN node scripts/pack-radar.cjs && du -sh /bundle/radar
FROM base AS radar-test
COPY --from=worker /bundle/radar /bundle/radar
WORKDIR /bundle/radar
RUN --network=none LD_LIBRARY_PATH=/bundle/radar/lib ldd lib/libsoftokn3.so
RUN --network=none node --input-type=module -e "import {launch} from './radar-worker.mjs';const {browser}=await launch();console.log(await browser.version());await browser.close()"
FROM deps AS build
COPY --from=radar-test /bundle/radar /bundle/radar
COPY . .
RUN DPS_PACK=1 npm run build
RUN mkdir -p /bundle && cp -R .next/standalone/. /bundle/ && cp -R .next/static /bundle/.next/ && cp -R prisma /bundle/ && cp -R node_modules/prisma node_modules/@prisma node_modules/.prisma /bundle/node_modules/ && cp scripts/gateway.cjs /bundle/ && cd /bundle && tar czf /studio.tgz .
FROM scratch AS export
COPY --from=build /studio.tgz /
FROM base AS runtime
WORKDIR /app
COPY --from=build --chown=node:node /bundle/ .
USER node
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
EXPOSE 3000
CMD ["sh","-c","node node_modules/prisma/build/index.js migrate deploy && exec node server.js"]
