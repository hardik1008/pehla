# Build from the repository root: docker build -f apps/web/Dockerfile --build-arg API_URL=http://api:4000 .
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/web-ui/package.json packages/web-ui/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @cashvapas/web...
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
# Everything here is baked in at build time.
ARG APP_ENV=production
ENV APP_ENV=$APP_ENV
ARG API_URL
ARG SITE_URL
ARG NEXT_PUBLIC_ADMIN_URL
ARG NEXT_PUBLIC_BUSINESS_URL
ARG NEXT_PUBLIC_SUPPORT_EMAIL
ENV API_URL=$API_URL SITE_URL=$SITE_URL NEXT_PUBLIC_ADMIN_URL=$NEXT_PUBLIC_ADMIN_URL NEXT_PUBLIC_BUSINESS_URL=$NEXT_PUBLIC_BUSINESS_URL NEXT_PUBLIC_SUPPORT_EMAIL=$NEXT_PUBLIC_SUPPORT_EMAIL
RUN pnpm --filter @cashvapas/web build
FROM node:22-slim
WORKDIR /app
# Pages are also rendered while running, so it needs these again.
ARG API_URL
ARG SITE_URL
ARG APP_ENV=production
ENV APP_ENV=$APP_ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 API_URL=$API_URL SITE_URL=$SITE_URL
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static apps/web/.next/static
COPY --from=build /app/apps/web/public apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
