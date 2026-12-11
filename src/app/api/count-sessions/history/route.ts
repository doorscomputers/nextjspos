import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma.simple'
import { getCountWebUser } from '@/lib/countSessionAuth'
import { parseMismatchFilter } from '@/lib/countSessionReview'
import { getCountHistory } from '@/lib/countHistory'

export const dynamic = 'force-dynamic' // always per request (auth + live data)

/**
 * GET /api/count-sessions/history?from=YYYY-MM-DD&to=YYYY-MM-DD[&locationId=][&item=]
 * Every count of an item: mobile counts, Excel uploads and manual corrections.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await getCountWebUser('view')
    if ('error' in auth) return auth.error

    const q = request.nextUrl.searchParams
    const filter = parseMismatchFilter({ from: q.get('from'), to: q.get('to'), locationId: q.get('locationId') }, auth.locationIds)
    if ('error' in filter) return NextResponse.json({ error: filter.error }, { status: 400 })

    const [history, locations] = await Promise.all([
      getCountHistory({
        businessId: auth.businessId,
        locationIds: auth.locationIds,
        ...filter,
        item: (q.get('item') ?? '').slice(0, 100),
      }),
      prisma.businessLocation.findMany({
        where: {
          businessId: auth.businessId,
          deletedAt: null,
          ...(auth.locationIds !== null ? { id: { in: auth.locationIds } } : {}),
        },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ])
    return NextResponse.json({ ...history, locations })
  } catch (error) {
    console.error('[COUNT HISTORY] report failed', error)
    return NextResponse.json({ error: 'Failed to load the count history' }, { status: 500 })
  }
}
