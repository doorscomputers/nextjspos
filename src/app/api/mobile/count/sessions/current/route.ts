import { NextResponse } from 'next/server'
import { closePastDayCounts, ensureTodayCount, mobileRoute, sessionView } from '@/lib/mobileCount'

export const dynamic = 'force-dynamic' // always per request (auth + live data)

/**
 * GET /api/mobile/count/sessions/current — TODAY's count at the token's branch (one count per day).
 * Opening the app starts today's count automatically and joins the counter to it.
 */
export const GET = mobileRoute(async (_req, me) => {
  await closePastDayCounts({ businessId: me.businessId, locationId: me.locationId })
  const id = await ensureTodayCount(me)
  return NextResponse.json({ session: await sessionView(id, me) })
})
