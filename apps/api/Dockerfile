# Build from the repository root:  docker build -f apps/api/Dockerfile .
FROM node:24-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/api-contract/package.json packages/api-contract/
RUN pnpm install --frozen-lockfile --filter @mestni/api...
COPY apps/api apps/api
COPY packages/api-contract packages/api-contract
RUN pnpm --filter @mestni/api build \
 && pnpm deploy --filter @mestni/api --prod --legacy /out

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /repo/apps/api
COPY --from=build /out ./
COPY --from=build /repo/apps/api/dist ./dist
COPY apps/api/migrations ./migrations
COPY packages/api-contract/openapi.yaml /repo/packages/api-contract/openapi.yaml
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:3000/v1/health || exit 1
CMD ["node", "dist/server.js"]
