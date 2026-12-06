# ==============================================================================
# Build Stage: Maven + Eclipse Temurin JDK 21
# ==============================================================================
FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder

WORKDIR /app

# Cache dependency layer
COPY pom.xml .
RUN mvn dependency:go-offline -B || true

# Copy source code and package application
COPY src/ ./src/
RUN mvn clean package -DskipTests

# ==============================================================================
# Runtime Stage: Eclipse Temurin JDK 21 Alpine + Sandboxed Judge Toolchains
# ==============================================================================
FROM eclipse-temurin:21-jdk-alpine AS runtime

WORKDIR /app

# Install PDFBox fonts, execution toolchains, bubblewrap, and prlimit
RUN apk add --no-cache fontconfig ttf-dejavu bubblewrap util-linux python3 g++ nodejs

# Create unprivileged system group and user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

# Create persistent data directory with proper ownership
RUN mkdir -p /app/data && chown -R appuser:appgroup /app

# Copy compiled jar from builder
COPY --from=builder /app/target/*.jar app.jar
RUN chown appuser:appgroup /app/app.jar

# Switch to unprivileged user
USER appuser

# Expose Spring Boot HTTP port
EXPOSE 8080

# Environment variables with sensible defaults
ENV SERVER_PORT=8080
ENV SPRING_DATASOURCE_URL=jdbc:h2:file:/app/data/leetcode_db;AUTO_SERVER=TRUE

# Declare persistent data volume
VOLUME /app/data

# Healthcheck checking the public unauthenticated health endpoint
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://127.0.0.1:8080/api/health || exit 1

ENTRYPOINT ["java", "-XX:+UseG1GC", "-XX:MaxRAMPercentage=75.0", "-jar", "app.jar"]
