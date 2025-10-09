# syntax=docker/dockerfile:1.6

FROM oven/bun:1 AS base
WORKDIR /app

# Install dependencies separately to leverage build cache
COPY package.json package-lock.json* bun.lockb* tsconfig.json* ./
RUN bun install --frozen-lockfile

FROM base AS dev
ENV NODE_ENV=development
COPY . .
CMD ["bun", "run", "dev"]

FROM base AS prod
ENV NODE_ENV=production
COPY . .
RUN bun run build
CMD ["bun", "run", "start"]
