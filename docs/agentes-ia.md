# horus-ia.es para agentes de IA

Cambios del 25-11-2026. Nada de esto altera el diseño, el texto visible ni el SEO.

## Qué hay

| Archivo | Para qué |
|---|---|
| `Dockerfile` | Build en Easypanel (tipo **Dockerfile**). Etapa 1: `tools/build-site.py` copia solo lo público y genera un `.md` por página. Etapa 2: nginx 1.30 + `nginx -t`. |
| `nginx/default.conf` | Redirección 301 de www y del dominio anterior (`danielo.click`) a `horus-ia.es`, negociación `Accept: text/markdown`, `Vary: Accept`, cabeceras `Link` en la portada, `Cache-Control: no-cache` en HTML/MD y bloqueo de `/.git` y demás archivos ocultos. |
| `tools/build-site.py` | Convierte HTML a Markdown y comprueba los sha256 de las skills. `--skills` recalcula los digest; `--check` solo verifica. |
| `robots.txt` | Grupos para bots de IA + `Content-Signal: search=yes, ai-input=yes, ai-train=no`. |
| `llms.txt` | Resumen de la web para agentes, hecho a mano con el contenido real. |
| `.well-known/agent-skills/` | Skill `contactar-horus-ia` (RFC Agent Skills Discovery v0.2.0). |
| `docs/nginx-nixpacks-anterior.conf` | Copia de la configuración anterior (nixpacks), como referencia. |

## Al editar la web

- Las páginas `.md` se generan solas en cada despliegue: no hay que tocarlas.
- Si cambias `SKILL.md`, ejecuta `python3 tools/build-site.py --skills` antes de subir (si no, el build falla a propósito por digest incorrecto).
- Si cambias servicios, sectores, clientes o contacto, revisa `llms.txt` y `SKILL.md`.
- Página nueva con `noindex`: añádela al `map $horus_robots` de `nginx/default.conf`.

## Volver atrás

1. Easypanel → proyecto `n8n` → servicio `horus-landing` → Build → **Nixpacks** → Guardar.
2. Desplegar la etiqueta `pre-agent-ready` (o `git revert` del commit de estos cambios y Deploy).

Con nixpacks se pierden la negociación de Markdown, las cabeceras y la redirección de www, y vuelve a servirse `/.git`.
