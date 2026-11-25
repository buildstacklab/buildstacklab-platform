#!/usr/bin/env bash
# ==============================================================================
# BuildStackLab Platform Daemon Manager
# Controls native systemd services: backend, frontend, and tunnel
# ==============================================================================

SERVICES=(buildstacklab-backend.service buildstacklab-frontend.service buildstacklab-tunnel.service)

start_services() {
    echo "=================================================="
    echo "Starting BuildStackLab Platform via systemd..."
    echo "=================================================="
    systemctl --user start "${SERVICES[@]}"
    sleep 2
    check_status
}

stop_services() {
    echo "Stopping BuildStackLab Platform..."
    systemctl --user stop "${SERVICES[@]}"
    echo "All services stopped."
}

restart_services() {
    echo "Restarting BuildStackLab Platform..."
    systemctl --user restart "${SERVICES[@]}"
    sleep 2
    check_status
}

check_status() {
    echo "=================================================="
    echo "BuildStackLab Service Status (systemd):"
    echo "=================================================="

    for svc in "${SERVICES[@]}"; do
        STATUS=$(systemctl --user is-active "$svc" 2>/dev/null || echo "inactive")
        if [ "$STATUS" = "active" ]; then
            echo "🟢 $svc: RUNNING (active)"
        else
            echo "🔴 $svc: STOPPED ($STATUS)"
        fi
    done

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
        restart_services
        ;;
    status)
        check_status
        ;;
    *)
        echo "Usage: $0 {start|stop|restart|status}"
        exit 1
        ;;
esac
