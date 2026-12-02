import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma.simple'
import { closePastDayCounts, mobileRoute, sessionView } from '@/lib/mobileCount'

export const dynamic = 'force-dynamic' // always per request (auth + live data)

/** GET /api/mobile/count/sessions/current — TODAY's count at the token's branch, or null (one count per day). */
export const GET = mobileRoute(async (_req, me) => {
  await closePastDayCounts({ businessId: me.businessId, locationId: me.locationId })
  const active = await prisma.countSession.findFirst({
    where: { businessId: me.businessId, activeLocationId: me.locationId },
    select: { id: true },
  })
  return NextResponse.json({ session: active ? await sessionView(active.id, me) : null })
})
