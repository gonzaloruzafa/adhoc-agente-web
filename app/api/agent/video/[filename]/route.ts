import { NextRequest, NextResponse } from 'next/server'
import path from 'path'
import fs from 'fs'

export const runtime = 'nodejs'

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ filename: string }> }
) {
    try {
        const { filename } = await params
        const videoPath = path.join(process.cwd(), 'public', 'videos', filename)

        if (!fs.existsSync(videoPath)) {
            return new NextResponse('Video no encontrado', { status: 404 })
        }

        const fileBuffer = fs.readFileSync(videoPath)

        return new NextResponse(fileBuffer, {
            headers: {
                'Content-Type': 'video/webm',
                'Content-Disposition': `attachment; filename="${filename}"`,
            },
        })
    } catch (error: any) {
        console.error('Serve Video Error:', error)
        return new NextResponse('Error al servir video', { status: 500 })
    }
}
