FROM node:22-bookworm-slim AS client
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY public ./public
RUN npm run build

FROM maven:3-eclipse-temurin-21-noble AS server
WORKDIR /build/backend
COPY backend/pom.xml ./
COPY backend/src/main ./src/main
COPY --from=client /build/dist /build/dist
RUN mvn -B -ntp -Dmaven.test.skip=true package

FROM eclipse-temurin:21-jre-noble
WORKDIR /app
RUN set -eu; if ! command -v curl || ! command -v tar; then apt-get update && apt-get install -y --no-install-recommends curl tar; fi; mkdir -p /data/photos && chown 10001:10001 /data/photos
COPY --from=server /build/backend/target/travel-archive-*.jar /app/app.jar
ENV UPLOAD_DIR=/data/photos
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-Djava.awt.headless=true", "-jar", "/app/app.jar"]
