import { NextRequest, NextResponse } from 'next/server'
import { getCurrentState } from '@/lib/browser-agent'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function GET(request: NextRequest) {
  try {
    // Simplemente obtener el estado actual sin navegar
    const state = await getCurrentState()

    return NextResponse.json({
      screenshot: state.screenshot,
      url: state.url,
      title: state.title,
    })
  } catch (error: any) {
    console.error('Screenshot API Error:', error)
    return NextResponse.json(
      { error: error.message || 'Error al tomar screenshot' },
      { status: 500 }
    )
  }
}
