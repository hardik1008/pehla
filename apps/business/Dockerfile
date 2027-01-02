# Build from the repository root: docker build -f apps/business/Dockerfile --build-arg API_URL=http://api:4000 .
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/web-ui/package.json packages/web-ui/
COPY apps/business/package.json apps/business/
RUN pnpm install --frozen-lockfile --filter @cashvapas/business...
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/business apps/business
# Everything here is baked in at build time.
ARG APP_ENV=production
ENV APP_ENV=$APP_ENV
ARG API_URL
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SUPPORT_EMAIL
ENV API_URL=$API_URL NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_SUPPORT_EMAIL=$NEXT_PUBLIC_SUPPORT_EMAIL
RUN pnpm --filter @cashvapas/business build
FROM node:22-slim
WORKDIR /app
ARG APP_ENV=production
ENV APP_ENV=$APP_ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3002
COPY --from=build /app/apps/business/.next/standalone ./
COPY --from=build /app/apps/business/.next/static apps/business/.next/static
COPY --from=build /app/apps/business/public apps/business/public
USER node
EXPOSE 3002
CMD ["node", "apps/business/server.js"]
