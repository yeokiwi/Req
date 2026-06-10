# ---- build stage ----
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile=false --filter @req/server --filter @req/shared
COPY packages/shared packages/shared
COPY apps/server apps/server
RUN cd apps/server && npx prisma generate && npx tsc -p tsconfig.build.json

# ---- runtime stage ----
FROM node:22-alpine
RUN corepack enable
WORKDIR /repo
ENV NODE_ENV=production
COPY --from=build /repo/package.json /repo/pnpm-workspace.yaml /repo/tsconfig.base.json ./
COPY --from=build /repo/packages/shared packages/shared
COPY --from=build /repo/apps/server/package.json apps/server/
COPY --from=build /repo/apps/server/prisma apps/server/prisma
COPY --from=build /repo/apps/server/dist apps/server/dist
RUN pnpm install --prod --filter @req/server --filter @req/shared && \
    cd apps/server && npx prisma generate
WORKDIR /repo/apps/server
EXPOSE 3000
# Apply migrations then start the API
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
