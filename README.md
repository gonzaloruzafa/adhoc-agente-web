# Adhoc Web Agent

Agente de automatización web que puede navegar, interactuar y extraer información de páginas web usando IA.

## Características

- 🌐 **Navegación web** - Navega a cualquier URL
- 🖱️ **Interacción** - Clicks, escritura, scroll
- 📸 **Screenshots** - Visualización en tiempo real del navegador
- 🤖 **IA** - Usa GPT-4 para entender instrucciones en lenguaje natural
- 🎨 **UI moderna** - Interfaz estilo chat con panel de navegador

## Requisitos

- Node.js 18+
- API Key de OpenAI

## Instalación

```bash
# Instalar dependencias
npm install

# Instalar navegadores de Playwright
npx playwright install chromium

# Configurar variables de entorno
cp .env.example .env
# Editar .env con tu OPENAI_API_KEY

# Iniciar en desarrollo
npm run dev
```

## Variables de entorno

```env
OPENAI_API_KEY=tu_api_key_de_openai
```

## Uso

1. Abrí http://localhost:3000
2. Escribí instrucciones como:
   - "Navegá a google.com"
   - "Buscá 'notebooks' en mercadolibre"
   - "Andá a udoo.adhoc.ar y mostrá el login"
   - "Hacé click en 'Iniciar sesión'"

## Deploy en Vercel

⚠️ **Importante**: El deploy en Vercel tiene limitaciones con Playwright porque requiere un navegador headless. Para producción, se recomienda:

1. **Vercel + Browserless.io**: Usar un servicio externo de browser
2. **Docker**: Deployar en un servidor con Docker
3. **Railway/Render**: Plataformas que soportan Docker

### Opción 1: Deploy local/servidor

```bash
# Build
npm run build

# Start
npm start
```

### Opción 2: Docker

```dockerfile
FROM mcr.microsoft.com/playwright:v1.49.1-jammy

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

EXPOSE 3000
CMD ["npm", "start"]
```

## Arquitectura

```
adhoc-agente-web/
├── app/
│   ├── api/
│   │   └── agent/
│   │       ├── route.ts        # API principal del agente
│   │       └── screenshot/
│   │           └── route.ts    # API de screenshots
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx                # UI del chat + navegador
├── lib/
│   ├── agent-orchestrator.ts   # Lógica del agente con OpenAI
│   └── browser-agent.ts        # Control de Playwright
└── public/
    └── ...
```

## Cómo funciona

1. El usuario escribe una instrucción en lenguaje natural
2. GPT-4 analiza la instrucción y decide qué acción tomar
3. El servidor ejecuta la acción con Playwright
4. Se toma un screenshot y se devuelve al cliente
5. El usuario ve el resultado en tiempo real

## Acciones soportadas

| Acción | Descripción | Ejemplo |
|--------|-------------|---------|
| navigate | Navegar a URL | "Andá a google.com" |
| click | Click en elemento | "Hacé click en Buscar" |
| type | Escribir texto | "Escribí 'hola' en el campo de búsqueda" |
| scroll | Scroll up/down | "Scrolleá hacia abajo" |
| screenshot | Tomar captura | "Mostrá la pantalla actual" |
| extract | Extraer texto | "¿Qué dice en la página?" |

## Limitaciones

- El navegador es headless (sin UI visual real)
- Algunas páginas pueden bloquear automatización
- Screenshots pueden demorar en páginas pesadas
- El contexto del agente no persiste entre sesiones

## Contribuir

PRs bienvenidos. Para cambios grandes, abrí un issue primero.

## Licencia

MIT - Adhoc S.A. 2024
