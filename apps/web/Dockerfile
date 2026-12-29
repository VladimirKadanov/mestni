# Build from the repository root:  docker build -f apps/web/Dockerfile .
FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/api-contract/package.json packages/api-contract/
COPY packages/ui/package.json packages/ui/
RUN pnpm install --frozen-lockfile --filter @mestni/web...
COPY packages packages
COPY apps/web apps/web
# Words, formatting and form checks shared with the app; the legal texts.
COPY apps/mobile/src/i18n apps/mobile/src/i18n
COPY apps/mobile/src/lib apps/mobile/src/lib
COPY site/src site/src
RUN pnpm --filter @mestni/web build

FROM node:24-alpine
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3001 HOSTNAME=0.0.0.0
# "Today" and "yesterday" are said by the clock in Bulgaria.
ENV TZ=Europe/Sofia
WORKDIR /repo
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static apps/web/.next/static
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3001/health || exit 1
CMD ["node", "apps/web/server.js"]
