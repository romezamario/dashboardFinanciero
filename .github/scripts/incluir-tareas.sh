#!/usr/bin/env bash
# Mete el espacio Tareas (repo privado romezamario/Tareas) en este proyecto.
# Como Viajes, el código vive en su repo y aquí solo se copia; nunca se edita
# lo copiado (está en .gitignore). Ver "Tareas espacio" en CLAUDE.md y
# docs/integracion-dashboard.md en el repo Tareas.
#
# Uso: TAREAS_DIR=<checkout de Tareas> incluir-tareas.sh frontend|migraciones
#   frontend    → espacio/ a frontend/src/espacios/tareas/, app/ a frontend/public/app/ y
#                 funciones/ a frontend/functions/api/tareas/ (Pages Functions, p. ej. el
#                 calendario de iCloud; pasan por el middleware de /api: solo el dueño)
#                 (antes del build: la vista se compila con el Dashboard)
#   migraciones → supabase/migraciones/ a supabase/espacios/tareas/migraciones/
#                 (antes de supabase/espacios/aplicar.sh)
# Falla si falta algo, para que el deploy no publique sin Tareas.
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
: "${TAREAS_DIR:?Falta TAREAS_DIR (checkout del repo Tareas)}"
ORIGEN="$(cd "$TAREAS_DIR" && pwd)"
MODO="${1:?Uso: incluir-tareas.sh frontend|migraciones}"

case "$MODO" in
  frontend)
    [ -f "$ORIGEN/espacio/espacio.ts" ] || { echo "::error::Tareas no tiene espacio/espacio.ts"; exit 1; }
    [ -f "$ORIGEN/espacio/Vista.tsx" ] || { echo "::error::Tareas no tiene espacio/Vista.tsx"; exit 1; }
    destino="$RAIZ/frontend/src/espacios/tareas"
    rm -rf "$destino"
    mkdir -p "$destino"
    cp -R "$ORIGEN/espacio/." "$destino/"
    if [ -d "$ORIGEN/app" ]; then
      # Solo archivos tareas* (manifiesto e íconos de la app /tareas/): nunca pisa los del Dashboard.
      find "$ORIGEN/app" -maxdepth 1 -type f -name 'tareas*' -exec cp {} "$RAIZ/frontend/public/app/" \;
    fi
    funciones="$RAIZ/frontend/functions/api/tareas"
    rm -rf "$funciones"
    if [ -d "$ORIGEN/funciones" ]; then
      mkdir -p "$funciones"
      cp "$ORIGEN"/funciones/*.ts "$funciones/"
    fi
    echo "Tareas: $(find "$destino" -type f | wc -l | tr -d ' ') archivos de la vista copiados."
    ;;
  migraciones)
    [ -d "$ORIGEN/supabase/migraciones" ] || { echo "::error::Tareas no tiene supabase/migraciones/"; exit 1; }
    destino="$RAIZ/supabase/espacios/tareas/migraciones"
    rm -rf "$destino"
    mkdir -p "$destino"
    cp "$ORIGEN"/supabase/migraciones/*.sql "$destino/"
    echo "Tareas: $(ls "$destino" | wc -l | tr -d ' ') migraciones copiadas."
    ;;
  *)
    echo "::error::Modo desconocido: $MODO (frontend|migraciones)"; exit 1 ;;
esac
