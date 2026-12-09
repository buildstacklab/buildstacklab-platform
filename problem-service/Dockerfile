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

# Install PDFBox fonts, execution toolchains, bubblewrap, prlimit, Tesseract OCR, and Tectonic LaTeX
RUN apk add --no-cache fontconfig ttf-dejavu bubblewrap util-linux python3 g++ nodejs tesseract-ocr tesseract-ocr-data-eng tectonic

# Create unprivileged system group and user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

# Pre-warm Tectonic bundle cache for offline/fast IEEEtran + TikZ research paper compilation
RUN mkdir -p /app/.cache /tmp/tectonic-warmup && \
    printf '%s\n' \
      '\documentclass[10pt,journal,compsoc,onecolumn]{IEEEtran}' \
      '\usepackage[utf8]{inputenc}' \
      '\usepackage{amsmath,amsfonts,amssymb,amsthm,graphicx,cite,textcomp,tikz,booktabs,url}' \
      '\usetikzlibrary{arrows,arrows.meta,positioning,shapes.geometric,calc}' \
      '\begin{document}' \
      '\title{Warmup}\author{BuildStackLab}' \
      '\IEEEtitleabstractindextext{\begin{abstract}Warmup.\end{abstract}\begin{IEEEkeywords}warmup\end{IEEEkeywords}}' \
      '\maketitle\IEEEdisplaynontitleabstractindextext' \
      '\section{S}\begin{tikzpicture}\node[draw]{A};\end{tikzpicture}' \
      '\begin{tabular}{ll}\toprule A&B\\\midrule 1&2\\\bottomrule\end{tabular}' \
      '\begin{footnotesize}\begin{verbatim}code\end{verbatim}\end{footnotesize}' \
      '\end{document}' > /tmp/tectonic-warmup/warmup.tex && \
    XDG_CACHE_HOME=/app/.cache tectonic -o /tmp/tectonic-warmup /tmp/tectonic-warmup/warmup.tex && \
    rm -rf /tmp/tectonic-warmup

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
