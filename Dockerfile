# BLUEMOTION OS — imagem de produção
#
# Alvos:
#   app (padrão, último estágio) → imagem completa: servidor web, worker de automações e migrações.
#        É a usada na Railway, que não permite escolher o alvo de um Dockerfile:
#          web    → comando padrão (node .next/standalone/server.js) + pré-deploy `npm run setup`
#          worker → comando `npm run worker`
#   web  → servidor Next.js "standalone" enxuto (só o necessário para servir), usado no docker-compose.
#
# Build:  docker build -t bluemotion-os .            (alvo app)
#         docker build --target web -t bluemotion-os-web .

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
# O servidor standalone não inclui os arquivos estáticos: copiados para dentro dele aqui,
# para que os dois alvos sirvam CSS/JS/fontes sem passo extra.
RUN npm run build \
 && cp -r .next/static .next/standalone/.next/static \
 && if [ -d public ]; then cp -r public .next/standalone/public; fi

FROM node:22-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN useradd --system --uid 1001 nextjs
COPY --from=build --chown=nextjs /app/.next/standalone ./
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]

# Só dependências de produção (tsx e dotenv estão nelas: worker e migrações rodam o TypeScript direto).
FROM node:22-bookworm-slim AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-bookworm-slim AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN useradd --system --uid 1001 app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/package.json /app/package-lock.json /app/tsconfig.json ./
COPY --from=build /app/src ./src
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/.next/standalone ./.next/standalone
# Usuário sem privilégios; só o cache do Next precisa de escrita.
RUN mkdir -p .next/standalone/.next/cache && chown -R app .next/standalone/.next/cache
USER app
EXPOSE 3000
CMD ["node", ".next/standalone/server.js"]
