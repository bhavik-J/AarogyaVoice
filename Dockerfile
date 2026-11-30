# Build the app, then run it with a tiny Node server. No keys needed to start.
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/dist ./dist
COPY server.js package.json ./
EXPOSE 3000
USER node
CMD ["node", "server.js"]
