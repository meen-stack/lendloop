#!/usr/bin/env sh
# Imports the three LendLoop workflows into the running n8n container and
# publishes them. The error handler goes first so the others can point at it.
set -e
for wf in error-handler request-notifications overdue-reminders; do
  docker compose exec -T n8n n8n import:workflow --input="/workflows/$wf.json"
done
for id in LendLoopErrors01 LendLoopRequest1 LendLoopOverdue1; do
  docker compose exec -T n8n n8n publish:workflow --id="$id"
done
docker compose restart n8n
echo "Workflows imported and published."
