FROM eclipse-temurin:21-jre-noble
WORKDIR /app
RUN set -eu; if ! command -v curl || ! command -v tar; then apt-get update && apt-get install -y --no-install-recommends curl tar; fi; mkdir -p /data/photos && chown 10001:10001 /data/photos
COPY app.jar /app/app.jar
ENV UPLOAD_DIR=/data/photos
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-Djava.awt.headless=true", "-jar", "/app/app.jar"]
