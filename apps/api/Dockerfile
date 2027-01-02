# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @cashvapas/api...
COPY packages/shared packages/shared
COPY apps/api apps/api
ARG APP_ENV=production
RUN pnpm --filter @cashvapas/api build
# Only a staging image can add sample data. A production image doesn't contain it at all.
RUN if [ "$APP_ENV" = staging ]; then pnpm --filter @cashvapas/api build:samples; fi
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --prod --filter @cashvapas/api --config.node-linker=isolated && rm -rf /root/.local/share/pnpm /root/.cache
COPY --from=build /app/apps/api/dist apps/api/dist
COPY apps/api/migrations apps/api/migrations
USER node
WORKDIR /app/apps/api
EXPOSE 4000
CMD ["node", "dist/server.js"]
