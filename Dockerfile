# BLUEMOTION OS — imagem de produção
# Dois alvos:
#   web   → servidor Next.js "standalone" (somente o necessário para rodar)
#   tools → dependências completas para migrações, bootstrap e o worker de automações
# Build:  docker build --target web -t bluemotion-os-web .   |   docker build --target tools -t bluemotion-os-tools .
# Railway não possui "build target" por serviço; por isso use um Dockerfile por serviço:
#   Dockerfile.web    → serviço web (stages deps, build, web)
#   Dockerfile.worker → serviço worker + migrações (stages deps, tools)
# Mantenha os três arquivos sincronizados ao alterar qualquer stage.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
RUN npm run build

FROM node:22-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN useradd --system --uid 1001 nextjs
COPY --from=build --chown=nextjs /app/.next/standalone ./
COPY --from=build --chown=nextjs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]

FROM deps AS tools
COPY . .
ENV NODE_ENV=production
RUN useradd --system --uid 1001 app && chown -R app /app
USER app
# Padrão: worker de automações. Para migrar: docker run … bluemotion-os-tools npm run setup
CMD ["npx", "tsx", "src/worker/index.ts"]
