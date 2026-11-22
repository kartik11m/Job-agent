FROM node:22-bookworm-slim
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@10.11.0
COPY package.json pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --no-frozen-lockfile
COPY apps/web apps/web
ENV API_INTERNAL_URL=http://api:8000
RUN pnpm --filter @job-agent/web build
CMD ["pnpm", "--filter", "@job-agent/web", "start"]
