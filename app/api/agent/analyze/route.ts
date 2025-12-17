import { NextRequest, NextResponse } from 'next/server'
import { getPageContent, getCurrentState } from '@/lib/browser-agent'
import { GoogleGenerativeAI } from '@google/generative-ai'
import OpenAI from 'openai'

export const runtime = 'nodejs'
export const maxDuration = 30

const openai = process.env.OPENAI_API_KEY 
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null

const gemini = process.env.GEMINI_API_KEY
  ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
  : null

export async function POST(request: NextRequest) {
  try {
    const { situation } = await request.json()

    if (!gemini && !openai) {
      return NextResponse.json(
        { error: 'Se requiere API key' },
        { status: 500 }
      )
    }

    // Obtener estado actual del navegador
    const state = await getCurrentState()
    const content = await getPageContent()

    const prompt = `Situación: ${situation}

URL actual: ${state.url}
Contenido de la página (extracto): ${content.substring(0, 2000)}

Analiza la situación y responde en JSON con:
{
  "analysis": "Tu análisis de qué está pasando",
  "recommendation": "Qué debería hacer el usuario ahora",
  "canContinue": true/false,
  "suggestedAction": "Acción sugerida (si aplica)"
}

Si hay CAPTCHA, bloq ueo, o error: canContinue debe ser false.`

    let responseText = ''

    if (gemini) {
      const model = gemini.getGenerativeModel({ 
        model: 'gemini-2.0-flash-exp',
        generationConfig: {
          responseMimeType: 'application/json',
        },
      })
      const result = await model.generateContent(prompt)
      responseText = result.response.text()
    } else if (openai) {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o',
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' },
      })
      responseText = completion.choices[0]?.message?.content || ''
    }

    const analysis = JSON.parse(responseText)

    return NextResponse.json(analysis)
  } catch (error: any) {
    console.error('Analyze API Error:', error)
    return NextResponse.json(
      { error: error.message || 'Error al analizar' },
      { status: 500 }
    )
  }
}
