# Gato de Olla

App web para revisar partidas de chess.com con Stockfish 19. Corre completa en el navegador, se instala como app en el celular y funciona sin internet.

- **Revisión** jugada por jugada, con evaluación, clasificación, gráfica y motor en vivo.
- **Ejercicios** con repetición espaciada, creados a partir de tus propios errores.
- **Patrones** por tipo de error, fase, reloj y apertura.
- **Táctica** con problemas de Lichess que suben o bajan de nivel según tus resultados.
- **Juego** contra el motor con nivel ajustable o adaptativo, con o sin reloj, también desde una posición de tus partidas.

## Publicar en GitHub Pages

1. Crea un repositorio vacío en GitHub.
2. Desde esta carpeta:

   ```bash
   git init -b main
   git add .
   git commit -m "Primera versión"
   git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
   git push -u origin main
   ```

3. En el repositorio, abre **Settings > Pages** y en **Source** elige **GitHub Actions**.
4. En la pestaña **Actions**, abre *Publicar en GitHub Pages* y usa **Run workflow** (el primer intento falla si Pages aún no estaba activado).

La app queda en `https://TU_USUARIO.github.io/TU_REPO/`. Cada `push` a `main` la vuelve a publicar.

Usa `git push` y no la carga de archivos desde la web: así se incluye la carpeta oculta `.github`.

## Instalar

- **Android (Chrome):** menú ⋮ > *Agregar a pantalla principal* > *Instalar*.
- **iPhone (Safari):** Compartir > *Agregar a inicio*.
- **Computadora (Chrome o Edge):** icono de instalar en la barra de direcciones.

Sin conexión siguen funcionando el análisis, los ejercicios, la táctica y el juego. Solo hace falta internet para traer partidas nuevas y sincronizar. El motor completo (95 MB) se descarga aparte, únicamente si lo eliges en Ajustes.

## Dónde se guardan los datos

Todo se guarda primero en el propio aparato (IndexedDB). Sin cuenta, la app funciona igual, pero cada aparato lleva lo suyo.

Para compartir el avance entre aparatos se usa un proyecto de [Supabase](https://supabase.com):

1. Abre **SQL Editor**, pega `supabase.sql` y ejecútalo. Se corre una sola vez y solo agrega la tabla `gato_items`.
2. En la app, abre **Ajustes** y escribe la dirección del proyecto, la clave pública (`anon`), tu correo y tu contraseña. Se hace una vez por aparato.

Qué se comparte: partidas analizadas y jugadas contra Canela, análisis, ejercicios, días y granos, problemas resueltos y preferencias. La profundidad del motor y el sonido son de cada aparato. Las partidas de chess.com sin analizar no se suben, porque se vuelven a descargar.

Los cambios se mandan a los pocos segundos y se reciben al abrir la app, al volver a ella o al recuperar la conexión. Lo hecho sin internet espera en una cola. Si dos aparatos cambian lo mismo, gana el cambio más reciente. Los granos se suman por aparato, así que no se pierden.

La clave `anon` es pública por diseño: lo que protege los datos son las reglas de la tabla, que solo dejan ver a cada usuario sus filas. Nunca uses la clave `service_role`. La contraseña no se guarda.

Opcional: si en **Settings > Secrets and variables > Actions > Variables** del repositorio creas `SUPABASE_URL` y `SUPABASE_KEY`, la app publicada ya trae escritos esos dos datos.

## Desarrollo

Requiere Node 22 o posterior.

```bash
npm install
npm run dev      # servidor local
npm test         # pruebas
npm run build    # genera dist/
```

`scripts/copy-engines.mjs` copia Stockfish de `node_modules` a `public/engine` antes de compilar, por eso el motor de 95 MB no está en el repositorio.

## Dónde está cada cosa

| Archivo | Qué hace |
| --- | --- |
| `src/lib/chesscom.ts` | Descarga y normaliza partidas |
| `src/lib/engine.ts` | Protocolo UCI, descarga y grupo de motores en paralelo |
| `src/lib/analysis.ts` | Clasificación, precisión, tipo de error y ejercicios |
| `src/lib/patterns.ts` | Agregados y exportación a CSV |
| `src/lib/srs.ts` | Repetición espaciada, racha y granos |
| `src/lib/play.ts` | Nivel del rival y reloj |
| `src/lib/tactics.ts` | Selección y nivel de los problemas |
| `src/lib/db.ts` | Guardado en IndexedDB y cola de cambios |
| `src/lib/cloud.ts` | Sincronización con Supabase |
| `src/lib/pieces.ts` | Seguimiento y bloqueos de las piezas del tablero |
| `src/escenas/` | Dibujos animados de Canela en papel recortado |
| `src/store.tsx` | Estado de la app |
| `src/sw.js` | Uso sin internet |

## Cómo se califica una jugada

La evaluación se convierte a probabilidad de ganar con la curva publicada por Lichess. La clase depende de cuántos puntos porcentuales pierde la jugada:

| Clase | Caída |
| --- | --- |
| Excelente | menos de 2 |
| Buena | 2 a 5 |
| Imprecisión | 5 a 10 |
| Error | 10 a 15 |
| Error grave | 15 o más |

La precisión no coincide con la de chess.com, que usa su propia fórmula.

## Analizar en Python

En **Ajustes > Exportar jugadas a CSV** sale una fila por cada jugada tuya:

```python
import pandas as pd

df = pd.read_csv("jugadas.csv", parse_dates=["fecha"])
df["es_error"] = df["clase"].isin(["error", "grave"])
df.groupby("fase")["es_error"].mean()
```

## Licencias

Los problemas de táctica vienen de la [base abierta de Lichess](https://database.lichess.org/#puzzles) (CC0). Para renovarlos: `python scripts/muestra_tactica.py`, con Python 3.14 o posterior.

Stockfish 19 y [Stockfish.js](https://github.com/nmrugg/stockfish.js) se distribuyen bajo GPL-3.0; el texto se publica en `engine/Copying.txt`. Esta app no está afiliada a chess.com.
