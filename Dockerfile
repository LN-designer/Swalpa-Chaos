FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
# Registrations and ID photos live in one SQLite file. Point DATABASE_PATH at a persistent disk.
EXPOSE 10000
CMD ["node", "server.js"]
