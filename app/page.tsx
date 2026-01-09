'use client'

import { useState, useRef, useEffect } from 'react'
import {
  Send, Loader2, Globe, MousePointer2, Monitor,
  Eye, Play, Pause, RotateCcw, ExternalLink,
  CheckCircle2, XCircle, Clock, Sparkles, Copy, Check,
  Maximize2, Minimize2, Video, Download, Trash2
} from 'lucide-react'
import { marked } from 'marked'

interface Message {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  rawContent?: string
  action?: BrowserAction
  actions?: BrowserAction[]
  nextStep?: string
}

interface BrowserAction {
  type: 'navigate' | 'click' | 'type' | 'screenshot' | 'scroll' | 'wait' | 'extract' | 'key'
  target?: string
  value?: string
  description?: string
  status: 'pending' | 'running' | 'success' | 'error'
  screenshot?: string
  error?: string
}

interface BrowserState {
  url: string
  title: string
  screenshot: string | null
  status: 'idle' | 'running' | 'error'
  lastAction?: string
}

const Header = () => (
  <header className="flex-shrink-0 bg-white border-b border-gray-200/60">
    <div className="flex items-center justify-between h-14 px-4">
      <div className="flex items-center gap-3">
        <a href="https://www.adhoc.inc" target="_blank" rel="noopener noreferrer" className="hover:opacity-80 transition-opacity">
          <img src="/adhoc-logo.png" alt="Adhoc" className="h-8 w-auto" />
        </a>
        <div className="h-6 w-px bg-gray-200" />
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-adhoc-violet to-purple-600 flex items-center justify-center">
            <Globe className="w-4 h-4 text-white" />
          </div>
          <span className="text-[15px] font-medium text-gray-800">
            Web Agent
          </span>
        </div>
      </div>
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <span className="hidden sm:inline">Automatización de tareas web</span>
      </div>
    </div>
  </header>
)

const Footer = () => (
  <footer className="flex-shrink-0 bg-white border-t border-gray-100 py-2 px-4">
    <p className="text-xs text-gray-400 text-center">
      © {new Date().getFullYear()} Adhoc S.A. · <a href="https://www.adhoc.inc" target="_blank" rel="noopener noreferrer" className="text-adhoc-violet hover:underline">adhoc.inc</a>
    </p>
  </footer>
)

const ActionBadge = ({ action, onClickScreenshot }: { action: BrowserAction, onClickScreenshot?: (s: string) => void }) => {
  const getIcon = () => {
    switch (action.type) {
      case 'navigate': return <Globe className="w-3 h-3" />
      case 'click': return <MousePointer2 className="w-3 h-3" />
      case 'type': return <span className="text-xs">⌨️</span>
      case 'key': return <span className="text-xs">⌨️</span>
      case 'screenshot': return <Eye className="w-3 h-3" />
      case 'scroll': return <span className="text-xs">↕️</span>
      case 'wait': return <Clock className="w-3 h-3" />
      case 'extract': return <span className="text-xs">📋</span>
      default: return null
    }
  }

  const statusColors = {
    pending: 'bg-gray-100 text-gray-600',
    running: 'bg-blue-100 text-blue-700',
    success: 'bg-green-100 text-green-700',
    error: 'bg-red-100 text-red-700',
  }

  return (
    <div className="flex flex-col gap-2">
      <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-tight ${statusColors[action.status]}`}>
        {getIcon()}
        <span className="capitalize">{action.type}</span>
        {action.target && <span className="opacity-60 ml-1 max-w-[120px] truncate">· {action.target}</span>}
        {action.value && action.type !== 'navigate' && <span className="opacity-60 ml-1 max-w-[100px] truncate">({action.value})</span>}
        {action.status === 'running' && <Loader2 className="w-3 h-3 animate-spin ml-1" />}
        {action.status === 'success' && <CheckCircle2 className="w-3 h-3 ml-1" />}
        {action.status === 'error' && <XCircle className="w-3 h-3 ml-1" />}
      </div>
      {action.screenshot && action.status === 'success' && (
        <div
          className="relative w-32 h-20 rounded-lg overflow-hidden border border-gray-200 shadow-sm cursor-zoom-in group/img"
          onClick={() => onClickScreenshot?.(action.screenshot!)}
        >
          <img src={action.screenshot} className="w-full h-full object-cover grayscale-[0.2] transition-all group-hover/img:grayscale-0 group-hover/img:scale-105" alt="Action result" />
          <div className="absolute inset-0 bg-black/0 group-hover/img:bg-black/10 flex items-center justify-center transition-colors">
            <Maximize2 className="w-4 h-4 text-white opacity-0 group-hover/img:opacity-100" />
          </div>
        </div>
      )}
    </div>
  )
}

const BrowserPanel = ({
  state,
  onRefresh,
  onScreenshotClick,
  interactiveMode,
  onToggleInteractive,
  clickPosition,
  onTypeInBrowser,
  isFullscreen,
  onToggleFullscreen
}: {
  state: BrowserState
  onRefresh: () => void
  onScreenshotClick: (e: React.MouseEvent<HTMLDivElement>) => void
  interactiveMode: boolean
  onToggleInteractive: () => void
  clickPosition: { x: number, y: number } | null
  onTypeInBrowser: (text: string) => void
  isFullscreen: boolean
  onToggleFullscreen: () => void
}) => {
  const [typeInput, setTypeInput] = useState('')
  const [showTypeInput, setShowTypeInput] = useState(false)

  const handleTypeSubmit = () => {
    if (typeInput.trim()) {
      onTypeInBrowser(typeInput)
      setTypeInput('')
      setShowTypeInput(false)
    }
  }

  return (
    <div className="h-full flex flex-col bg-gray-50">
      {/* Browser toolbar */}
      <div className="flex-shrink-0 bg-white border-b border-gray-200 px-3 py-2">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 flex-shrink-0">
            <div className="w-3 h-3 rounded-full bg-red-400" />
            <div className="w-3 h-3 rounded-full bg-yellow-400" />
            <div className="w-3 h-3 rounded-full bg-green-400" />
          </div>
          <div className="flex-1 mx-2 min-w-0">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-100 rounded-lg text-sm">
              <Globe className="w-4 h-4 text-gray-400 flex-shrink-0" />
              <span className="text-gray-600 truncate flex-1 min-w-0">
                {state.url || 'about:blank'}
              </span>
              {state.url && (
                <a href={state.url} target="_blank" rel="noopener noreferrer" className="text-gray-400 hover:text-gray-600 flex-shrink-0">
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={onToggleInteractive}
              className={`p-1.5 rounded-lg transition-colors ${interactiveMode
                ? 'bg-adhoc-violet text-white'
                : 'hover:bg-gray-100 text-gray-500'
                }`}
              title={interactiveMode ? 'Desactivar modo interactivo' : 'Activar modo interactivo'}
            >
              <MousePointer2 className="w-4 h-4" />
            </button>
            <button
              onClick={onToggleFullscreen}
              className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
              title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4 text-gray-500" /> : <Maximize2 className="w-4 h-4 text-gray-500" />}
            </button>
            <button
              onClick={onRefresh}
              className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
              title="Refrescar"
            >
              <RotateCcw className="w-4 h-4 text-gray-500" />
            </button>
          </div>
        </div>
        {/* Status */}
        <div className="flex items-center justify-between mt-2">
          <div className="flex items-center gap-2">
            <span className={`status-badge ${state.status}`}>
              {state.status === 'idle' && <><Clock className="w-3 h-3" /> Esperando</>}
              {state.status === 'running' && <><Loader2 className="w-3 h-3 animate-spin" /> Ejecutando</>}
              {state.status === 'error' && <><XCircle className="w-3 h-3" /> Error</>}
            </span>
            {state.lastAction && (
              <span className="text-xs text-gray-500">{state.lastAction}</span>
            )}
          </div>
        </div>
      </div>

      {/* Browser viewport */}
      <div className="flex-1 overflow-auto p-4">
        {state.screenshot ? (
          <div className="relative">
            {interactiveMode && (
              <>
                <div className="absolute top-2 left-2 z-10 px-3 py-1.5 bg-adhoc-violet text-white text-xs font-medium rounded-lg shadow-lg flex items-center gap-2">
                  <MousePointer2 className="w-3 h-3" />
                  Modo interactivo - Hacé click en la página
                </div>
                <button
                  onClick={() => setShowTypeInput(!showTypeInput)}
                  className="absolute top-2 right-2 z-10 px-3 py-1.5 bg-white border border-gray-300 text-gray-700 text-xs font-medium rounded-lg shadow-lg hover:bg-gray-50 transition-colors flex items-center gap-2"
                >
                  <span>⌨️</span>
                  Escribir texto
                </button>
                {showTypeInput && (
                  <div className="absolute top-14 right-2 z-10 bg-white border border-gray-300 rounded-lg shadow-xl p-3 w-64">
                    <input
                      type="text"
                      value={typeInput}
                      onChange={(e) => setTypeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleTypeSubmit()
                        if (e.key === 'Escape') setShowTypeInput(false)
                      }}
                      placeholder="Texto a escribir..."
                      className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-adhoc-violet"
                      autoFocus
                    />
                    <div className="flex gap-2 mt-2">
                      <button
                        onClick={handleTypeSubmit}
                        className="flex-1 px-3 py-1.5 bg-adhoc-violet text-white text-xs rounded-lg hover:bg-adhoc-violet/90 transition-colors"
                      >
                        Enviar
                      </button>
                      <button
                        onClick={() => setShowTypeInput(false)}
                        className="px-3 py-1.5 bg-gray-100 text-gray-700 text-xs rounded-lg hover:bg-gray-200 transition-colors"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
            <div
              className={`browser-viewport shadow-lg relative ${interactiveMode ? 'cursor-crosshair' : ''
                }`}
              onClick={onScreenshotClick}
            >
              <img
                src={state.screenshot}
                alt="Browser screenshot"
                className="w-full h-auto"
              />
              {clickPosition && (
                <div
                  className="absolute w-4 h-4 bg-red-500 rounded-full border-2 border-white shadow-lg animate-ping"
                  style={{
                    left: `${(clickPosition.x / 1280) * 100}%`,
                    top: `${(clickPosition.y / 800) * 100}%`,
                    transform: 'translate(-50%, -50%)'
                  }}
                />
              )}
            </div>
          </div>
        ) : (
          <div className="h-full flex items-center justify-center">
            <div className="text-center text-gray-400">
              <Monitor className="w-16 h-16 mx-auto mb-4 opacity-50" />
              <p className="text-sm">El navegador se mostrará aquí</p>
              <p className="text-xs mt-1">Pedile al agente que navegue a una página</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function HomePage() {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [browserState, setBrowserState] = useState<BrowserState>({
    url: '',
    title: '',
    screenshot: null,
    status: 'idle',
  })
  const [showBrowser, setShowBrowser] = useState(true)
  const [actionQueue, setActionQueue] = useState<BrowserAction[]>([])
  const [isExecuting, setIsExecuting] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [currentActionIndex, setCurrentActionIndex] = useState(0)
  const [interactiveMode, setInteractiveMode] = useState(false)
  const [clickPosition, setClickPosition] = useState<{ x: number, y: number } | null>(null)
  const [browserFullscreen, setBrowserFullscreen] = useState(false)
  const [isTutorialMode, setIsTutorialMode] = useState(false)
  const [lastVideoUrl, setLastVideoUrl] = useState<string | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const executionRef = useRef({ isPaused: false, shouldStop: false })

  const [selectedScreenshot, setSelectedScreenshot] = useState<string | null>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px'
    }
  }, [input])

  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  const executeActionsSequence = async (actions: BrowserAction[], messageId: string) => {
    setIsExecuting(true)
    setActionQueue(actions)
    setCurrentActionIndex(0)
    executionRef.current = { isPaused: false, shouldStop: false }

    const updatedActions = [...actions]

    for (let i = 0; i < updatedActions.length; i++) {
      if (executionRef.current.shouldStop) break
      while (executionRef.current.isPaused && !executionRef.current.shouldStop) {
        await new Promise(resolve => setTimeout(resolve, 100))
      }
      if (executionRef.current.shouldStop) break

      setCurrentActionIndex(i)
      const action: BrowserAction = { ...updatedActions[i], status: 'running' }
      updatedActions[i] = action

      // Actualizar mensaje en la historia con el estado 'running'
      setMessages(prev => prev.map(m =>
        m.id === messageId ? { ...m, actions: updatedActions } : m
      ))

      try {
        const response = await fetch('/api/agent/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(action),
        })

        const result = await response.json()

        if (result.screenshot) {
          action.screenshot = result.screenshot
          setBrowserState(prev => ({
            ...prev,
            screenshot: result.screenshot,
            url: result.url || prev.url,
            title: result.title || prev.title,
            lastAction: action.description || action.type,
            status: 'idle',
          }))
        }

        action.status = (result.success ? 'success' : 'error') as 'success' | 'error'
        action.error = result.error
        updatedActions[i] = action

        // Actualizar mensaje en la historia con el resultado
        setMessages(prev => prev.map(m =>
          m.id === messageId ? { ...m, actions: updatedActions } : m
        ))

        if (!result.success) {
          const errorLower = (result.error || '').toLowerCase()
          if (errorLower.includes('captcha') ||
            errorLower.includes('robot') ||
            errorLower.includes('verify') ||
            errorLower.includes('blocked')) {

            const errorMsg: Message = {
              id: Date.now().toString(),
              role: 'assistant',
              content: `⚠️ **Detuve la ejecución**: ${result.error}\n\nNecesito que verifiques la página manualmente o me des nuevas instrucciones.`,
            }
            setMessages(prev => [...prev, errorMsg])
            break
          }
        }

        await new Promise(resolve => setTimeout(resolve, 300))
      } catch (error) {
        console.error('Error executing action:', error)
        action.status = 'error' as const
        updatedActions[i] = action
        setMessages(prev => prev.map(m =>
          m.id === messageId ? { ...m, actions: updatedActions } : m
        ))
      }
    }

    setIsExecuting(false)
    setIsPaused(false)
    setActionQueue([])
    setCurrentActionIndex(0)

    if (isTutorialMode) {
      try {
        const stopResponse = await fetch('/api/agent/record/stop', { method: 'POST' })
        const stopData = await stopResponse.json()
        if (stopData.videoFileName) {
          setLastVideoUrl(`/api/agent/video/${stopData.videoFileName}`)
        }
      } catch (err) {
        console.error('Error stopping recording:', err)
      }
    }
  }

  const handlePauseResume = () => {
    if (isPaused) {
      executionRef.current.isPaused = false
      setIsPaused(false)
    } else {
      executionRef.current.isPaused = true
      setIsPaused(true)
    }
  }

  const handleStop = async () => {
    executionRef.current.shouldStop = true
    executionRef.current.isPaused = false
    setIsExecuting(false)
    setIsPaused(false)
    setActionQueue([])
    setCurrentActionIndex(0)

    if (isTutorialMode) {
      try {
        const stopResponse = await fetch('/api/agent/record/stop', { method: 'POST' })
        const stopData = await stopResponse.json()
        if (stopData.videoFileName) {
          setLastVideoUrl(`/api/agent/video/${stopData.videoFileName}`)
        }
      } catch (err) {
        console.error('Error stopping recording in handleStop:', err)
      }
    }
  }

  const handleScreenshotClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactiveMode || !browserState.screenshot) return

    // Verificar que el click sea directamente sobre la imagen
    const target = e.target as HTMLElement
    if (target.tagName !== 'IMG') return

    const rect = (e.target as HTMLImageElement).getBoundingClientRect()
    const x = Math.round((e.clientX - rect.left) / rect.width * 1280)
    const y = Math.round((e.clientY - rect.top) / rect.height * 800)

    setClickPosition({ x, y })
    setBrowserState(prev => ({ ...prev, status: 'running' }))

    try {
      const response = await fetch('/api/agent/interact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'click',
          x,
          y,
        }),
      })

      const result = await response.json()

      if (result.screenshot) {
        setBrowserState({
          url: result.url || browserState.url,
          title: result.title || browserState.title,
          screenshot: result.screenshot,
          status: 'idle',
          lastAction: `Click en (${x}, ${y})`,
        })
      }

      // Mensaje del sistema confirmando el click
      const systemMsg: Message = {
        id: Date.now().toString(),
        role: 'assistant',
        content: result.success
          ? `✅ Click realizado en coordenadas (${x}, ${y})`
          : `⚠️ Error: ${result.error}`,
      }
      setMessages(prev => [...prev, systemMsg])

      // Refresh automático después de 1.5 segundos para capturar cambios
      setTimeout(async () => {
        try {
          const refreshResponse = await fetch('/api/agent/screenshot')
          const refreshResult = await refreshResponse.json()
          if (refreshResult.screenshot) {
            setBrowserState(prev => ({
              ...prev,
              screenshot: refreshResult.screenshot,
              url: refreshResult.url || prev.url,
              title: refreshResult.title || prev.title,
            }))
          }
        } catch (error) {
          console.error('Auto-refresh error:', error)
        }
      }, 1500)
    } catch (error: any) {
      console.error('Click error:', error)
      setBrowserState(prev => ({ ...prev, status: 'error' }))
    } finally {
      setTimeout(() => setClickPosition(null), 1000)
    }
  }

  const handleTypeInBrowser = async (text: string) => {
    if (!interactiveMode) return

    setBrowserState(prev => ({ ...prev, status: 'running' }))

    try {
      const response = await fetch('/api/agent/interact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'type',
          text,
        }),
      })

      const result = await response.json()

      if (result.screenshot) {
        setBrowserState({
          url: result.url || browserState.url,
          title: result.title || browserState.title,
          screenshot: result.screenshot,
          status: 'idle',
          lastAction: `Escribió: ${text}`,
        })
      }

      // Refresh automático después de 1.5 segundos para capturar cambios
      setTimeout(async () => {
        try {
          const refreshResponse = await fetch('/api/agent/screenshot')
          const refreshResult = await refreshResponse.json()
          if (refreshResult.screenshot) {
            setBrowserState(prev => ({
              ...prev,
              screenshot: refreshResult.screenshot,
              url: refreshResult.url || prev.url,
              title: refreshResult.title || prev.title,
            }))
          }
        } catch (error) {
          console.error('Auto-refresh error:', error)
        }
      }, 1500)
    } catch (error: any) {
      console.error('Type error:', error)
      setBrowserState(prev => ({ ...prev, status: 'error' }))
    }
  }

  const handleSend = async () => {
    if (!input.trim() || isLoading) return

    const userMessageContent = input.trim()
    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: userMessageContent,
    }

    setMessages(prev => [...prev, userMessage])
    setInput('')
    setIsLoading(true)
    setBrowserState(prev => ({ ...prev, status: 'running' }))
    setLastVideoUrl(null)

    if (isTutorialMode) {
      try {
        await fetch('/api/agent/record/start', { method: 'POST' })
      } catch (err) {
        console.error('Error starting recording:', err)
      }
    }

    try {
      const response = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userMessageContent,
          history: messages.map(m => ({
            role: m.role,
            content: m.rawContent || m.content
          })),
          currentUrl: browserState.url,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Error del servidor')
      }

      const data = await response.json()

      // Convertir markdown a HTML
      marked.setOptions({ breaks: true, gfm: true })
      const htmlContent = await marked.parse(data.text || '')

      const botMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: htmlContent,
        rawContent: data.text || '',
        action: data.action,
        actions: data.actions?.map((a: any) => ({ ...a, status: 'pending' })),
        nextStep: data.nextStep,
      }

      setMessages(prev => [...prev, botMessage])

      // Si hay acciones, ejecutarlas en secuencia
      if (data.actions && data.actions.length > 0) {
        await executeActionsSequence(botMessage.actions!, botMessage.id)
      }
    } catch (error: any) {
      console.error('Error:', error)
      setBrowserState(prev => ({ ...prev, status: 'error' }))
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `Lo siento, hubo un error: ${error.message}. Por favor, intentá de nuevo.`,
      }
      setMessages(prev => [...prev, errorMessage])
    } finally {
      setIsLoading(false)
      setBrowserState(prev => ({ ...prev, status: prev.status === 'running' ? 'idle' : prev.status }))
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleRefreshBrowser = async () => {
    if (!browserState.url) return

    setBrowserState(prev => ({ ...prev, status: 'running' }))
    try {
      const response = await fetch('/api/agent/screenshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: browserState.url }),
      })
      const data = await response.json()
      if (data.screenshot) {
        setBrowserState(prev => ({
          ...prev,
          screenshot: data.screenshot,
          status: 'idle',
        }))
      }
    } catch (error) {
      setBrowserState(prev => ({ ...prev, status: 'error' }))
    }
  }

  const suggestedPrompts = [
    "Navegá a udoo.adhoc.ar y mostrá la pantalla de login",
    "Andá a https://www.mercadolibre.com.ar y buscá 'notebook'",
    "Navegá a google.com y hacé una búsqueda",
    "Mostrá la página principal de adhoc.inc",
  ]

  return (
    <div className="h-screen flex flex-col bg-white overflow-hidden font-sans">
      <Header />

      {/* Screenshot Modal */}
      {selectedScreenshot && (
        <div
          className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 cursor-zoom-out"
          onClick={() => setSelectedScreenshot(null)}
        >
          <img src={selectedScreenshot} className="max-w-full max-h-full object-contain shadow-2xl rounded-lg" alt="Full screenshot" />
          <button className="absolute top-4 right-4 p-2 text-white hover:bg-white/10 rounded-full transition-colors">
            <XCircle className="w-8 h-8" />
          </button>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        {/* Chat Panel */}
        <div className={`flex flex-col ${showBrowser ? 'w-1/2' : 'w-full'} transition-all duration-300 border-r border-gray-100`}>
          {/* Empty State */}
          {messages.length === 0 && (
            <div className="flex-1 flex items-center justify-center px-4">
              <div className="text-center max-w-lg">
                <div className="w-16 h-16 mx-auto mb-6 rounded-2xl bg-gradient-to-br from-adhoc-violet to-purple-600 flex items-center justify-center shadow-lg transform -rotate-3 hover:rotate-0 transition-transform duration-300">
                  <Sparkles className="w-8 h-8 text-white" />
                </div>
                <h1 className="text-2xl font-bold text-gray-900 mb-2 tracking-tight">
                  Adhoc Web Agent
                </h1>
                <p className="text-gray-500 text-[15px] mb-8 leading-relaxed">
                  Soy un agente que puede navegar e interactuar con páginas web por vos.
                  Decime qué querés hacer y lo ejecuto mientras ves todo en tiempo real.
                </p>
                <div className="grid grid-cols-1 gap-3 max-w-sm mx-auto">
                  {suggestedPrompts.map((prompt, idx) => (
                    <button
                      key={idx}
                      onClick={() => setInput(prompt)}
                      className="group p-3.5 bg-white hover:bg-gray-50 border border-gray-200 rounded-2xl text-left transition-all shadow-sm hover:shadow-md active:scale-[0.98]"
                    >
                      <span className="text-[14px] text-gray-600 group-hover:text-gray-900 transition-colors font-medium">
                        {prompt}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Messages */}
          {messages.length > 0 && (
            <div className="flex-1 overflow-y-auto py-6 chat-container">
              <div className="max-w-2xl mx-auto px-4 space-y-8">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    {msg.role === 'assistant' ? (
                      <div className="flex gap-4 max-w-[95%] group">
                        <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-adhoc-violet to-purple-600 flex items-center justify-center shadow-sm">
                          <Globe className="w-4 h-4 text-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                          {/* Multiple actions */}
                          {msg.actions && msg.actions.length > 0 && (
                            <div className="mb-4 flex flex-col gap-3">
                              {msg.actions.map((act, i) => (
                                <ActionBadge
                                  key={i}
                                  action={act}
                                  onClickScreenshot={(s) => setSelectedScreenshot(s)}
                                />
                              ))}
                            </div>
                          )}

                          {/* Legacy single action support */}
                          {msg.action && !msg.actions && (
                            <div className="mb-2">
                              <ActionBadge
                                action={msg.action}
                                onClickScreenshot={(s) => setSelectedScreenshot(s)}
                              />
                            </div>
                          )}

                          <div className="text-[15px] leading-relaxed text-gray-800">
                            <div
                              className="bot-message max-w-none prose prose-sm prose-adhoc"
                              dangerouslySetInnerHTML={{ __html: msg.content }}
                            />
                          </div>

                          {/* Next step suggestion */}
                          {msg.nextStep && !isLoading && !isExecuting && (
                            <button
                              onClick={() => setInput(msg.nextStep!)}
                              className="mt-4 flex items-center gap-2 px-3.5 py-2 bg-adhoc-lavender text-adhoc-violet font-semibold rounded-xl transition-all hover:bg-adhoc-violet/20 active:scale-95 text-xs shadow-sm"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>{msg.nextStep}</span>
                            </button>
                          )}

                          <div className="flex items-center gap-1 mt-3 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              onClick={() => copyToClipboard(msg.rawContent || msg.content.replace(/<[^>]+>/g, ''), msg.id)}
                              className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                              title="Copiar respuesta"
                            >
                              {copiedId === msg.id ? (
                                <Check className="w-4 h-4 text-green-600" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="max-w-[80%]">
                        <div className="bg-adhoc-lavender/50 text-gray-900 px-5 py-3 rounded-2xl rounded-br-sm border border-adhoc-lavender shadow-sm">
                          <div className="text-[15px] leading-relaxed whitespace-pre-wrap font-medium">{msg.content}</div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {isLoading && (
                  <div className="flex justify-start">
                    <div className="flex gap-4 max-w-[85%]">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-adhoc-violet to-purple-600 flex items-center justify-center flex-shrink-0 animate-pulse">
                        <Globe className="w-4 h-4 text-white" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-3 py-1">
                          <div className="flex gap-1">
                            <span className="w-1.5 h-1.5 bg-adhoc-violet rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                            <span className="w-1.5 h-1.5 bg-adhoc-violet rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                            <span className="w-1.5 h-1.5 bg-adhoc-violet rounded-full animate-bounce"></span>
                          </div>
                          <span className="text-sm font-medium text-gray-400">Analizando...</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            </div>
          )}

          {/* Input Area */}
          <div className="flex-shrink-0 p-4 bg-white border-t border-gray-100">
            <div className="max-w-2xl mx-auto">
              {/* Execution controls */}
              {isExecuting && actionQueue.length > 0 && (
                <div className="mb-3 flex items-center justify-between px-4 py-3 bg-blue-50 border border-blue-200 rounded-2xl">
                  <div className="flex items-center gap-3">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <div>
                      <p className="text-sm font-medium text-blue-900">
                        Ejecutando {currentActionIndex + 1} de {actionQueue.length} acciones
                      </p>
                      <p className="text-xs text-blue-600">
                        {actionQueue[currentActionIndex]?.description || actionQueue[currentActionIndex]?.type}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handlePauseResume}
                      className="p-2 hover:bg-blue-100 rounded-lg transition-colors"
                      title={isPaused ? 'Reanudar' : 'Pausar'}
                    >
                      {isPaused ? <Play className="w-5 h-5 text-blue-700" /> : <Pause className="w-5 h-5 text-blue-700" />}
                    </button>
                    <button
                      onClick={handleStop}
                      className="p-2 hover:bg-red-100 rounded-lg transition-colors"
                      title="Detener"
                    >
                      <XCircle className="w-5 h-5 text-red-600" />
                    </button>
                  </div>
                </div>
              )}

              {/* Actions / Status */}
              <div className="flex items-center gap-3 mb-3">
                <button
                  onClick={() => setIsTutorialMode(!isTutorialMode)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all ${isTutorialMode
                    ? 'bg-red-50 border-red-200 text-red-600 shadow-sm'
                    : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
                    }`}
                  title={isTutorialMode ? 'Desactivar Modo Tutorial' : 'Activar Modo Tutorial (Graba video)'}
                >
                  <Video className={`w-3.5 h-3.5 ${isTutorialMode ? 'animate-pulse' : ''}`} />
                  Modo Tutorial
                </button>

                {lastVideoUrl && (
                  <a
                    href={lastVideoUrl}
                    download
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-green-50 border border-green-200 text-green-600 rounded-xl text-xs font-medium hover:bg-green-100 transition-all shadow-sm active:scale-95"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Bajar Video
                  </a>
                )}
              </div>

              <div className="relative bg-white rounded-3xl border border-gray-200 shadow-sm">
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Pedime que navegue a una página, haga clicks, complete formularios..."
                  className="w-full bg-transparent text-gray-900 placeholder-gray-400 resize-none px-5 py-4 pr-24 text-[15px] focus:outline-none max-h-[200px] min-h-[52px] rounded-3xl leading-relaxed"
                  rows={1}
                  disabled={isExecuting}
                />
                <div className="absolute right-3 bottom-3 flex items-center gap-2">
                  <button
                    onClick={() => setShowBrowser(!showBrowser)}
                    className={`p-2 rounded-full transition-colors ${showBrowser ? 'bg-adhoc-violet text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}
                    title={showBrowser ? 'Ocultar navegador' : 'Mostrar navegador'}
                  >
                    <Monitor className="w-4 h-4" />
                  </button>
                  <button
                    onClick={handleSend}
                    disabled={isLoading || !input.trim() || isExecuting}
                    className="w-9 h-9 bg-adhoc-violet hover:bg-adhoc-violet/90 text-white rounded-full transition-all disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed flex items-center justify-center"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <p className="text-[12px] text-gray-400 mt-3 text-center">
                El agente puede interactuar con páginas web. Verificá las acciones antes de confirmarlas.
              </p>
            </div>
          </div>
        </div>

        {/* Browser Panel */}
        {showBrowser && (
          <>
            {!browserFullscreen && <div className="w-px bg-gray-200 resize-handle" />}
            <div className={browserFullscreen ? "fixed inset-0 z-50 bg-gray-50" : "w-1/2 flex-shrink-0"}>
              <BrowserPanel
                state={browserState}
                onRefresh={handleRefreshBrowser}
                onScreenshotClick={handleScreenshotClick}
                interactiveMode={interactiveMode}
                onToggleInteractive={() => setInteractiveMode(!interactiveMode)}
                clickPosition={clickPosition}
                onTypeInBrowser={handleTypeInBrowser}
                isFullscreen={browserFullscreen}
                onToggleFullscreen={() => setBrowserFullscreen(!browserFullscreen)}
              />
            </div>
          </>
        )}
      </div>

      <Footer />
    </div>
  )
}
