# The API and the worker are one image: `node dist/main.js` or `node dist/worker.js`.
# Build from the repository's root: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN pnpm install --frozen-lockfile --filter '@nexa/api...' --filter '@nexa/api-contract'
RUN pnpm --filter @nexa/api generate && pnpm --filter @nexa/api build
RUN pnpm --filter @nexa/api deploy --legacy --prod /out

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/apps/api/contract ./contract
USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s \
  CMD wget -qO- "http://127.0.0.1:${PORT:-4000}/health" || exit 1
CMD ["node", "dist/main.js"]
