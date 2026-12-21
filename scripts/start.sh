#!/bin/sh
set -eu
if [ ! -e /lib/libssl.so.3 ]; then ln -s /usr/lib/libssl.so.3 /lib/libssl.so.3; fi
export STUDIO_PASSWORD="$(cat /keys/password)"
export DATABASE_URL="postgresql://studio:$(cat /keys/postgres)@db:5432/studio"
export GOOGLE_CLIENT_ID="$(cat /keys/google-client 2>/dev/null || true)"
export HOSTNAME=127.0.0.1 PORT=3000 NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
export STUDIO_VERSION="$(cat /releases/current)"
echo "$STUDIO_VERSION" | grep -Eq '^[a-f0-9]{64}$'
cd /releases
echo "$STUDIO_VERSION  $STUDIO_VERSION.tgz" | sha256sum -c -
mkdir -p "/tmp/$STUDIO_VERSION"
cd "/tmp/$STUDIO_VERSION"
tar xzf "/releases/$STUDIO_VERSION.tgz"
node node_modules/prisma/build/index.js migrate deploy
node gateway.cjs &
gateway=$!
node server.js &
server=$!
trap 'kill "$server" "$gateway" 2>/dev/null || true; exit 0' TERM INT
while kill -0 "$server" && kill -0 "$gateway"; do
 sleep 15
 if [ "$(cat /releases/current)" != "$STUDIO_VERSION" ]; then
   kill "$server" "$gateway" || true
   wait "$server" || true
   exit 0
 fi
done
exit 1
