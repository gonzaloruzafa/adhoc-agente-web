import { NextRequest, NextResponse } from 'next/server'
import { stopRecording } from '@/lib/browser-agent'

export const runtime = 'nodejs'

export async function POST() {
    try {
        const videoFileName = await stopRecording()
        return NextResponse.json({ success: true, videoFileName })
    } catch (error: any) {
        console.error('Stop Recording Error:', error)
        return NextResponse.json(
            { error: error.message || 'Error al detener grabación' },
            { status: 500 }
        )
    }
}
