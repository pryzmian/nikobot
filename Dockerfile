FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY src ./src
RUN pnpm build && pnpm prune --prod

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# Writable by the unprivileged user: Seyfert's command cache (COMMANDS_CACHE_PATH) lives here.
RUN mkdir -p /app/.cache && chown node:node /app/.cache
USER node
CMD ["node", "--enable-source-maps", "dist/index.js"]
