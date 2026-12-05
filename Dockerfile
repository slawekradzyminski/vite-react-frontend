# Build stage
FROM --platform=$BUILDPLATFORM node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS build

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# The model remains user-editable in the UI. This controls only the initial
# value baked into the static frontend bundle.
ARG VITE_DEFAULT_OLLAMA_MODEL=hf.co/prism-ml/Bonsai-27B-gguf:Q1_0
ENV VITE_DEFAULT_OLLAMA_MODEL=${VITE_DEFAULT_OLLAMA_MODEL}

# Warehouse, returns and purchasing screens need warehouse-service. Baked in at build time;
# pass false for a deployment without it. An empty warehouse URL means the API origin.
ARG VITE_WAREHOUSE_ENABLED=true
ENV VITE_WAREHOUSE_ENABLED=${VITE_WAREHOUSE_ENABLED}
ARG VITE_WAREHOUSE_API_BASE_URL=
ENV VITE_WAREHOUSE_API_BASE_URL=${VITE_WAREHOUSE_API_BASE_URL}

# Card payment screens need payment-service. Same rules as the warehouse flags above.
ARG VITE_PAYMENT_ENABLED=true
ENV VITE_PAYMENT_ENABLED=${VITE_PAYMENT_ENABLED}
ARG VITE_PAYMENT_API_BASE_URL=
ENV VITE_PAYMENT_API_BASE_URL=${VITE_PAYMENT_API_BASE_URL}

# Webhooks and My notifications are served by notification-service. An empty URL means the API origin.
ARG VITE_NOTIFICATION_API_BASE_URL=
ENV VITE_NOTIFICATION_API_BASE_URL=${VITE_NOTIFICATION_API_BASE_URL}

# Delivery tracking is a micro-frontend served by delivery-service (/mfe/delivery/remote.js).
# Pass false for a deployment without it. Empty URLs mean the API origin.
ARG VITE_DELIVERY_ENABLED=true
ENV VITE_DELIVERY_ENABLED=${VITE_DELIVERY_ENABLED}
ARG VITE_DELIVERY_API_BASE_URL=
ENV VITE_DELIVERY_API_BASE_URL=${VITE_DELIVERY_API_BASE_URL}
ARG VITE_DELIVERY_MFE_URL=
ENV VITE_DELIVERY_MFE_URL=${VITE_DELIVERY_MFE_URL}

# Build the application
RUN npm run build

# Production stage
FROM nginx:1.31.10-trixie@sha256:a786635fd3c7b9a57ea089ab1c0713e510f3b548b65fe699ce3d59e4a926b37e

COPY deploy/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY --from=build /app/public /usr/share/nginx/html
RUN find /usr/share/nginx/html -type d -exec chmod 755 {} + \
  && find /usr/share/nginx/html -type f -exec chmod 644 {} +

# Writes /config.js from APP_BUG_MODE and APP_DEPLOYMENT when the container starts.
COPY --chmod=755 deploy/docker-entrypoint.d/40-app-config.sh /docker-entrypoint.d/40-app-config.sh

EXPOSE 80
