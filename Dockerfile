# syntax=docker/dockerfile:1

# LeetPrep in local mode: Next standalone server + SQLite (better-sqlite3).
# Every stage uses the same Debian (glibc) Node image, so the native SQLite module
# installed in the builder matches the runtime's libc and CPU architecture.
ARG NODE_IMAGE=node:22-bookworm-slim

# --- Dependencies -------------------------------------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
# Toolchain for better-sqlite3: npm runs node-gyp on install. It uses the package's
# bundled prebuilt binary when there is one for this platform (linux x64/arm64) and
# compiles SQLite from source otherwise.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# --- Build --------------------------------------------------------------------
FROM ${NODE_IMAGE} AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# LEETPREP_STANDALONE=1 turns on `output: 'standalone'` (see next.config.mjs).
# No Firebase/Supabase values are needed: local mode never loads Firebase, and the
# build does not read them.
ENV LEETPREP_STANDALONE=1 \
    NEXT_TELEMETRY_DISABLED=1
# If node-gyp compiled better-sqlite3 (no prebuilt binary for this platform), the
# binary is in build/Release, which output tracing doesn't pick up: copy it over.
RUN npm run build \
  && if [ -f node_modules/better-sqlite3/build/Release/better_sqlite3.node ]; then \
       mkdir -p .next/standalone/node_modules/better-sqlite3/build \
       && cp -r node_modules/better-sqlite3/build/Release .next/standalone/node_modules/better-sqlite3/build/; \
     fi

# --- Runtime ------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
# HOSTNAME=0.0.0.0: listen on every interface inside the container (Docker sets
# HOSTNAME to the container ID otherwise); docker-compose.yml publishes the port on
# the host's loopback only.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    LEETPREP_MODE=local \
    LEETPREP_DB_PATH=/app/data/leetprep.db \
    HOSTNAME=0.0.0.0 \
    PORT=3000

COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# Fail the image build, not the first request, if the SQLite binding can't load here.
RUN node -e "new (require('better-sqlite3'))(':memory:').close()" \
  && mkdir -p /app/data \
  && chown node:node /app/data

EXPOSE 3000
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server.js"]
