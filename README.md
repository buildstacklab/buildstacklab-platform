# BuildStackLab Platform

An enterprise-grade, full-stack educational and problem-solving platform featuring AI-assisted curriculum synthesis, live code execution, multi-track learning (Algorithms, Systems Internals, Database Engines, System Design), and course document intelligence.

---

## 🏛️ Architecture Overview

* **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Lucide icons, PrismJS.
* **Backend**: Spring Boot 3.3.5, Java 21, Spring Security, JWT authentication, Apache PDFBox.
* **AI Engine**: Groq LPU (`openai/gpt-oss-120b` / `openai/gpt-oss-20b` fallback) for dynamic question, lesson, and test-case generation.
* **Local Neural TTS**: Kokoro-82M (`kokoro-tts` CPU sidecar via `Kokoro-FastAPI`) for zero-cost studio whiteboard narration with word-level alignment timestamps and disk/RAM caching (optional ElevenLabs fallback + browser speech fallback).
* **Database**: PostgreSQL 16 + Flyway migrations in Docker Compose (or embedded H2 for local dev).
* **Reverse Proxy & Web Server**: Nginx with Gzip compression, SPA routing, and API proxying.

---

## 🐳 Quick Start with Docker

The easiest way to run the entire platform (Frontend + Backend + Database) in an isolated containerized environment:

### Prerequisites
- Docker Engine 24+ & Docker Compose v2+

### 1. Launch Platform
```bash
docker compose up --build -d
```

### 2. Access the Application
* **Frontend**: [http://localhost](http://localhost) (or port configured via `PORT` variable)
* **Backend API**: [http://localhost:8080/api](http://localhost:8080/api)
* **H2 Console**: [http://localhost:8080/h2-console](http://localhost:8080/h2-console) (JDBC URL: `jdbc:h2:file:/app/data/leetcode_db`)

### 3. Manage Containers
```bash
# View live logs
docker compose logs -f

# Stop containers without losing database data
docker compose down

# Stop and purge volumes (fresh reset)
docker compose down -v
```

---

## 💻 Local Development (Without Docker)

### Backend (Spring Boot)
Requires Java 21 & Maven 3.9+:
```bash
cd problem-service
mvn clean package -DskipTests
java -jar target/problem-service-0.0.1-SNAPSHOT.jar
```
Backend runs on `http://localhost:8080`.

### Frontend (React + Vite)
Requires Node.js 20+:
```bash
npm install
npm run dev
```
Frontend runs on `http://localhost:5173` and automatically proxies `/api` requests to `http://localhost:8080`.

---

## 🔒 Environment Variables

Key environment variables can be specified in a `.env` file or passed to Docker Compose:

| Variable | Default Value | Description |
|---|---|---|
| `PORT` | `80` | Port on which the Nginx frontend is exposed |
| `GROQ_API_KEY` | *(Configured default)* | Groq API Key for AI synthesis |
| `GROQ_API_MODEL` | `openai/gpt-oss-120b` | Primary LLM for question & testcase generation |
| `GROQ_API_BACKUP_MODEL` | `openai/gpt-oss-20b` | High-availability fallback model |
| `TTS_PROVIDER_ORDER` | `kokoro,elevenlabs` | Ordered TTS fallback chain (`kokoro` local first, optional `elevenlabs`) |
| `KOKORO_TTS_URL` | `http://kokoro-tts:8880` | Internal Docker URL for the local Kokoro CPU TTS service |
| `KOKORO_DEFAULT_VOICE` | `af_heart` | Default Kokoro voice preset (`af_heart`, `af_bella`, `am_michael`, `bf_emma`, etc.) |
| `KOKORO_THREADS` | `4` | CPU PyTorch/OMP thread count for `kokoro-tts` |
| `KOKORO_MEM_LIMIT` | `2048m` | Memory limit for `kokoro-tts` container |
| `SPRING_DATASOURCE_URL` | `jdbc:h2:file:/app/data/leetcode_db;AUTO_SERVER=TRUE` | Database connection string |
| `SPRING_DATASOURCE_USERNAME` | `sa` | Database username |
| `SPRING_DATASOURCE_PASSWORD` | *(empty)* | Database password |
