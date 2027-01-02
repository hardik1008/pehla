# Build from the repository root: docker build -f apps/admin/Dockerfile --build-arg API_URL=http://api:4000 .
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/web-ui/package.json packages/web-ui/
COPY apps/admin/package.json apps/admin/
RUN pnpm install --frozen-lockfile --filter @cashvapas/admin...
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/admin apps/admin
# Everything here is baked in at build time.
ARG APP_ENV=production
ENV APP_ENV=$APP_ENV
ARG API_URL
ARG NEXT_PUBLIC_SITE_URL
ENV API_URL=$API_URL NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN pnpm --filter @cashvapas/admin build
FROM node:22-slim
WORKDIR /app
ARG APP_ENV=production
ENV APP_ENV=$APP_ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3001
COPY --from=build /app/apps/admin/.next/standalone ./
COPY --from=build /app/apps/admin/.next/static apps/admin/.next/static
COPY --from=build /app/apps/admin/public apps/admin/public
USER node
EXPOSE 3001
CMD ["node", "apps/admin/server.js"]
