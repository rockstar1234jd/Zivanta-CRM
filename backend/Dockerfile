# Stage 1: Build Spring Boot JAR with Java 21
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /app
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw dependency:go-offline -B
COPY src ./src
RUN ./mvnw package -DskipTests -B

# Stage 2: Minimal production runtime
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup -S zivanta && adduser -S zivanta -G zivanta \
    && mkdir -p /var/zivanta/storage \
    && chown -R zivanta:zivanta /var/zivanta /app

COPY --from=build /app/target/zivanta-crm-*.jar /tmp/app.jar
RUN java -Djarmode=tools -jar /tmp/app.jar extract --destination /app/extracted \
    && rm -f /tmp/app.jar \
    && test -f /app/extracted/app.jar \
    && chown -R zivanta:zivanta /app/extracted

ENV ZIVANTA_STORAGE_PATH=/var/zivanta/storage \
    JAVA_OPTS="-XX:MaxRAMPercentage=75.0 -XX:TieredStopAtLevel=1 -Djava.security.egd=file:/dev/./urandom"

EXPOSE 8080
USER zivanta

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD sh -c 'wget -qO- "http://127.0.0.1:${PORT:-8080}/actuator/health" | grep -q "\"status\":\"UP\""' || exit 1

ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar /app/extracted/app.jar"]
