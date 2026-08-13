# The Podcast Automator — guía local (Windows)

App local para generar assets promocionales del podcast **Manifesting Miracles** (Michelle J. Lamont): subes un video + logo + título, y descargas un ZIP con layouts **16:9** y **9:16**.

## Requisitos

- **Node.js** 20+ (en esta PC: `C:\Program Files\nodejs\`)
- **FFmpeg** en el PATH (`ffmpeg -version`)
- **GEMINI_API_KEY** es **opcional**. Sin key, la app usa **modo local** (frame al 45% del video + fondo procedural o `assets/background.png`).
- En Windows, `canvas` puede pedir **Visual Studio Build Tools** (“Desktop development with C++”) si `npm install` falla

## Modos

| Modo | Cuándo | Frame | Fondo |
|------|--------|-------|-------|
| **local** (default) | Sin `GEMINI_API_KEY`, o `AI_PROVIDER=local` | Mid-clip (~45%) vía FFmpeg | `assets/background.png` o gradiente púrpura/oro |
| **gemini** | Key presente y `AI_PROVIDER` ≠ `local` | Gemini elige entre 5 frames | Gemini Image genera fondo |

## Instalación rápida

1. Abre PowerShell en esta carpeta.
2. (Opcional) Si quieres Gemini, pon la key en `.env`. Si no, déjala vacía:

```env
GEMINI_API_KEY=
APP_URL=http://localhost:3000
```

3. Instala y arranca:

```powershell
npm install
npm run dev
```

O usa el script:

```powershell
.\start.ps1
```

4. Abre [http://localhost:3000](http://localhost:3000)

5. Comprueba salud: [http://localhost:3000/api/health](http://localhost:3000/api/health)  
   Debe mostrar `"ffmpeg":"available"` y `"mode":"local"` (o `"gemini"` si pusiste key).

## Uso

1. Sube un clip MP4 del episodio (hasta 100MB; configurable con `MAX_UPLOAD_MB`).
2. Número de episodio + título.
3. Logo PNG/JPG, **o** deja `assets/logo.png` como logo por defecto.
4. **Generate Assets** → descarga `podcast-assets-{n}.zip` (`horizontal.png` + `vertical.png`).

El pipeline: FFmpeg extrae frames según la duración del video → Gemini elige el mejor frame → Gemini genera fondo → node-canvas compone los layouts.

## Assets opcionales

| Archivo | Uso |
|---------|-----|
| `assets/logo.png` | Logo por defecto si no subes uno |
| `assets/background.png` | Fondo 16:9 en modo local (si no, se genera un gradiente) |
| `assets/title-font.ttf` | Fuente de títulos (si no, usa Segoe UI Bold de Windows) |

## Modelos Gemini (opcional en `.env`)

```env
GEMINI_SELECT_MODEL=gemini-3-flash-preview
GEMINI_IMAGE_MODEL=gemini-3.1-flash-image-preview
```

Si un modelo preview deja de existir, cambia estas variables.

## Troubleshooting

| Problema | Qué hacer |
|----------|-----------|
| `ffmpeg: not found` | Reinstala FFmpeg (`winget install Gyan.FFmpeg`) y abre una terminal nueva |
| Quieres IA pero sigue en local | Pon `GEMINI_API_KEY` en `.env` y reinicia (quita `AI_PROVIDER=local` si está) |
| Fallo al instalar `canvas` | Instala VS Build Tools con workload C++ y vuelve a `npm install` |
| `node` no se reconoce | Usa `.\start.ps1` o agrega Node al PATH |
| Timeout / error 500 en generate | Clip más corto, revisa cuota de Gemini, mira la consola del servidor |

## Scripts

| Comando | Acción |
|---------|--------|
| `npm run dev` | Servidor Express + Vite en puerto 3000 |
| `npm run build` | Build de frontend a `dist/` |
| `npm run lint` | Typecheck |
| `npm run clean` | Borra `dist/` (compatible con Windows) |
