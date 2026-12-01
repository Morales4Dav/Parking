# Alternativa si el servidor no puede tener Node.js 22: usar Docker.
#   docker build -t viprojectcam -f server/Dockerfile .
#   docker run -d --name viprojectcam -p 8080:8080 -v /opt/viprojectcam/data:/app/data \
#     -e ADMIN_EMAILS=tu.email@visiotechsecurity.com viprojectcam
FROM node:22-alpine
WORKDIR /app
COPY server/ ./server/
COPY dist/ ./dist/
ENV PORT=8080 DATA_DIR=/app/data STATIC_DIR=/app/dist
EXPOSE 8080
CMD ["node", "--no-warnings", "server/server.mjs"]
