import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma.simple'

/**
 * Stock must not be corrected at a branch while its mobile count is in progress
 * (session open or sent back). Otherwise the system qty changes under the counters
 * and a short item "matches" the count. Fix it after the count is submitted.
 *
 * Returns a 409 response to send back, or null when no count is in progress.
 */
export async function blockIfCounting(businessId: number, locationIds: number[]): Promise<NextResponse | null> {
  if (locationIds.length === 0) return null
  const counting = await prisma.countSession.findMany({
    where: { businessId, locationId: { in: [...new Set(locationIds)] }, status: { in: ['open', 'sent_back'] } },
    select: { id: true, locationId: true },
    orderBy: { id: 'asc' },
  })
  if (counting.length === 0) return null
  const names = await prisma.businessLocation.findMany({
    where: { id: { in: counting.map(s => s.locationId) } },
    select: { id: true, name: true },
  })
  const nameOf = new Map(names.map(l => [l.id, l.name]))
  const which = counting.map(s => `${nameOf.get(s.locationId) ?? 'this branch'} (count #${s.id})`).join(', ')
  const text = `Counting is in progress at ${which}. Stock corrections there are locked until the count is submitted.`
  // `message` too: the Admin Physical Inventory page shows `message` on failure.
  return NextResponse.json({ success: false, error: text, message: text }, { status: 409 })
}
