import { chromium, Browser, Page, BrowserContext } from 'playwright'
import path from 'path'
import fs from 'fs'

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
let isRecording = false
let lastContextRecordingState = false
let videoPath: string | null = null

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

  // Verificar si el contexto existe y si el estado de grabación cambió
  try {
    const recordingStateChanged = isRecording !== lastContextRecordingState

    if (!contextInstance || contextInstance.pages().length === 0 || recordingStateChanged) {
      if (contextInstance) {
        await contextInstance.close().catch(() => { })
      }

      lastContextRecordingState = isRecording
      const contextOptions: any = {
        viewport: { width: 1280, height: 800 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      }

      if (isRecording) {
        const videosDir = path.join(process.cwd(), 'public', 'videos')
        if (!fs.existsSync(videosDir)) {
          fs.mkdirSync(videosDir, { recursive: true })
        }
        contextOptions.recordVideo = {
          dir: videosDir,
          size: { width: 1280, height: 800 }
        }
      }

      contextInstance = await browser.newContext(contextOptions)
      pageInstance = null // Reset page si creamos nuevo contexto
    }
  } catch (error) {
    // Si el contexto falló (ej. el browser se cerró), reintentar
    browserInstance = null
    const newBrowser = await getBrowser()

    const contextOptions: any = {
      viewport: { width: 1280, height: 800 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    }

    if (isRecording) {
      const videosDir = path.join(process.cwd(), 'public', 'videos')
      if (!fs.existsSync(videosDir)) {
        fs.mkdirSync(videosDir, { recursive: true })
      }
      contextOptions.recordVideo = {
        dir: videosDir,
        size: { width: 1280, height: 800 }
      }
    }

    contextInstance = await newBrowser.newContext(contextOptions)
    pageInstance = null
  }

  // Verificar si la página existe y no está cerrada
  if (!pageInstance || pageInstance.isClosed()) {
    pageInstance = await contextInstance!.newPage()
  }

  return pageInstance
}

// Funciones auxiliares para la API interact/screenshot
export async function getCurrentState(): Promise<ActionResult> {
  const page = await getPage()
  return {
    success: true,
    screenshot: await takeScreenshot(page),
    url: page.url(),
    title: await page.title()
  }
}

export async function clickAtPosition(x: number, y: number): Promise<ActionResult> {
  const page = await getPage()
  await injectVirtualCursor(page)
  await moveCursor(page, x, y)
  await showClickEffect(page, x, y)
  await page.mouse.click(x, y)
  await page.waitForTimeout(500)
  await waitForOdoo(page)
  return await getCurrentState()
}

export async function typeText(text: string): Promise<ActionResult> {
  const page = await getPage()
  await injectVirtualCursor(page)
  // Si hay foco en algún elemento, escribir allí
  for (const char of text) {
    await page.keyboard.type(char, { delay: 40 + Math.random() * 60 })
  }
  await page.waitForTimeout(500)
  return await getCurrentState()
}

export async function pressKey(key: string): Promise<ActionResult> {
  const page = await getPage()
  await page.keyboard.press(key)
  await page.waitForTimeout(500)
  await waitForOdoo(page)
  return await getCurrentState()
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
        width: 50px;
        height: 50px;
        pointer-events: none;
        z-index: 999999;
        transition: left 0.2s ease-out, top 0.2s ease-out;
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

// Mover cursor virtual
async function moveCursor(page: Page, targetX: number, targetY: number): Promise<void> {
  const currentPos = await page.evaluate(() => {
    const cursor = document.getElementById('adhoc-cursor')
    if (cursor) {
      return {
        x: parseInt(cursor.style.left) || 0,
        y: parseInt(cursor.style.top) || 0
      }
    }
    return { x: 0, y: 0 }
  })

  const steps = 15
  for (let i = 1; i <= steps; i++) {
    const x = currentPos.x + (targetX - currentPos.x) * (i / steps)
    const y = currentPos.y + (targetY - currentPos.y) * (i / steps)

    await page.evaluate(({ x, y }) => {
      const cursor = document.getElementById('adhoc-cursor')
      if (cursor) {
        cursor.style.left = `${x}px`
        cursor.style.top = `${y}px`
      }
    }, { x, y })
    await new Promise(r => setTimeout(r, 10))
  }
}

// Mostrar efecto de click pulsante
async function showClickEffect(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(({ x, y }) => {
    const effect = document.getElementById('adhoc-click-effect')
    if (effect) {
      effect.style.left = `${x}px`
      effect.style.top = `${y}px`
      effect.classList.remove('animate')
      void effect.offsetWidth // Force reflow
      effect.classList.add('animate')
    }

    // Reproducir sonido de click (inyectado)
    try {
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
      const oscillator = audioContext.createOscillator()
      const gainNode = audioContext.createGain()

      oscillator.connect(gainNode)
      gainNode.connect(audioContext.destination)

      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(800, audioContext.currentTime)
      oscillator.frequency.exponentialRampToValueAtTime(100, audioContext.currentTime + 0.1)

      gainNode.gain.setValueAtTime(0.1, audioContext.currentTime)
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.1)

      oscillator.start()
      oscillator.stop(audioContext.currentTime + 0.1)
    } catch (e) { }
  }, { x, y })
}

// Tomar screenshot de la página actual
async function takeScreenshot(page: Page): Promise<string> {
  const buffer = await page.screenshot({ type: 'jpeg', quality: 80 })
  return `data:image/jpeg;base64,${buffer.toString('base64')}`
}

// Obtener contenido textual legible
export async function getPageContent(): Promise<string> {
  const page = await getPage()
  return await page.evaluate(() => {
    return document.body.innerText
  })
}

// Obtener estructura simplificada de elementos interactivos
export async function getPageStructure(): Promise<string> {
  const page = await getPage()
  return await page.evaluate(() => {
    const interactors = document.querySelectorAll('button, a, input, select, textarea, [role="button"], [onclick]')
    const items = Array.from(interactors).map(el => {
      const name = el.getAttribute('name') || el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.textContent?.trim().substring(0, 30) || 'unnamed'
      const type = el.tagName.toLowerCase()
      const role = el.getAttribute('role') || ''
      return `[${type}${role ? ':' + role : ''}] "${name}"`
    })
    return items.slice(0, 50).join('\n')
  })
}

// Detectar problemas comunes (errores 404, CAPTCHAs, etc)
async function detectProblems(page: Page): Promise<string | null> {
  return await page.evaluate(() => {
    const text = document.body.innerText.toLowerCase()
    if (text.includes('captcha') || text.includes('verify you are human')) return 'CAPTCHA detectado'
    if (text.includes('404 not found') || document.title.includes('404')) return 'Error 404: Página no encontrada'
    if (text.includes('acceso denegado') || text.includes('access denied')) return 'Acceso denegado'
    return null
  })
}

// Esperar a que Odoo deje de cargar
async function waitForOdoo(page: Page): Promise<void> {
  try {
    const isOdoo = await page.evaluate(() => {
      return !!document.querySelector('.o_main_navbar, .o_loading, .o_web_client')
    })
    if (!isOdoo) return
    await page.waitForSelector('.o_loading', { state: 'hidden', timeout: 5000 }).catch(() => { })
    await page.waitForTimeout(500)
  } catch (err) { }
}

export async function executeAction(action: BrowserAction): Promise<ActionResult> {
  try {
    const page = await getPage()

    switch (action.type) {
      case 'navigate': {
        if (!action.value) return { success: false, error: 'URL no proporcionada' }
        let url = action.value
        if (!url.startsWith('http')) url = 'https://' + url
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
        await waitForOdoo(page)
        await injectVirtualCursor(page)
        const problem = await detectProblems(page)
        if (problem) {
          return { success: false, error: problem, screenshot: await takeScreenshot(page), url: page.url(), title: await page.title() }
        }
        return { success: true, screenshot: await takeScreenshot(page), url: page.url(), title: await page.title() }
      }

      case 'click': {
        if (!action.target) return { success: false, error: 'Selector no proporcionado' }
        await waitForOdoo(page)
        await injectVirtualCursor(page)

        let clicked = false
        let element: any = null

        const commonOdooButtons: Record<string, string> = {
          'crear': 'button.o_list_button_add, .o_btn_create, button:has-text("Crear")',
          'guardar': '.o_form_button_save, button[name="save"], button:has-text("Guardar")',
          'editar': '.o_form_button_edit, button:has-text("Editar")',
          'descartar': '.o_form_button_cancel, button:has-text("Descartar")',
          'apps': '.o_navbar_apps_menu, .o_menu_brand'
        }

        const lowerTarget = action.target.toLowerCase()
        if (commonOdooButtons[lowerTarget]) {
          element = page.locator(commonOdooButtons[lowerTarget]).first()
          if (!(await element.isVisible({ timeout: 1000 }))) element = null
        }

        if (!element) {
          const selectors = [
            action.target,
            `text="${action.target}"`,
            `[aria-label*="${action.target}" i]`,
            `button:has-text("${action.target}")`,
            `a:has-text("${action.target}")`,
            `[title*="${action.target}" i]`,
          ]
          for (const s of selectors) {
            try {
              const el = page.locator(s).first()
              if (await el.isVisible({ timeout: 800 })) {
                element = el
                break
              }
            } catch { }
          }
        }

        if (element) {
          const box = await element.boundingBox()
          if (box) {
            const tx = box.x + box.width / 2
            const ty = box.y + box.height / 2
            await moveCursor(page, tx, ty)
            await showClickEffect(page, tx, ty)
            await element.click({ timeout: 5000 })
            clicked = true
          }
        }

        if (!clicked) return { success: false, error: `No se encontró: ${action.target}` }

        await page.waitForTimeout(500)
        await waitForOdoo(page)
        const problem = await detectProblems(page)
        const screenshot = await takeScreenshot(page)
        return { success: !problem, error: problem || undefined, screenshot, url: page.url(), title: await page.title() }
      }

      case 'type': {
        if (!action.target || action.value === undefined) return { success: false, error: 'Target o valor faltante' }
        await injectVirtualCursor(page)
        let found = false
        const selectors = [action.target, `input[name="${action.target}"]`, `input[placeholder*="${action.target}" i]`, `[aria-label*="${action.target}" i]`]

        for (const s of selectors) {
          try {
            const el = page.locator(s).first()
            if (await el.isVisible({ timeout: 1000 })) {
              const box = await el.boundingBox()
              if (box) await moveCursor(page, box.x + box.width / 2, box.y + box.height / 2)
              await el.focus()
              await el.fill('')

              // Simulación de tipeo
              for (const char of action.value) {
                await page.keyboard.type(char, { delay: 40 + Math.random() * 60 })
              }
              found = true
              break
            }
          } catch { }
        }
        if (!found) return { success: false, error: `Campo no encontrado: ${action.target}` }
        return { success: true, screenshot: await takeScreenshot(page), url: page.url(), title: await page.title() }
      }

      case 'key': {
        if (!action.value) return { success: false, error: 'Tecla no proporcionada' }
        await page.keyboard.press(action.value)
        await page.waitForTimeout(500)
        await waitForOdoo(page)
        return { success: true, screenshot: await takeScreenshot(page), url: page.url(), title: await page.title() }
      }

      case 'wait': {
        const ms = parseInt(action.value || '1000')
        await page.waitForTimeout(ms)
        return { success: true, screenshot: await takeScreenshot(page) }
      }

      case 'screenshot':
        return { success: true, screenshot: await takeScreenshot(page) }

      default:
        return { success: false, error: 'Acción no soportada' }
    }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function startRecording() { isRecording = true }
export async function stopRecording() {
  isRecording = false
  if (pageInstance) {
    const video = pageInstance.video()
    if (video) {
      const fullPath = await video.path()
      return path.basename(fullPath)
    }
  }
  return null
}
