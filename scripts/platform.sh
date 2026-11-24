#!/usr/bin/env bash
# ==============================================================================
# BuildStackLab Platform Daemon Manager
# Controls: Spring Boot (8080), React/Vite (5173), and Cloudflare Tunnel
# ==============================================================================

# Ensure full developer PATH is available in systemd/cron/subshells
export PATH="/home/pavan/.nvm/versions/node/v24.15.0/bin:/home/pavan/.sdkman/candidates/java/current/bin:/home/pavan/.local/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

ROOT_DIR="/home/pavan/Documents/Learning"
BACKEND_DIR="$ROOT_DIR/problem-service"
LOG_DIR="/home/pavan/.buildstacklab/logs"
PID_DIR="/home/pavan/.buildstacklab/run"

mkdir -p "$LOG_DIR" "$PID_DIR"

CF_TOKEN="eyJhIjoiYTVjNTQxNGUwMmZkN2IwMjFiMDdiMmU3ZTZlMmY3YWUiLCJ0IjoiMjlmYzYwZGMtZWQwOS00MDVlLWE3NDktMmJiMzE3YmNlNmI3IiwicyI6Ik5UZzNZV0U1WWpndFlqWTRaUzAwT1dSbUxUazVZamd0WTJVd01HUXlPR0ppWlRCaCJ9"

is_port_in_use() {
    local port=$1
    ss -tulpn | grep -q ":$port "
}

start_services() {
    echo "=================================================="
    echo "Starting BuildStackLab Platform..."
    echo "=================================================="

    # 1. Start Spring Boot Backend
    if is_port_in_use 8080; then
        echo "✅ Backend (Spring Boot) is already active on port 8080."
    else
        echo "🚀 Starting Spring Boot Backend on port 8080..."
        cd "$BACKEND_DIR" || exit 1
        nohup java -XX:+UseG1GC -jar "$BACKEND_DIR/target/problem-service-0.0.1-SNAPSHOT.jar" \
            > "$LOG_DIR/backend.log" 2>&1 &
        echo $! > "$PID_DIR/backend.pid"
        echo "   PID: $(cat "$PID_DIR/backend.pid") -> Log: $LOG_DIR/backend.log"
    fi

    # 2. Start Vite React Frontend
    if is_port_in_use 5173; then
        echo "✅ Frontend (Vite) is already active on port 5173."
    else
        echo "🚀 Starting Vite Frontend on port 5173..."
        cd "$ROOT_DIR" || exit 1
        nohup npm run dev -- --host 0.0.0.0 --port 5173 \
            > "$LOG_DIR/frontend.log" 2>&1 &
        echo $! > "$PID_DIR/frontend.pid"
        echo "   PID: $(cat "$PID_DIR/frontend.pid") -> Log: $LOG_DIR/frontend.log"
    fi

    # 3. Start Cloudflare Tunnel
    if pgrep -f "cloudflared tunnel run" > /dev/null; then
        echo "✅ Cloudflare Tunnel is already active and routing traffic."
    else
        echo "🚀 Starting Cloudflare Tunnel for https://buildstacklab.space..."
        nohup /home/pavan/.local/bin/cloudflared tunnel run --token "$CF_TOKEN" \
            > "$LOG_DIR/tunnel.log" 2>&1 &
        echo $! > "$PID_DIR/tunnel.pid"
        echo "   PID: $(cat "$PID_DIR/tunnel.pid") -> Log: $LOG_DIR/tunnel.log"
    fi

    echo "=================================================="
    echo "BuildStackLab is live at: https://buildstacklab.space"
    echo "=================================================="
}

stop_services() {
    echo "Stopping BuildStackLab Platform..."

    # Stop Cloudflare tunnel
    pkill -f "cloudflared tunnel run" 2>/dev/null && echo "🛑 Stopped Cloudflare Tunnel."
    [ -f "$PID_DIR/tunnel.pid" ] && rm -f "$PID_DIR/tunnel.pid"

    # Stop Frontend
    if [ -f "$PID_DIR/frontend.pid" ]; then
        kill "$(cat "$PID_DIR/frontend.pid")" 2>/dev/null && echo "🛑 Stopped Frontend."
        rm -f "$PID_DIR/frontend.pid"
    fi
    pkill -f "vite --host" 2>/dev/null

    # Stop Backend
    if [ -f "$PID_DIR/backend.pid" ]; then
        kill "$(cat "$PID_DIR/backend.pid")" 2>/dev/null && echo "🛑 Stopped Backend."
        rm -f "$PID_DIR/backend.pid"
    fi
    pkill -f "problem-service-0.0.1-SNAPSHOT.jar" 2>/dev/null

    echo "All services stopped."
}

check_status() {
    echo "=================================================="
    echo "BuildStackLab Service Status:"
    echo "=================================================="

    if is_port_in_use 8080; then
        echo "🟢 Backend (Spring Boot 8080): RUNNING"
    else
        echo "🔴 Backend (Spring Boot 8080): STOPPED"
    fi

    if is_port_in_use 5173; then
        echo "🟢 Frontend (Vite React 5173): RUNNING"
    else
        echo "🔴 Frontend (Vite React 5173): STOPPED"
    fi

    if pgrep -f "cloudflared tunnel run" > /dev/null; then
        echo "🟢 Cloudflare Tunnel: CONNECTED"
    else
        echo "🔴 Cloudflare Tunnel: STOPPED"
    fi

    echo "--------------------------------------------------"
    HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" https://buildstacklab.space/ || echo "000")
    if [ "$HTTP_CODE" = "200" ]; then
        echo "🌐 Public Domain (https://buildstacklab.space): ONLINE (HTTP 200 OK)"
    else
        echo "⚠️ Public Domain (https://buildstacklab.space): Status $HTTP_CODE"
    fi
    echo "=================================================="
}

case "$1" in
    start)
        start_services
        ;;
    stop)
        stop_services
        ;;
    restart)
        stop_services
        sleep 2
        start_services
        ;;
    status)
        check_status
        ;;
    *)
        echo "Usage: $0 {start|stop|restart|status}"
        exit 1
        ;;
esac
