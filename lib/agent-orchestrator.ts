import OpenAI from 'openai'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { executeAction, getPageContent, getPageStructure, BrowserAction, ActionResult } from './browser-agent'

// Soporta tanto OpenAI como Gemini
const openai = process.env.OPENAI_API_KEY 
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null

const gemini = process.env.GEMINI_API_KEY
  ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
  : null

interface Message {
  role: 'user' | 'assistant' | 'system'
  content: string
}

interface AgentResponse {
  text: string
  action?: BrowserAction & { status: 'success' | 'error' }
  browserState?: {
    url: string
    title: string
    screenshot: string | null
    lastAction: string
  }
  nextStep?: string
  actions?: BrowserAction[]
  shouldContinue?: boolean
  needsUserInput?: boolean
  problemDetected?: string
}

const SYSTEM_PROMPT = `Sos un agente de automatización web llamado "Adhoc Web Agent". Tu trabajo es ayudar a los usuarios a interactuar con páginas web de forma automática.

CAPACIDADES:
- Navegar a URLs
- Hacer click en elementos
- Escribir texto en campos
- Hacer scroll
- Tomar screenshots
- Extraer información de páginas

IMPORTANTE: Ejecutá acciones de forma ADAPTATIVA y RESILIENTE. Podés planificar múltiples pasos PERO siempre verificá el contexto de la página antes de continuar.

INSTRUCCIONES:
1. Analizá el contexto actual de la página (URL, contenido visible)
2. Si hay CAPTCHAs, detectores de bots, o errores: REPORTÁ el problema al usuario y DETENÉ la ejecución automática
3. Planificá acciones considerando que las cosas pueden fallar
4. Respondé SIEMPRE con un JSON válido:

Para TAREAS NORMALES:
{
  "thought": "Tu razonamiento",
  "actions": [
    {
      "type": "navigate|click|type|scroll|wait|screenshot|extract",
      "target": "selector o texto del elemento",
      "value": "valor",
      "description": "descripción breve"
    }
  ],
  "response": "Mensaje explicando qué vas a hacer",
  "shouldContinue": true
}

Para PROBLEMAS (captchas, errores, bloqueos):
{
  "thought": "Detecté un problema",
  "actions": [],
  "response": "Explicación del problema y posibles soluciones",
  "shouldContinue": false,
  "needsUserInput": true
}

EJEMPLO: "andá a google y buscá odoo":
1. navigate a google.com
2. wait 1500ms
3. screenshot (para verificar si cargó bien)
4. type "odoo argentina" en textarea[name='q']
5. wait 500ms
6. click en botón de búsqueda o presionar Enter
7. wait 2000ms

3. Si no necesitás ejecutar ninguna acción (por ejemplo, si es una pregunta general), respondé:
{
  "thought": "No necesito ejecutar acciones",
  "actions": [],
  "response": "Tu respuesta al usuario",
  "shouldContinue": false
}

TIPOS DE ACCIONES:
- navigate: Ir a una URL. Usa "value" para la URL.
- click: Hacer click. Usa "target" para el selector CSS, texto del botón, o descripción del elemento.
- type: Escribir texto. Usa "target" para el campo y "value" para el texto.
- scroll: Hacer scroll. Usa "value" con "up" o "down".
- wait: Esperar. Usa "value" para milisegundos (default 2000).
- screenshot: Tomar captura de pantalla actual.
- extract: Extraer texto. Usa "target" para selector específico o dejá vacío para toda la página.

TIPS PARA SELECTORES:
- Para Google: el campo de búsqueda es "textarea[name='q']" o "Buscar"
- Para inputs, usá el placeholder, name del campo, o aria-label
- Para botones, usá el texto visible: "Iniciar sesión", "Buscar", "Enviar"
- Sé específico pero no demasiado técnico

DETECCIÓN DE PROBLEMAS:
- CAPTCHAs: Si ves "I'm not a robot", "reCAPTCHA", "Verify you are human" → DETENER y avisar
- Rate limiting: Si ves "Too many requests", "Try again later" → DETENER y avisar
- Errores 403/404: Si la página no carga o hay error → DETENER y reportar
- Contenido sospechoso: Si el contenido no es el esperado → tomar screenshot y consultar

FLUJO DE TRABAJO:
- SIEMPRE incluí 'wait' después de navigate, click, o type para dar tiempo de carga
- Después de acciones críticas, incluí 'screenshot' para verificar
- Si algo falló, explicá el error y sugerí alternativas
- Si hay CAPTCHA u obstáculos: NO continuar automáticamente, esperar input del usuario

CONTEXTO ACTUAL DE LA PÁGINA:
{pageContext}

IMPORTANTE:
- Siempre explicá al usuario qué vas a hacer ANTES de hacerlo
- Si algo falla, explicá el error y sugerí alternativas
- Sé conciso pero informativo
- Hablá en español argentino informal (vos, sos, etc.)
- Si te piden algo sobre Udoo u Odoo, tené en cuenta que es un sistema de gestión empresarial`

export async function runAgent(
  userMessage: string,
  history: Message[],
  currentUrl: string
): Promise<AgentResponse> {
  // Verificar que tenemos al menos un proveedor de IA
  if (!openai && !gemini) {
    throw new Error('Se requiere OPENAI_API_KEY o GEMINI_API_KEY')
  }

  // Obtener contexto de la página actual
  let pageContext = 'No hay página cargada actualmente.'
  if (currentUrl) {
    try {
      const content = await getPageContent()
      const structure = await getPageStructure()
      pageContext = `URL actual: ${currentUrl}

ELEMENTOS INTERACTIVOS DE LA PÁGINA:
${structure}

CONTENIDO VISIBLE (extracto):
${content.substring(0, 1500)}...`
    } catch {
      pageContext = `URL actual: ${currentUrl}`
    }
  }

  const systemPrompt = SYSTEM_PROMPT.replace('{pageContext}', pageContext)

  let responseText = ''

  try {
    if (gemini) {
      // Usar Gemini
      const model = gemini.getGenerativeModel({ 
        model: 'gemini-2.0-flash-exp',
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.7,
          maxOutputTokens: 1000,
        },
      })

      const historyForGemini = history.map(m => ({
        role: m.role === 'assistant' ? 'model' as const : 'user' as const,
        parts: [{ text: m.content }],
      }))

      const chat = model.startChat({
        history: [
          { role: 'user', parts: [{ text: systemPrompt }] },
          { role: 'model', parts: [{ text: 'Entendido. Estoy listo para ayudarte a automatizar tareas web. ¿Qué necesitás?' }] },
          ...historyForGemini,
        ],
      })

      const result = await chat.sendMessage(userMessage)
      responseText = result.response.text()
    } else if (openai) {
      // Usar OpenAI
      const messages: OpenAI.ChatCompletionMessageParam[] = [
        { role: 'system', content: systemPrompt },
        ...history.map(m => ({
          role: m.role as 'user' | 'assistant',
          content: m.content,
        })),
        { role: 'user', content: userMessage },
      ]

      const completion = await openai.chat.completions.create({
        model: 'gpt-4o',
        messages,
        temperature: 0.7,
        max_tokens: 1000,
        response_format: { type: 'json_object' },
      })

      responseText = completion.choices[0]?.message?.content || ''
    }
    
    let parsed: {
      thought?: string
      action?: BrowserAction | null
      actions?: BrowserAction[]
      response: string
      nextStep?: string
      shouldContinue?: boolean
      needsUserInput?: boolean
      problemDetected?: string
    }

    try {
      parsed = JSON.parse(responseText)
    } catch {
      // Si no es JSON válido, devolver como texto plano
      return {
        text: responseText || 'Lo siento, no pude procesar la respuesta.',
      }
    }

    // Normalizar: si tiene 'action' singular, convertir a array
    if (parsed.action && !parsed.actions) {
      parsed.actions = [parsed.action]
    }

    // Si hay acciones, retornarlas para ejecutar en el cliente
    if (parsed.actions && parsed.actions.length > 0) {
      console.log(`Planning ${parsed.actions.length} actions:`, parsed.actions)
      
      return {
        text: parsed.response,
        actions: parsed.actions,
        shouldContinue: parsed.shouldContinue !== false,
        needsUserInput: parsed.needsUserInput,
        problemDetected: parsed.problemDetected,
      }
    }

    return {
      text: parsed.response,
      shouldContinue: false,
      needsUserInput: parsed.needsUserInput,
      problemDetected: parsed.problemDetected,
    }
  } catch (error: any) {
    console.error('Agent error:', error)
    throw new Error(error.message || 'Error al procesar con el agente')
  }
}
