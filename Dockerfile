FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS build
COPY . .
RUN npm ci --ignore-scripts --no-fund --no-audit \
    && npm run build \
    && npm ci --workspace @unfold/indexer --workspace @unfold/storage --omit=dev --ignore-scripts --no-fund --no-audit \
    && mkdir -p /runtime/app/apps/indexer /runtime/app/packages/storage \
    && mv apps/web/.next/standalone /runtime/web \
    && mv apps/web/.next/static /runtime/web/apps/web/.next/static \
    && mv packages/github /runtime/app/packages/github \
    && mv node_modules /runtime/app/ \
    && mv apps/indexer/package.json apps/indexer/dist /runtime/app/apps/indexer/ \
    && mv packages/storage/package.json packages/storage/dist packages/storage/migrations /runtime/app/packages/storage/ \
    && chmod -R a+rX /runtime \
    && rm -rf /root/.npm apps/web/.next/cache

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /runtime/ /
USER node
