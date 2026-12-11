/**
 * Web side of the Mobile Physical Count: review data + approval posting.
 * Spec: docs/superpowers/specs/2026-11-27-mobile-physical-count-design.md (6.5, 8)
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma.simple'
import { StockTransactionType, updateStock } from '@/lib/stockOperations'

export type ReviewItem = {
  productId: number
  variationId: number
  productName: string
  variationName: string
  sku: string
  lineCount: number
  counted: number
  systemAtCount: number
  difference: number
  unitCost: number
  value: number
  movedAfterCount: boolean
  /** Later count (another day, same branch) that also counted this item: that newer count is used instead. */
  replacedBy: number | null
  /** posted = adjustment made, matched = difference 0, skipped = left out at approval, pending = not approved yet,
   *  replaced = counted again in a later count, so this older count never changes stock */
  result: 'pending' | 'posted' | 'matched' | 'skipped' | 'replaced'
}

/** Single products use a placeholder variation name; show nothing instead (same rule as the Excel export). */
export const cleanVariation = (name: string) => (name === 'DUMMY' || name === 'Default' ? '' : name)

type ItemRow = {
  product_id: number
  variation_id: number
  product_name: string
  variation_name: string
  sku: string
  line_count: number
  counted: Prisma.Decimal
  system_at_count: Prisma.Decimal
  unit_cost: Prisma.Decimal
  moved_after: boolean
  last_at: Date
}

/**
 * One row per counted item: total = sum of lines; system = snapshot of the item's
 * LATEST line (by counted time); moved_after = any stock movement after that time.
 */
async function loadItems(sessionId: number, locationId: number): Promise<ItemRow[]> {
  return prisma.$queryRaw<ItemRow[]>`
    WITH agg AS (
      SELECT cl.product_id, cl.product_variation_id AS variation_id,
             COUNT(*)::int AS line_count,
             SUM(cl.qty) AS counted,
             MAX(cl.counted_at) AS last_at,
             (ARRAY_AGG(cl.system_qty_at_count ORDER BY cl.counted_at DESC, cl.created_at DESC))[1] AS system_at_count
      FROM count_lines cl
      WHERE cl.session_id = ${sessionId} AND cl.deleted_at IS NULL
      GROUP BY cl.product_id, cl.product_variation_id
    )
    SELECT agg.product_id, agg.variation_id, p.name AS product_name, pv.name AS variation_name,
           COALESCE(NULLIF(pv.sku, ''), p.sku) AS sku, agg.line_count, agg.counted, agg.system_at_count,
           pv.purchase_price AS unit_cost, agg.last_at,
           EXISTS (
             SELECT 1 FROM stock_transactions st
             WHERE st.product_variation_id = agg.variation_id AND st.location_id = ${locationId}
               AND st.created_at > agg.last_at
           ) AS moved_after
    FROM agg
    JOIN product_variations pv ON pv.id = agg.variation_id
    JOIN products p ON p.id = agg.product_id
    ORDER BY p.name, pv.name`
}

/**
 * THE NEWEST COUNT OF AN ITEM WINS (one count per day). For each item of this count, the first LATER
 * count at the same branch (not cancelled) that also counted it. Posting both would adjust the item twice.
 */
async function laterCounts(sessionId: number, businessId: number, locationId: number): Promise<Map<number, number>> {
  const rows = await prisma.$queryRaw<{ variation_id: number; later_id: number }[]>`
    SELECT cl.product_variation_id AS variation_id, MIN(s.id)::int AS later_id
    FROM count_lines cl
    JOIN count_sessions s ON s.id = cl.session_id
    WHERE s.business_id = ${businessId} AND s.location_id = ${locationId} AND s.id > ${sessionId}
      AND s.status <> 'cancelled' AND cl.deleted_at IS NULL
      AND cl.product_variation_id IN (SELECT product_variation_id FROM count_lines WHERE session_id = ${sessionId})
    GROUP BY cl.product_variation_id`
  return new Map(rows.map(r => [r.variation_id, r.later_id]))
}

export async function getSessionReview(sessionId: number, businessId: number) {
  const session = await prisma.countSession.findFirst({
    where: { id: sessionId, businessId },
    include: { counters: { orderBy: { joinedAt: 'asc' } } },
  })
  if (!session) return null

  const [rows, location, posted, unknownItems, edits, later] = await Promise.all([
    loadItems(sessionId, session.locationId),
    prisma.businessLocation.findUnique({ where: { id: session.locationId }, select: { name: true } }),
    prisma.inventoryCorrection.findMany({
      where: { countSessionId: sessionId },
      select: { productVariationId: true },
    }),
    prisma.countUnknownItem.findMany({ where: { sessionId, deletedAt: null }, orderBy: { countedAt: 'asc' } }),
    prisma.countLineEdit.findMany({
      where: { line: { sessionId } },
      include: { line: { select: { productVariationId: true, countedByName: true } } },
      orderBy: { editedAt: 'desc' },
    }),
    laterCounts(sessionId, businessId, session.locationId),
  ])
  const postedSet = new Set(posted.map(p => p.productVariationId))
  const approved = session.status === 'approved'

  const items: ReviewItem[] = rows.map(r => {
    const counted = Number(r.counted)
    const systemAtCount = Number(r.system_at_count)
    const difference = Number(new Prisma.Decimal(r.counted).minus(r.system_at_count))
    const unitCost = Number(r.unit_cost)
    return {
      productId: r.product_id,
      variationId: r.variation_id,
      productName: r.product_name,
      variationName: cleanVariation(r.variation_name),
      sku: r.sku,
      lineCount: r.line_count,
      counted,
      systemAtCount,
      difference,
      unitCost,
      value: difference * unitCost,
      movedAfterCount: !approved && r.moved_after,
      replacedBy: later.get(r.variation_id) ?? null,
      result: postedSet.has(r.variation_id)
        ? 'posted'
        : difference === 0
          ? 'matched'
          : later.has(r.variation_id)
            ? 'replaced'
            : approved
              ? 'skipped'
              : 'pending',
    }
  })

  // Not counted: items with stock at this branch that nobody scanned (information only).
  const countedIds = items.map(i => i.variationId)
  const notCountedRows = await prisma.variationLocationDetails.findMany({
    where: {
      locationId: session.locationId,
      qtyAvailable: { not: 0 },
      productVariationId: countedIds.length ? { notIn: countedIds } : undefined,
      productVariation: { deletedAt: null, businessId, product: { deletedAt: null } },
    },
    select: {
      qtyAvailable: true,
      productVariation: {
        select: { id: true, name: true, sku: true, purchasePrice: true, product: { select: { name: true, sku: true } } },
      },
    },
  })
  const notCounted = notCountedRows
    .map(n => ({
      variationId: n.productVariation.id,
      productName: n.productVariation.product.name,
      variationName: cleanVariation(n.productVariation.name),
      sku: n.productVariation.sku || n.productVariation.product.sku,
      systemQty: Number(n.qtyAvailable),
      value: Number(n.qtyAvailable) * Number(n.productVariation.purchasePrice),
    }))
    .sort((a, b) => a.productName.localeCompare(b.productName))

  const nameOf = new Map(items.map(i => [i.variationId, `${i.productName}${i.variationName ? ' - ' + i.variationName : ''}`]))

  return {
    session: {
      id: session.id,
      status: session.status,
      locationId: session.locationId,
      locationName: location?.name ?? '',
      startedByName: session.startedByName,
      startedAt: session.startedAt,
      submittedAt: session.submittedAt,
      /** Closed automatically at the end of its day (not submitted by a counter). */
      autoClosed: session.submittedAt !== null && session.submittedBy === null,
      approvedAt: session.approvedAt,
      approvedBy: session.approvedBy,
      sendBackNote: session.sendBackNote,
      counters: session.counters.map(c => ({ userId: c.userId, name: c.userName, done: c.doneAt !== null })),
    },
    items,
    notCounted,
    unknownItems: unknownItems.map(u => ({
      id: u.id,
      scannedCode: u.scannedCode,
      description: u.description,
      qty: Number(u.qty),
      countedByName: u.countedByName,
      countedAt: u.countedAt,
    })),
    edits: edits.map(e => ({
      id: e.id,
      productName: nameOf.get(e.line.productVariationId) ?? `Variation #${e.line.productVariationId}`,
      countedByName: e.line.countedByName,
      oldQty: Number(e.oldQty),
      newQty: e.newQty === null ? null : Number(e.newQty),
      editedByName: e.editedByName,
      editedAt: e.editedAt,
    })),
  }
}

/**
 * "Why" panel of one counted item: every line (deleted ones too, with their edits),
 * the stock movements at the branch since the item's first count, and the stock now.
 * Read-only. Caller checks the user's branch access with the returned locationId.
 */
export async function getCountItemDetail(sessionId: number, businessId: number, variationId: number) {
  const session = await prisma.countSession.findFirst({
    where: { id: sessionId, businessId },
    select: { id: true, locationId: true, status: true },
  })
  if (!session) return null

  const lines = await prisma.countLine.findMany({
    where: { sessionId, productVariationId: variationId },
    include: { edits: { orderBy: { editedAt: 'asc' } } },
    orderBy: [{ countedAt: 'asc' }, { createdAt: 'asc' }],
  })
  if (lines.length === 0) return null

  const firstAt = lines[0].countedAt
  const [movements, now, correction] = await Promise.all([
    prisma.stockTransaction.findMany({
      where: { productVariationId: variationId, locationId: session.locationId, createdAt: { gt: firstAt } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 200,
      select: {
        id: true, type: true, quantity: true, balanceQty: true, referenceType: true, referenceId: true, notes: true, createdAt: true,
        createdByUser: { select: { firstName: true, lastName: true, username: true } },
      },
    }),
    prisma.variationLocationDetails.findUnique({
      where: { productVariationId_locationId: { productVariationId: variationId, locationId: session.locationId } },
      select: { qtyAvailable: true },
    }),
    prisma.inventoryCorrection.findFirst({
      where: { countSessionId: sessionId, productVariationId: variationId },
      select: { difference: true, approvedAt: true },
    }),
  ])

  return {
    locationId: session.locationId,
    lines: lines.map(l => ({
      id: l.id,
      qty: Number(l.qty),
      spot: l.spot,
      countedByName: l.countedByName,
      countedAt: l.countedAt,
      systemQtyAtCount: Number(l.systemQtyAtCount),
      deleted: l.deletedAt !== null,
      edits: l.edits.map(e => ({
        oldQty: Number(e.oldQty),
        newQty: e.newQty === null ? null : Number(e.newQty),
        editedByName: e.editedByName,
        editedAt: e.editedAt,
      })),
    })),
    movements: movements.map(m => ({
      id: m.id,
      type: m.type,
      quantity: Number(m.quantity),
      balanceQty: Number(m.balanceQty),
      referenceType: m.referenceType,
      referenceId: m.referenceId,
      notes: m.notes,
      createdAt: m.createdAt,
      byName: [m.createdByUser.firstName, m.createdByUser.lastName].filter(Boolean).join(' ') || m.createdByUser.username,
    })),
    movementsCapped: movements.length === 200,
    systemNow: Number(now?.qtyAvailable ?? 0),
    posted: correction ? { difference: Number(correction.difference), approvedAt: correction.approvedAt } : null,
  }
}

/**
 * Posts the selected items of a submitted session.
 * - Claim: submitted|approving → approving (one approval run at a time in practice).
 * - Each item: its own transaction = InventoryCorrection (unique per session+item, so an
 *   item can NEVER be posted twice, even on retry/resume) + updateStock(difference).
 * - Difference = counted − system qty AT COUNT TIME, so sales after the count stay correct.
 * - All done → approved and the branch is free for a new count.
 */
export async function approveCountSession(params: {
  sessionId: number
  businessId: number
  approverId: number
  approverName: string
  variationIds: number[] | 'all'
}) {
  const { sessionId, businessId, approverId, approverName } = params
  const claim = await prisma.countSession.updateMany({
    where: { id: sessionId, businessId, status: { in: ['submitted', 'approving'] } },
    data: { status: 'approving' },
  })
  if (claim.count === 0) throw new Error('NOT_SUBMITTED')

  const session = await prisma.countSession.findUniqueOrThrow({ where: { id: sessionId } })
  const rows = await loadItems(sessionId, session.locationId)
  const later = await laterCounts(sessionId, businessId, session.locationId)
  const wanted = params.variationIds === 'all' ? null : new Set(params.variationIds)

  let posted = 0
  let unitsAdded = 0
  let unitsRemoved = 0
  let valueImpact = 0
  const failures: { variationId: number; productName: string; error: string }[] = []

  for (const r of rows) {
    const difference = new Prisma.Decimal(r.counted).minus(r.system_at_count)
    if (difference.isZero()) continue
    if (later.has(r.variation_id)) continue // counted again later: the newer count is used (never post twice)
    if (wanted && !wanted.has(r.variation_id)) continue
    const diff = Number(difference)

    try {
      await prisma.$transaction(
        async tx => {
          const correction = await tx.inventoryCorrection.create({
            data: {
              businessId,
              locationId: session.locationId,
              productId: r.product_id,
              productVariationId: r.variation_id,
              systemCount: r.system_at_count,
              physicalCount: r.counted,
              difference,
              reason: 'physical_count',
              remarks: `Mobile count session #${sessionId}`,
              countSessionId: sessionId,
              createdBy: session.startedBy,
              createdByName: session.startedByName,
              status: 'approved',
              approvedBy: approverId,
              approvedAt: new Date(),
            },
          })
          const stock = await updateStock({
            tx,
            businessId,
            productId: r.product_id,
            productVariationId: r.variation_id,
            locationId: session.locationId,
            quantity: diff,
            type: StockTransactionType.ADJUSTMENT,
            referenceType: 'inventory_correction',
            referenceId: correction.id,
            userId: approverId,
            userDisplayName: approverName,
            notes: `Physical count #${sessionId}: counted ${Number(r.counted)}, system at count ${Number(r.system_at_count)}`,
            allowNegative: true,
          })
          await tx.inventoryCorrection.update({
            where: { id: correction.id },
            data: { stockTransactionId: stock.transaction.id },
          })
        },
        { maxWait: 10000, timeout: 30000 }
      )
      posted++
      if (diff > 0) unitsAdded += diff
      else unitsRemoved += -diff
      valueImpact += diff * Number(r.unit_cost)
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue // already posted earlier
      console.error(`[COUNT APPROVE] session ${sessionId} variation ${r.variation_id}`, err)
      failures.push({ variationId: r.variation_id, productName: r.product_name, error: (err as Error).message })
    }
  }

  // Failures keep the session in "approving" so the approver can press Approve again (safe: no double posting).
  if (failures.length === 0) {
    await prisma.countSession.update({
      where: { id: sessionId },
      data: { status: 'approved', activeLocationId: null, approvedBy: approverId, approvedAt: new Date() },
    })
  }

  return { session, itemsCounted: rows.length, posted, unitsAdded, unitsRemoved, valueImpact, failures }
}

// ---------------------------------------------------------------------------
// Count Mismatch Report: system vs counted for every count in a date range.
// Same totals as the review/approval (sum of lines vs system qty at count time).
// ---------------------------------------------------------------------------

export type MismatchRow = {
  key: string
  sessionId: number
  status: string
  /** for the item ledger link (Stock History V2) */
  locationId: number
  productId: number
  variationId: number
  locationName: string
  productName: string
  variationName: string
  sku: string
  countedAt: Date
  systemAtCount: number
  counted: number
  difference: number
  unitCost: number
  value: number
  /** of the count session (for the Viber summary) */
  startedAt: Date
  submittedAt: Date | null
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Checks the report filter. Dates are Philippine calendar days (YYYY-MM-DD). */
export function parseMismatchFilter(
  q: { from?: string | null; to?: string | null; locationId?: string | number | null },
  locationIds: number[] | null
): { error: string } | { from: Date; to: Date; locationId: number | null } {
  const fromDay = String(q.from ?? '')
  const toDay = String(q.to ?? '')
  if (!DAY.test(fromDay) || !DAY.test(toDay)) return { error: 'Choose a valid From and To date.' }
  const from = new Date(`${fromDay}T00:00:00.000+08:00`)
  const to = new Date(`${toDay}T23:59:59.999+08:00`)
  if (isNaN(from.getTime()) || isNaN(to.getTime()) || from > to) return { error: 'From date must be on or before To date.' }
  const locationId = q.locationId ? Number(q.locationId) : null
  if (locationId !== null && (!Number.isInteger(locationId) || (locationIds !== null && !locationIds.includes(locationId)))) {
    return { error: 'You do not have access to that branch.' }
  }
  return { from, to, locationId }
}

/** Every counted item of the counts (any status) with lines counted in the range. */
export async function getMismatchReport(p: {
  businessId: number
  locationIds: number[] | null
  locationId: number | null
  from: Date
  to: Date
}): Promise<MismatchRow[]> {
  const sessions = await prisma.countSession.findMany({
    where: {
      businessId: p.businessId,
      ...(p.locationId !== null
        ? { locationId: p.locationId }
        : p.locationIds !== null
          ? { locationId: { in: p.locationIds } }
          : {}),
      lines: { some: { deletedAt: null, countedAt: { gte: p.from, lte: p.to } } },
    },
    select: { id: true, status: true, locationId: true, startedAt: true, submittedAt: true },
    orderBy: { id: 'asc' },
    take: 300,
  })
  const locations = await prisma.businessLocation.findMany({
    where: { id: { in: [...new Set(sessions.map(s => s.locationId))] } },
    select: { id: true, name: true },
  })
  const locName = new Map(locations.map(l => [l.id, l.name]))

  const rows: MismatchRow[] = []
  for (const s of sessions) {
    // One session at a time keeps the database connection pool free for the POS.
    for (const r of await loadItems(s.id, s.locationId)) {
      const difference = Number(new Prisma.Decimal(r.counted).minus(r.system_at_count))
      const unitCost = Number(r.unit_cost)
      rows.push({
        key: `${s.id}-${r.variation_id}`,
        sessionId: s.id,
        status: s.status,
        locationId: s.locationId,
        productId: r.product_id,
        variationId: r.variation_id,
        locationName: locName.get(s.locationId) ?? '',
        productName: r.product_name,
        variationName: cleanVariation(r.variation_name),
        sku: r.sku,
        countedAt: r.last_at,
        systemAtCount: Number(r.system_at_count),
        counted: Number(r.counted),
        difference,
        unitCost,
        value: difference * unitCost,
        startedAt: s.startedAt,
        submittedAt: s.submittedAt,
      })
    }
  }
  return rows
}
