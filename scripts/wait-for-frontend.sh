#!/bin/bash

timeout=120  # 2 minutes in seconds
interval=5   # Check every 5 seconds
elapsed=0
# APP_BASE_URL follows GATEWAY_PORT for an isolated stack, as in the Playwright config.
base_url="${APP_BASE_URL:-http://localhost:8081}"

echo "Waiting for frontend to be ready at ${base_url}"

while [ $elapsed -lt $timeout ]; do
  if curl -s --head "${base_url}" | grep "200\|304" > /dev/null; then
    echo "Frontend is ready!"
    exit 0
  fi
  
  echo "Frontend not ready yet... waiting $interval seconds"
  sleep $interval
  elapsed=$((elapsed + interval))
done

echo "Frontend failed to respond within $timeout seconds"
exit 1
