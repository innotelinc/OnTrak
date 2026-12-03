# G0DM0D3 — no dependencies, so the image is the runtime and three files.
#
# The app is ESM and reads its page at start-up, so `src/` and `public/` ship
# together; there is nothing to install and nothing to compile.
#
# The stage is named even though it is the only one: both publishers
# (`publish.yml` and `scripts/publish-images.sh`) target a stage by name rather
# than taking whichever `FROM` is last, so the image a release publishes is the
# image the family file runs.
FROM node:24-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080

COPY package.json ./
COPY src ./src
COPY public ./public

# The one thing this process keeps across a restart is the map from a studio
# conversation to the Genie session that continues it (`agent-bridge.js`). The
# volume is mounted here, and it has to be the runtime user's to write.
RUN mkdir -p /app/data && chown node:node /app/data

# Nothing else here writes to disk, so the process runs as the image's own user.
USER node

EXPOSE 8080

# The same liveness path the family portal probes.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health || exit 1

CMD ["node", "src/app.js"]
