
# Stage 1: Build React frontend
FROM node:20-alpine AS web

WORKDIR /build/frontend

COPY frontend/package*.json ./
RUN npm install

COPY frontend/ ./
RUN npm run build

# Stage 2: Django backend
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1
ENV DJANGO_DEBUG=false

WORKDIR /app

COPY backend/requirements.txt ./

RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./

# Copy Vite output into Django frontend_dist
COPY --from=web /build/backend/frontend_dist ./frontend_dist

# Collect static assets
RUN python manage.py collectstatic --noinput

EXPOSE 8000

CMD ["sh", "-c", "python manage.py migrate --noinput && gunicorn safehaul.wsgi:application --bind 0.0.0.0:${PORT:-8000} --workers 2 --threads 4 --timeout 90"]
