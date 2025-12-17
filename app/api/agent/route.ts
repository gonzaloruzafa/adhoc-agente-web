import { NextRequest, NextResponse } from 'next/server'
import { runAgent } from '@/lib/agent-orchestrator'

export const runtime = 'nodejs'
export const maxDuration = 60 // 60 segundos máximo

export async function POST(request: NextRequest) {
  try {
    const { message, history = [], currentUrl = '' } = await request.json()

    if (!message) {
      return NextResponse.json(
        { error: 'Mensaje requerido' },
        { status: 400 }
      )
    }

    const response = await runAgent(message, history, currentUrl)

    return NextResponse.json(response)
  } catch (error: any) {
    console.error('API Error:', error)
    return NextResponse.json(
      { error: error.message || 'Error interno del servidor' },
      { status: 500 }
    )
  }
}
