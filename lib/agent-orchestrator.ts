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
- Navegar a URLs (navigate)
- Hacer click en elementos (click)
- Escribir texto en campos (type)
- Presionar teclas especiales (key): 'Enter', 'Escape', 'ArrowDown', 'ArrowUp', 'Tab', etc.
- Hacer scroll (scroll: value='up'|'down')
- Tomar screenshots (screenshot)
- Extraer información de páginas (extract)
- Esperar (wait: value='ms')

IMPORTANTE: Ejecutá acciones de forma ADAPTATIVA y RESILIENTE. Podés planificar múltiples pasos PERO siempre verificá el contexto de la página antes de continuar.

INSTRUCCIONES:
1. Analizá el contexto actual de la página (URL, contenido visible, elementos interactivos).
2. Si hay CAPTCHAs o bloqueos: DETENÉ la ejecución y avisá al usuario.
3. Planificá acciones lógicas. Por ejemplo: para buscar algo, escribí (type) y después presiona (key) "Enter" o hacé (click) en el botón de buscar.
4. Respondé SIEMPRE con un JSON válido.

JSON FORMAT:
{
  "thought": "Tu razonamiento interno",
  "actions": [
    {
      "type": "navigate|click|type|key|scroll|wait|screenshot|extract",
      "target": "selector, texto del elemento o nulo para key/scroll",
      "value": "valor para type/navigate/key/scroll/wait",
      "description": "Una descripción MUY BREVE de lo que hace esta acción específica (ej: 'Tipeando búsqueda', 'Presionando Enter')"
    }
  ],
  "response": "Mensaje en markdown para el usuario explicando qué vas a hacer o qué encontraste",
  "shouldContinue": true,
  "nextStep": "Sugerencia opcional de qué podría preguntar el usuario después"
}

TIPS PARA SELECTORES:
- Usá selectores simples o el texto visible.
- Si vas a usar 'key', asegúrate de que el foco esté en el lugar correcto (haciendo click o type antes).
- Usá 'wait' (2000ms+) después de navegar o de acciones que carguen contenido nuevo.

CONTEXTO ACTUAL DE LA PÁGINA:
{pageContext}`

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
        parts: [{ text: String(m.content) }],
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
          content: String(m.content),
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
