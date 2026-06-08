FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-fund --no-audit
FROM dependencies AS checks
COPY . .
RUN npx prisma generate
RUN npm run lint && npm run typecheck && npm test && npm run build
FROM checks AS local
ENV NODE_ENV=production
RUN chown -R node:node /app/prisma
USER node
EXPOSE 3000
CMD ["sh", "-ec", "npx prisma migrate deploy && npm start"]
