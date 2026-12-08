# Consultoria Place2u (Agenda) — API + site num container só (a API serve o front via WEB_DIST)
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/domain/package.json packages/domain/
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
# ffmpeg: junta as partes de uma gravação de reunião que caiu no meio (e normaliza o áudio para a transcrição)
RUN apk add --no-cache ffmpeg
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3110 WEB_DIST=/app/apps/web/dist UPLOAD_DIR=/app/data/uploads
COPY --from=build /app /app
WORKDIR /app/apps/api
EXPOSE 3110
CMD ["node", "dist/server.js"]
