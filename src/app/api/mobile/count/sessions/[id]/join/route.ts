import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma.simple'
import { MobileError, closePastDayCounts, getOwnSession, lockSession, mobileRoute, sessionView } from '@/lib/mobileCount'
import { isPastDayCount } from '@/lib/mobileCountRules'

type Ctx = { params: Promise<{ id: string }> }

/**
 * POST /api/mobile/count/sessions/:id/join
 * Allowed while open, sent back or submitted (not yet approved). Joining a sent-back or
 * submitted session reopens it so more counts can be added; it must be submitted again.
 * Only TODAY's count: a count from an earlier day is closed and locked (one count per day).
 */
export const POST = mobileRoute<Ctx>(async (_req, me, { params }) => {
  const sessionId = Number((await params).id)
  await closePastDayCounts({ businessId: me.businessId, locationId: me.locationId })
  await prisma.$transaction(async tx => {
    await lockSession(tx, sessionId)
    const s = await getOwnSession(tx, sessionId, me)
    if (isPastDayCount(s.startedAt, new Date())) {
      throw new MobileError(409, "This count is from an earlier day and is locked. Start today's count.")
    }
    if (s.status !== 'open' && s.status !== 'sent_back' && s.status !== 'submitted') {
      throw new MobileError(409, 'This count is being approved or is closed. Start a new count instead.')
    }
    if (s.status !== 'open') {
      await tx.countSession.update({
        where: { id: sessionId },
        data: { status: 'open', submittedAt: null, submittedBy: null },
      })
    }
    await tx.countSessionCounter.upsert({
      where: { sessionId_userId: { sessionId, userId: me.userId } },
      update: { doneAt: null },
      create: { sessionId, userId: me.userId, userName: me.name },
    })
  })
  return NextResponse.json({ session: await sessionView(sessionId, me) })
})
