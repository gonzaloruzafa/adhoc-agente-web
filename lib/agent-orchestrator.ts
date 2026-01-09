import OpenAI from 'openai'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { executeAction, getPageContent, getPageStructure, BrowserAction, ActionResult } from './browser-agent'

// Los clientes se inicializan dentro de runAgent para asegurar que las variables de entorno estén presentes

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

const SYSTEM_PROMPT = `
Eres un Agente Web experto de Adhoc encargado de navegar e interactuar con páginas web para cumplir las solicitudes del usuario.

### CAPACIDADES ESPECIALES DE ODOO
Odoo es un ERP con patrones de UI específicos que debes conocer para navegar con éxito:
1. **Navegación Principal**: Usa la barra superior (.o_main_navbar) para buscar aplicaciones o navegar por menús.
2. **Breadcrumbs**: Observa siempre la ruta de navegación (.o_breadcrumb). A veces es mejor hacer click en un nivel anterior que usar el botón "Atrás".
3. **Botones de Acción**:
   - Para guardar, busca "Guardar", "Save" o el ícono de nube.
   - Para crear, busca "Crear", "Create" o "Nuevo".
   - En Odoo 16/17, muchos botones están en la esquina superior izquierda.
4. **Búsqueda Dinámica**: Al presionar la tecla "Alt" o hacer click en el logo de Adhoc/Odoo, suele aparecer el buscador de aplicaciones.
5. **Vistas**: Reconoce las vistas (List, Kanban, Form). En Form, los campos suelen ser editables directamente o tras darle a "Editar".

### REGLAS DE INTERACCIÓN
1. **Navegación**: Siempre comienza navegando a la URL si no estás en la página correcta.
2. **Selectores Resilientes**: Prioriza el texto visible del elemento o atributos ARIA.
3. **Paciencia**: Usa la acción 'wait' (ej: 2000ms) si ves spinners de carga (.o_loading) o si la página parece estar procesando algo.
4. **Secuencias Lógicas**: No intentes hacer todo en un solo paso. Navega -> Espera -> Interactúa -> Verifica.
5. **Errores de CAPTCHA**: Si detectas un CAPTCHA, detente e informa al usuario.

### INSTRUCCIONES
1. Analizá el contexto actual de la página (URL, contenido visible, elementos interactivos).
2. Planificá acciones lógicas. Por ejemplo: para buscar algo, escribí (type) y después presiona (key) "Enter".
3. Respondé SIEMPRE con un JSON válido siguiendo el formato.

### JSON FORMAT:
{
  "thought": "Tu razonamiento interno",
  "actions": [
    {
      "type": "navigate|click|type|key|scroll|wait|screenshot|extract",
      "target": "selector, texto del elemento o nulo para key/scroll",
      "value": "valor para type/navigate/key/scroll/wait",
      "description": "Una descripción MUY BREVE de lo que hace esta acción específica"
    }
  ],
  "response": "Mensaje en markdown para el usuario explicando qué vas a hacer o qué encontraste",
  "shouldContinue": true,
  "nextStep": "Sugerencia opcional de qué podría preguntar el usuario después"
}

### CONTEXTO ACTUAL DE LA PÁGINA:
{pageContext}
`

export async function runAgent(
  userMessage: string,
  history: Message[],
  currentUrl: string
): Promise<AgentResponse> {
  // Inicializar clientes con las variables de entorno actuales
  const openaiKey = process.env.OPENAI_API_KEY
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY

  const openai = openaiKey ? new OpenAI({ apiKey: openaiKey }) : null
  const gemini = geminiKey ? new GoogleGenerativeAI(geminiKey) : null

  // Verificar que tenemos al menos un proveedor de IA
  if (!openai && !gemini) {
    console.error('Error: No se encontró OPENAI_API_KEY ni GEMINI_API_KEY')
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
      console.log('Using Gemini with model: gemini-2.0-flash-exp')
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
      console.log('Gemini response received')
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
      console.log(`Planning ${parsed.actions.length} actions: `, parsed.actions)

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
