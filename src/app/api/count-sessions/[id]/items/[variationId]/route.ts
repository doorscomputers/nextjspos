import { NextRequest, NextResponse } from 'next/server'
import { getCountWebUser } from '@/lib/countSessionAuth'
import { getCountItemDetail } from '@/lib/countSessionReview'

export const dynamic = 'force-dynamic' // always per request (auth + live data)

/** GET /api/count-sessions/:id/items/:variationId — "Why" details of one counted item (read-only). */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; variationId: string }> }
) {
  try {
    const auth = await getCountWebUser('view')
    if ('error' in auth) return auth.error

    const { id, variationId } = await params
    const sessionId = Number(id)
    const vId = Number(variationId)
    if (!Number.isInteger(sessionId) || !Number.isInteger(vId)) {
      return NextResponse.json({ error: 'Invalid item' }, { status: 400 })
    }

    const detail = await getCountItemDetail(sessionId, auth.businessId, vId)
    if (!detail || (auth.locationIds !== null && !auth.locationIds.includes(detail.locationId))) {
      return NextResponse.json({ error: 'Item not found in this count' }, { status: 404 })
    }
    return NextResponse.json(detail)
  } catch (error) {
    console.error('[COUNT SESSIONS] item detail failed', error)
    return NextResponse.json({ error: 'Failed to load item details' }, { status: 500 })
  }
}
