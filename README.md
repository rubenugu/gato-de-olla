# Gato de Olla

App web para revisar partidas de chess.com con Stockfish 19. Corre completa en el navegador, sin servidor.

- **Revisión** jugada por jugada, con evaluación, clasificación, gráfica y motor en vivo.
- **Ejercicios** con repetición espaciada, creados a partir de tus propios errores.
- **Patrones** por tipo de error, fase, reloj y apertura.
- **Juego** contra el motor con nivel ajustable o adaptativo, también desde una posición de tus partidas.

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
| `src/lib/play.ts` | Nivel del rival |
| `src/store.tsx` | Estado y guardado en IndexedDB |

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

Stockfish 19 y [Stockfish.js](https://github.com/nmrugg/stockfish.js) se distribuyen bajo GPL-3.0; el texto se publica en `engine/Copying.txt`. Esta app no está afiliada a chess.com.
