FROM node:22-alpine

ENV NODE_ENV=production
ENV PORT=3000
ENV MAILPILOT_DB=/var/data/mailpilot.sqlite

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server ./server
COPY public ./public
COPY scripts/check.js ./scripts/
COPY scripts/restore-sqlite-backup.js ./scripts/

RUN mkdir -p /var/data

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--require", "./server/instrumentation.js", "server/server.js"]
