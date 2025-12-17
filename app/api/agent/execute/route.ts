import { NextRequest, NextResponse } from 'next/server'
import { executeAction } from '@/lib/browser-agent'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function POST(request: NextRequest) {
  try {
    const action = await request.json()

    if (!action || !action.type) {
      return NextResponse.json(
        { error: 'Acción inválida' },
        { status: 400 }
      )
    }

    console.log('Executing single action:', action)
    const result = await executeAction(action)

    return NextResponse.json({
      success: result.success,
      screenshot: result.screenshot,
      url: result.url,
      title: result.title,
      error: result.error,
      extractedData: result.extractedData,
    })
  } catch (error: any) {
    console.error('Execute API Error:', error)
    return NextResponse.json(
      { error: error.message || 'Error al ejecutar acción' },
      { status: 500 }
    )
  }
}
