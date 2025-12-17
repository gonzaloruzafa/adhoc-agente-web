import { NextRequest, NextResponse } from 'next/server'
import { clickAtPosition, typeText, pressKey } from '@/lib/browser-agent'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function POST(request: NextRequest) {
  try {
    const { type, x, y, text, key } = await request.json()

    if (type === 'click' && x !== undefined && y !== undefined) {
      const result = await clickAtPosition(x, y)
      
      return NextResponse.json({
        success: result.success,
        screenshot: result.screenshot,
        url: result.url,
        title: result.title,
        error: result.error,
      })
    }

    if (type === 'type' && text) {
      const result = await typeText(text)
      
      return NextResponse.json({
        success: result.success,
        screenshot: result.screenshot,
        url: result.url,
        title: result.title,
        error: result.error,
      })
    }

    if (type === 'key' && key) {
      const result = await pressKey(key)
      
      return NextResponse.json({
        success: result.success,
        screenshot: result.screenshot,
        url: result.url,
        title: result.title,
        error: result.error,
      })
    }

    return NextResponse.json(
      { error: 'Tipo de interacción no válida' },
      { status: 400 }
    )
  } catch (error: any) {
    console.error('Interact API Error:', error)
    return NextResponse.json(
      { error: error.message || 'Error en la interacción' },
      { status: 500 }
    )
  }
}
