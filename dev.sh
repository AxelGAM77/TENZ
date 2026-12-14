#!/usr/bin/env bash

set -euo pipefail
cd "$(dirname "$0")"

API_PORT="${API_PORT:-3000}"
WEB_PORT="${WEB_PORT:-8080}"

free_port() {
  local port=$1
  local pids
  pids=$(ss -ltnp 2>/dev/null | grep ":$port " | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u || true)
  if [ -n "${pids}" ]; then
    echo "· Liberando puerto $port (PID: $pids)…"
    kill ${pids} 2>/dev/null || true
    sleep 1
  fi
}

free_port "$API_PORT"
free_port "$WEB_PORT"

if [ ! -f backend/.env ]; then
  echo "Falta backend/.env. Copia backend/.env.example y completa las credenciales." >&2
  exit 1
fi

if [ ! -d backend/node_modules ]; then
  echo "· Instalando dependencias del backend…"
  npm --prefix backend install
fi

if [ -f frontend/.env ]; then
  echo "· Generando js/env.js desde frontend/.env…"
  ( cd frontend && node scripts/build-config.mjs --env-file .env )
else
  ( cd frontend && node scripts/build-config.mjs --local --port "$API_PORT" >/dev/null )
fi

cleanup() {
  echo
  echo "· Cerrando TENZ…"
  kill "${API_PID:-}" "${WEB_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

PORT="$API_PORT" npm --prefix backend start &
API_PID=$!

python3 scripts/static-server.py "$WEB_PORT" &
WEB_PID=$!

echo
echo "  API:    http://localhost:$API_PORT/api/health"
echo "  Tienda: http://localhost:$WEB_PORT/login.html"
echo "  (Ctrl+C para detener ambos)"
echo

for _ in $(seq 1 30); do
  if curl -fsS "http://localhost:$API_PORT/api/health" >/dev/null 2>&1; then
    echo "  API respondiendo ✓"
    break
  fi
  sleep 0.5
done

if ! curl -fsS "http://localhost:$API_PORT/api/health" >/dev/null 2>&1; then
  echo "  ⚠ El API no respondió. Revisa backend/.env y la salida de arriba." >&2
fi

curl -fsS "http://localhost:$WEB_PORT/login.html" >/dev/null 2>&1 \
  && echo "  Tienda respondiendo ✓"

echo

wait
