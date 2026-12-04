FROM node:24-alpine

WORKDIR /app

# Install production dependencies first so this layer is cached
# until package.json / package-lock.json change.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# App source (node_modules, .env, .git are excluded via .dockerignore)
COPY --chown=node:node . .

ENV NODE_ENV=production
EXPOSE 3000

# Run as the unprivileged user bundled with the node image
USER node

CMD ["node", "server.js"]
