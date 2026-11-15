# SkyGen Discord bot. Build:  docker build -t skygen-discord-bot .
# Run (behind Caddy/nginx on the same host - the port stays private to this machine):
#   docker run -d --name skygen-bot --restart unless-stopped --env-file .env -e BRIDGE_HOST=0.0.0.0 \
#     -p 127.0.0.1:8787:8787 -v skygen-bot-data:/app/data skygen-discord-bot
# Without a proxy, publish the port to everyone instead: -p 8787:8787
# BRIDGE_HOST must stay 0.0.0.0 INSIDE the container (127.0.0.1 there is unreachable through -p); the -e above
# wins over a BRIDGE_HOST=127.0.0.1 line in .env. Privacy comes from "-p 127.0.0.1:...", not from BRIDGE_HOST.
# The data volume holds links, the delivery queue and settings - keep it (back it up), never bake it into an image.
FROM node:22-alpine

ENV NODE_ENV=production \
    DATA_DIR=/app/data \
    PORT=8787 \
    BRIDGE_HOST=0.0.0.0 \
    SKYGEN_IN_CONTAINER=1

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY src ./src
# the welcome card's background template (assets/welcome-bg.png); @napi-rs/canvas ships a musl build for alpine
COPY assets ./assets
# the update log the bot posts on start (src/discord/updates.js)
COPY content/changelog.json ./content/changelog.json

RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
VOLUME ["/app/data"]
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/health" || exit 1

# exec form: node is PID 1 and receives SIGTERM directly, so the bot shuts down cleanly on "docker stop".
CMD ["node", "src/index.js"]
