import { imageType, type Scan } from '@/lib/automation'

const MAX_FILE_BYTES = 12_000_000
const LONGEST_SIDE = 1800
const MAX_UPLOAD_CHARS = 4_000_000

// Shrinks a photo in the browser. Receipts stay readable at this size and
// upload quickly on a phone connection.
export async function receiptImage(file: File): Promise<Scan> {
    if (!imageType.safeParse(file.type).success || file.size > MAX_FILE_BYTES)
        throw Error('Choose a JPEG, PNG or WebP under 12 MB.')
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(
        1,
        LONGEST_SIDE / Math.max(bitmap.width, bitmap.height)
    )
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw Error('Cannot read this image.')
    // JPEG has no transparency, and black behind black text reads as nothing.
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const data = canvas.toDataURL('image/jpeg', 0.88).split(',')[1]
    if (!data || data.length > MAX_UPLOAD_CHARS)
        throw Error('Use a smaller image of the receipt.')
    return { mimeType: 'image/jpeg', data }
}
