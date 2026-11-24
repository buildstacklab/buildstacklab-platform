# ==============================================================================
# Build Stage: Compile Vite / React Application
# ==============================================================================
FROM node:20-alpine AS build

WORKDIR /app

# Copy dependency manifests first for maximum Docker layer caching
COPY package.json package-lock.json ./

# Install project dependencies cleanly
RUN npm ci

# Copy configuration and source code
COPY index.html vite.config.js tsconfig.json ./
COPY public/ ./public/
COPY src/ ./src/

# Compile production bundle into /app/dist
RUN npm run build

# ==============================================================================
# Production Stage: High-Performance Nginx Web Server
# ==============================================================================
FROM nginx:1.27-alpine AS production

# Purge default static files
RUN rm -rf /usr/share/nginx/html/*

# Copy compiled frontend from build stage
COPY --from=build /app/dist /usr/share/nginx/html

# Copy custom Nginx reverse proxy and caching configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Expose standard HTTP port
EXPOSE 80

# Health check to ensure Nginx is accepting traffic
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
