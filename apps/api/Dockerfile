FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
RUN npm ci --omit=dev --workspace=@poupafy/api
COPY apps/api ./apps/api
COPY packages/contracts ./packages/contracts
USER node
EXPOSE 8080
CMD ["node", "apps/api/src/server.js"]
