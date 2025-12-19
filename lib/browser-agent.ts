import { chromium, Browser, Page, BrowserContext } from 'playwright'

export interface BrowserAction {
  type: 'navigate' | 'click' | 'type' | 'screenshot' | 'scroll' | 'wait' | 'extract' | 'hover' | 'key'
  target?: string
  value?: string
  description?: string
}

export interface ActionResult {
  success: boolean
  screenshot?: string
  url?: string
  title?: string
  error?: string
  extractedData?: string
}

// Singleton para mantener el browser vivo entre requests
let browserInstance: Browser | null = null
let contextInstance: BrowserContext | null = null
let pageInstance: Page | null = null

async function getBrowser(): Promise<Browser> {
  if (!browserInstance) {
    const wsEndpoint = process.env.BROWSER_WS_ENDPOINT

    if (wsEndpoint) {
      console.log('Connecting to remote browser at:', wsEndpoint)
      browserInstance = await chromium.connectOverCDP(wsEndpoint)
    } else {
      browserInstance = await chromium.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--disable-gpu',
          '--window-size=1280,800',
        ],
      })
    }
  }
  return browserInstance
}

async function getPage(): Promise<Page> {
  const browser = await getBrowser()

  // Verificar si el contexto existe y está abierto
  try {
    if (!contextInstance || contextInstance.pages().length === 0) {
      contextInstance = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      })
      pageInstance = null // Reset page si creamos nuevo contexto
    }
  } catch (error) {
    // Si el contexto falló (ej. el browser se cerró), reintentar
    browserInstance = null
    const newBrowser = await getBrowser()
    contextInstance = await newBrowser.newContext({
      viewport: { width: 1280, height: 800 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    })
    pageInstance = null
  }

  // Verificar si la página existe y no está cerrada
  if (!pageInstance || pageInstance.isClosed()) {
    pageInstance = await contextInstance!.newPage()
  }

  return pageInstance
}

// Inyectar cursor virtual en la página
async function injectVirtualCursor(page: Page): Promise<void> {
  await page.evaluate(() => {
    // Solo inyectar si no existe ya
    if (document.getElementById('adhoc-cursor')) return

    // Crear estilos
    const style = document.createElement('style')
    style.id = 'adhoc-cursor-style'
    style.textContent = `
      #adhoc-cursor {
        position: fixed;
        width: 40px;
        height: 40px;
        pointer-events: none;
        z-index: 999999;
        transition: left 0.15s ease-out, top 0.15s ease-out;
      }
      #adhoc-cursor svg {
        width: 100%;
        height: 100%;
        filter: drop-shadow(3px 3px 4px rgba(0,0,0,0.5));
      }
      #adhoc-click-effect {
        position: fixed;
        width: 60px;
        height: 60px;
        border-radius: 50%;
        background: radial-gradient(circle, rgba(255,255,255,0.8) 0%, rgba(255,255,255,0.4) 50%, rgba(255,255,255,0) 100%);
        border: 2px solid rgba(255,255,255,0.9);
        pointer-events: none;
        z-index: 999998;
        transform: translate(-50%, -50%) scale(0);
        opacity: 0;
      }
      #adhoc-click-effect.animate {
        animation: clickPulse 0.6s ease-out forwards;
      }
      @keyframes clickPulse {
        0% {
          transform: translate(-50%, -50%) scale(0.3);
          opacity: 1;
        }
        50% {
          transform: translate(-50%, -50%) scale(1.2);
          opacity: 0.8;
        }
        100% {
          transform: translate(-50%, -50%) scale(2.5);
          opacity: 0;
        }
      }
    `
    document.head.appendChild(style)

    // Crear cursor (blanco)
    const cursor = document.createElement('div')
    cursor.id = 'adhoc-cursor'
    cursor.innerHTML = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5.5 3.21V20.8c0 .45.54.67.85.35l4.86-4.86a.5.5 0 0 1 .35-.15h6.87a.5.5 0 0 0 .35-.85L6.35 2.86a.5.5 0 0 0-.85.35z" fill="#ffffff" stroke="#000" stroke-width="2"/></svg>'
    cursor.style.left = '-100px'
    cursor.style.top = '-100px'
    document.body.appendChild(cursor)

    // Crear efecto de click
    const clickEffect = document.createElement('div')
    clickEffect.id = 'adhoc-click-effect'
    document.body.appendChild(clickEffect)
  })
}

// Mover cursor virtual a una posición
async function moveCursor(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(({ x, y }) => {
    const cursor = document.getElementById('adhoc-cursor')
    if (cursor) {
      cursor.style.left = `${x}px`
      cursor.style.top = `${y}px`
    }
  }, { x, y })
}

// Mostrar efecto de click con sonido
async function showClickEffect(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(({ x, y }) => {
    const effect = document.getElementById('adhoc-click-effect')
    if (effect) {
      effect.style.left = `${x}px`
      effect.style.top = `${y}px`
      effect.classList.remove('animate')
      // Force reflow
      void effect.offsetWidth
      effect.classList.add('animate')

      // Sonido de click
      try {
        const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
        const oscillator = audioContext.createOscillator()
        const gainNode = audioContext.createGain()

        oscillator.connect(gainNode)
        gainNode.connect(audioContext.destination)

        oscillator.frequency.value = 800
        oscillator.type = 'sine'

        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime)
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.1)

        oscillator.start(audioContext.currentTime)
        oscillator.stop(audioContext.currentTime + 0.1)
      } catch (e) {
        // Silenciar errores de audio
      }
    }
  }, { x, y })
}

// Obtener estructura simplificada de la página para el AI (interna)
async function getPageStructureInternal(page: Page): Promise<string> {
  try {
    return await page.evaluate(() => {
      const elements: string[] = []

      // Obtener botones
      document.querySelectorAll('button, [role="button"], input[type="submit"], input[type="button"]').forEach((el, i) => {
        if (i < 20) {
          const text = (el as HTMLElement).innerText?.trim() || el.getAttribute('aria-label') || el.getAttribute('title') || ''
          if (text) elements.push(`[BOTÓN] "${text}"`)
        }
      })

      // Obtener links
      document.querySelectorAll('a[href]').forEach((el, i) => {
        if (i < 20) {
          const text = (el as HTMLElement).innerText?.trim()
          if (text && text.length < 50) elements.push(`[LINK] "${text}"`)
        }
      })

      // Obtener inputs
      document.querySelectorAll('input, textarea, select').forEach((el, i) => {
        if (i < 20) {
          const input = el as HTMLInputElement
          const label = input.placeholder || input.getAttribute('aria-label') || input.name || input.id || ''
          const type = input.type || 'text'
          if (label) elements.push(`[CAMPO ${type.toUpperCase()}] "${label}"`)
        }
      })

      // Obtener headings
      document.querySelectorAll('h1, h2, h3').forEach((el, i) => {
        if (i < 10) {
          const text = (el as HTMLElement).innerText?.trim()
          if (text) elements.push(`[TÍTULO] "${text}"`)
        }
      })

      return elements.slice(0, 50).join('\n')
    })
  } catch {
    return ''
  }
}

// Exportar versión pública de getPageStructure
export async function getPageStructure(): Promise<string> {
  try {
    const page = await getPage()
    return await getPageStructureInternal(page)
  } catch {
    return ''
  }
}

async function detectProblems(page: Page): Promise<string | null> {
  try {
    const pageText = await page.evaluate(() => document.body.innerText.toLowerCase())

    // Detectar CAPTCHAs
    if (pageText.includes('captcha') ||
      pageText.includes('not a robot') ||
      pageText.includes('verify you are human') ||
      pageText.includes('unusual traffic')) {
      return 'CAPTCHA o verificación de bot detectada'
    }

    // Detectar rate limiting
    if (pageText.includes('too many requests') ||
      pageText.includes('try again later') ||
      pageText.includes('rate limit')) {
      return 'Límite de requests alcanzado'
    }

    // Detectar errores HTTP
    if (pageText.includes('403 forbidden') ||
      pageText.includes('access denied') ||
      pageText.includes('blocked')) {
      return 'Acceso bloqueado'
    }

    return null
  } catch {
    return null
  }
}

export async function executeAction(action: BrowserAction): Promise<ActionResult> {
  try {
    const page = await getPage()

    switch (action.type) {
      case 'navigate': {
        if (!action.value) {
          return { success: false, error: 'URL no proporcionada' }
        }
        // Asegurar que la URL tenga protocolo
        let url = action.value
        if (!url.startsWith('http://') && !url.startsWith('https://')) {
          url = 'https://' + url
        }
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 })
        await page.waitForTimeout(800)

        // Inyectar cursor virtual
        await injectVirtualCursor(page)

        // Detectar problemas
        const problem = await detectProblems(page)
        if (problem) {
          const screenshot = await takeScreenshot(page)
          return {
            success: false,
            error: problem,
            screenshot,
            url: page.url(),
            title: await page.title(),
          }
        }

        const screenshot = await takeScreenshot(page)
        return {
          success: true,
          screenshot,
          url: page.url(),
          title: await page.title(),
        }
      }

      case 'click': {
        if (!action.target) {
          return { success: false, error: 'Selector no proporcionado' }
        }

        // Inyectar cursor virtual
        await injectVirtualCursor(page)

        // Intentar diferentes estrategias de selector
        let clicked = false
        let element: any = null

        // Lista de selectores a probar
        const selectors = [
          action.target,
          `text="${action.target}"`,
          `text=${action.target}`,
          `xpath=//*[contains(text(), "${action.target}")]`,
          `[aria-label*="${action.target}" i]`,
          `button:has-text("${action.target}")`,
          `a:has-text("${action.target}")`,
          `[title*="${action.target}" i]`,
        ]

        for (const selector of selectors) {
          try {
            element = page.locator(selector).first()
            if (await element.isVisible({ timeout: 1000 })) {
              // Obtener posición del elemento
              const box = await element.boundingBox()
              if (box) {
                // Mover cursor hacia el elemento con animación
                const targetX = box.x + box.width / 2
                const targetY = box.y + box.height / 2

                await moveCursor(page, targetX, targetY)
                await page.waitForTimeout(150)

                // Mostrar efecto de click
                await showClickEffect(page, targetX, targetY)

                // Hacer click
                await element.click({ timeout: 3000 })
                clicked = true
                break
              }
            }
          } catch {
            continue
          }
        }

        if (!clicked) {
          return { success: false, error: `No se encontró el elemento: ${action.target}` }
        }

        await page.waitForTimeout(500)

        // Verificar problemas después del click
        const problem = await detectProblems(page)
        if (problem) {
          const screenshot = await takeScreenshot(page)
          return {
            success: false,
            error: problem,
            screenshot,
            url: page.url(),
            title: await page.title(),
          }
        }

        const screenshot = await takeScreenshot(page)
        return {
          success: true,
          screenshot,
          url: page.url(),
          title: await page.title(),
        }
      }

      case 'type': {
        if (!action.target || action.value === undefined) {
          return { success: false, error: 'Selector o valor no proporcionado' }
        }

        // Inyectar cursor virtual
        await injectVirtualCursor(page)

        // Intentar diferentes estrategias
        let found = false
        let fieldElement: any = null
        const selectors = [
          action.target,
          `input[name="${action.target}"]`,
          `input[placeholder*="${action.target}" i]`,
          `textarea[name="${action.target}"]`,
          `[aria-label*="${action.target}" i]`,
          `input[id="${action.target}"]`,
        ]

        for (const selector of selectors) {
          try {
            fieldElement = page.locator(selector).first()
            if (await fieldElement.isVisible({ timeout: 1000 })) {
              // Obtener posición del campo
              const box = await fieldElement.boundingBox()
              if (box) {
                // Mover cursor al campo
                const targetX = box.x + box.width / 2
                const targetY = box.y + box.height / 2
                await moveCursor(page, targetX, targetY)
                await page.waitForTimeout(100)

                // Click en el campo
                await showClickEffect(page, targetX, targetY)
              }
            }

            // Hacer foco en el campo
            await fieldElement.focus()
            await page.waitForTimeout(100)

            // Limpiar campo
            await fieldElement.fill('')

            // Escribir con simulación de tipeo y sonido
            await page.evaluate((text: string) => {
              const playTypingSound = () => {
                try {
                  const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
                  const oscillator = audioContext.createOscillator()
                  const gainNode = audioContext.createGain()

                  oscillator.connect(gainNode)
                  gainNode.connect(audioContext.destination)

                  oscillator.frequency.value = 400 + Math.random() * 200
                  oscillator.type = 'square'

                  gainNode.gain.setValueAtTime(0.08, audioContext.currentTime)
                  gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.04)

                  oscillator.start(audioContext.currentTime)
                  oscillator.stop(audioContext.currentTime + 0.04)
                } catch (e) {
                  // Silenciar errores de audio
                }
              }

              // Reproducir sonidos
              for (let i = 0; i < text.length; i++) {
                setTimeout(() => playTypingSound(), i * 50)
              }
            }, action.value)

            // Escribir carácter por carácter
            for (const char of action.value) {
              await page.keyboard.type(char, { delay: 50 })
            }

            found = true
            break
          } catch {
            continue
          }
        }

        if (!found) {
          return { success: false, error: `No se encontró el campo: ${action.target}` }
        }

        await page.waitForTimeout(200)
        const screenshot = await takeScreenshot(page)
        return {
          success: true,
          screenshot,
          url: page.url(),
          title: await page.title(),
        }
      }

      case 'hover': {
        if (!action.target) {
          return { success: false, error: 'Selector no proporcionado' }
        }
        await page.hover(action.target, { timeout: 3000 })
        await page.waitForTimeout(200)
        const screenshot = await takeScreenshot(page)
        return {
          success: true,
          screenshot,
          url: page.url(),
          title: await page.title(),
        }
      }

      case 'scroll': {
        const direction = action.value === 'up' ? -500 : 500
        await page.mouse.wheel(0, direction)
        await page.waitForTimeout(500)
        const screenshot = await takeScreenshot(page)
        return {
          success: true,
          screenshot,
          url: page.url(),
          title: await page.title(),
        }
      }

      case 'wait': {
        const ms = parseInt(action.value || '2000')
        await page.waitForTimeout(ms)
        const screenshot = await takeScreenshot(page)
        return {
          success: true,
          screenshot,
          url: page.url(),
          title: await page.title(),
        }
      }

      case 'screenshot': {
        const screenshot = await takeScreenshot(page)
        return {
          success: true,
          screenshot,
          url: page.url(),
          title: await page.title(),
        }
      }

      case 'extract': {
        // Extraer texto de la página o de un selector específico
        let text = ''
        if (action.target) {
          try {
            text = await page.locator(action.target).textContent() || ''
          } catch {
            text = await page.locator(`text=${action.target}`).textContent() || ''
          }
        } else {
          text = await page.locator('body').innerText()
          // Limitar a los primeros 5000 caracteres
          text = text.substring(0, 5000)
        }

        const screenshot = await takeScreenshot(page)
        return {
          success: true,
          screenshot,
          url: page.url(),
          title: await page.title(),
          extractedData: text,
        }
      }

      case 'key': {
        if (!action.value) {
          return { success: false, error: 'Tecla no proporcionada' }
        }
        await page.keyboard.press(action.value)
        await page.waitForTimeout(1000)
        const screenshot = await takeScreenshot(page)
        return {
          success: true,
          screenshot,
          url: page.url(),
          title: await page.title(),
        }
      }

      default:
        return { success: false, error: `Acción no soportada: ${action.type}` }
    }
  } catch (error: any) {
    console.error('Error executing action:', error)
    return {
      success: false,
      error: error.message || 'Error desconocido',
    }
  }
}

async function takeScreenshot(page: Page): Promise<string> {
  const buffer = await page.screenshot({
    type: 'jpeg',
    quality: 80,
    fullPage: false,
  })
  return `data:image/jpeg;base64,${buffer.toString('base64')}`
}

export async function getCurrentState(): Promise<{ url: string; title: string; screenshot: string | null }> {
  try {
    const page = await getPage()

    // Si está en about:blank, intentar esperar un poco
    if (page.url() === 'about:blank') {
      await page.waitForTimeout(500)
    }

    const screenshot = await takeScreenshot(page)
    return {
      url: page.url(),
      title: await page.title(),
      screenshot,
    }
  } catch (error) {
    console.error('[getCurrentState] Error:', error)
    return {
      url: '',
      title: '',
      screenshot: null,
    }
  }
}

export async function getPageContent(): Promise<string> {
  try {
    const page = await getPage()
    // Obtener texto visible de la página
    const text = await page.evaluate(() => {
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT,
        null
      )
      const texts: string[] = []
      let node
      while (node = walker.nextNode()) {
        const text = node.textContent?.trim()
        if (text && text.length > 2) {
          texts.push(text)
        }
      }
      return texts.join(' ').substring(0, 8000)
    })
    return text
  } catch {
    return ''
  }
}

export async function clickAtPosition(x: number, y: number): Promise<ActionResult> {
  try {
    const page = await getPage()
    const urlBefore = page.url()

    console.log(`[Click] URL antes del click: ${urlBefore}`)

    // Inyectar cursor virtual
    await injectVirtualCursor(page)

    // Mover cursor a la posición
    await moveCursor(page, x, y)
    await page.waitForTimeout(200)

    // Mostrar efecto de click
    await showClickEffect(page, x, y)

    // Click en las coordenadas específicas usando mouse (más preciso para CAPTCHAs)
    await page.mouse.click(x, y)

    // Esperar un momento inicial
    await page.waitForTimeout(500)

    // Verificar si la página está navegando
    let attempts = 0
    const maxAttempts = 3
    while (page.url() === 'about:blank' && urlBefore !== 'about:blank' && attempts < maxAttempts) {
      console.log(`[Click] Página en about:blank, esperando... (intento ${attempts + 1}/${maxAttempts})`)
      await page.waitForTimeout(500)
      attempts++
    }

    console.log(`[Click] URL después del click: ${page.url()}`)

    // Si la URL cambió, esperar estabilización
    if (page.url() !== urlBefore && page.url() !== 'about:blank') {
      try {
        await page.waitForLoadState('domcontentloaded', { timeout: 2000 })
      } catch {
        // Continuar si hay timeout
      }
    } else if (page.url() === urlBefore) {
      // Si no cambió la URL, esperar un poco más para cambios dinámicos
      await page.waitForTimeout(500)
    }

    // Detectar problemas después del click
    const problem = await detectProblems(page)
    if (problem) {
      const screenshot = await takeScreenshot(page)
      return {
        success: false,
        error: problem,
        screenshot,
        url: page.url(),
        title: await page.title(),
      }
    }

    const screenshot = await takeScreenshot(page)
    return {
      success: true,
      screenshot,
      url: page.url(),
      title: await page.title(),
    }
  } catch (error: any) {
    console.error('Error clicking at position:', error)
    return {
      success: false,
      error: error.message || 'Error al hacer click',
    }
  }
}

export async function typeText(text: string): Promise<ActionResult> {
  try {
    const page = await getPage()

    // Escribir el texto (el foco debe estar en un input)
    await page.keyboard.type(text)
    await page.waitForTimeout(500)

    const screenshot = await takeScreenshot(page)
    return {
      success: true,
      screenshot,
      url: page.url(),
      title: await page.title(),
    }
  } catch (error: any) {
    console.error('Error typing text:', error)
    return {
      success: false,
      error: error.message || 'Error al escribir',
    }
  }
}

export async function pressKey(key: string): Promise<ActionResult> {
  try {
    const page = await getPage()

    await page.keyboard.press(key)
    await page.waitForTimeout(1500)

    const screenshot = await takeScreenshot(page)
    return {
      success: true,
      screenshot,
      url: page.url(),
      title: await page.title(),
    }
  } catch (error: any) {
    return {
      success: false,
      error: error.message || 'Error al presionar tecla',
    }
  }
}

export async function closeBrowser(): Promise<void> {
  if (pageInstance) {
    await pageInstance.close()
    pageInstance = null
  }
  if (contextInstance) {
    await contextInstance.close()
    contextInstance = null
  }
  if (browserInstance) {
    await browserInstance.close()
    browserInstance = null
  }
}
