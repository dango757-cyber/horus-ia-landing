# danielo.click — imagen de producción (Easypanel → n8n / horus-landing, build: Dockerfile).
#
# Etapa 1: copia solo los archivos públicos, genera un .md por cada .html
#          y comprueba los sha256 de /.well-known/agent-skills/index.json.
FROM python:3.12-alpine AS build
WORKDIR /src
COPY . .
RUN python3 tools/build-site.py --out /site

# Etapa 2: nginx con la configuración del repo. `nginx -t` hace fallar el build
#          (y deja en marcha la versión anterior) si la configuración no es válida.
FROM nginx:1.30-alpine
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /site /usr/share/nginx/html
RUN nginx -t
EXPOSE 80
