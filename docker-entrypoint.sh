#!/bin/sh
set -eu

mkdir -p /app/sessions
chown -R appuser:appuser /app/sessions /app/ms-playwright /app 2>/dev/null || true

exec gosu appuser node server.js
