import { NextRequest, NextResponse } from 'next/server'
import { startRecording } from '@/lib/browser-agent'

export const runtime = 'nodejs'

export async function POST() {
    try {
        await startRecording()
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('Start Recording Error:', error)
        return NextResponse.json(
            { error: error.message || 'Error al iniciar grabación' },
            { status: 500 }
        )
    }
}
