import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma.simple'
import { cleanVariation } from '@/lib/countSessionReview'

/**
 * Count History: every time an item's quantity was checked or set, from 3 places.
 *  - Mobile count: one row per item per count session (sum of lines vs system qty at count time).
 *  - Excel upload (Admin Physical Inventory): changed items = their InventoryCorrection;
 *    matched items = the upload's audit log (metadata.counted; older uploads only list product IDs,
 *    so their qty is the item's stock-history balance at upload time).
 *  - Manual correction: InventoryCorrection not from a count session.
 * duringCount = the count session that was IN PROGRESS at that branch when a correction was made or
 * approved (the system qty was changed under the counters: a red flag).
 */
export type CountHistoryRow = {
  key: string
  source: 'Mobile count' | 'Excel upload' | 'Manual correction'
  sessionId: number | null
  at: Date
  locationId: number
  locationName: string
  productId: number
  variationId: number
  productName: string
  variationName: string
  sku: string
  systemQty: number
  countedQty: number
  difference: number
  status: string
  doneBy: string
  approvedBy: string | null
  reason: string | null
  remarks: string | null
  fileName: string | null
  duringCount: number | null
}

type Raw = Omit<CountHistoryRow, 'key' | 'systemQty' | 'countedQty' | 'difference' | 'source'> & {
  source: CountHistoryRow['source']
  systemQty: Prisma.Decimal
  countedQty: Prisma.Decimal
}

const MAX_ROWS = 10000

export async function getCountHistory(p: {
  businessId: number
  locationIds: number[] | null
  locationId: number | null
  from: Date
  to: Date
  item: string
}): Promise<{ rows: CountHistoryRow[]; truncated: boolean }> {
  const b = p.businessId
  const branch =
    p.locationId !== null
      ? Prisma.sql`AND h.location_id = ${p.locationId}`
      : p.locationIds !== null
        ? p.locationIds.length
          ? Prisma.sql`AND h.location_id IN (${Prisma.join(p.locationIds)})`
          : Prisma.sql`AND FALSE`
        : Prisma.empty
  const like = `%${p.item.trim()}%`
  const item = p.item.trim()
    ? Prisma.sql`AND (p.name ILIKE ${like} OR pv.name ILIKE ${like} OR COALESCE(NULLIF(pv.sku, ''), p.sku) ILIKE ${like})`
    : Prisma.empty

  const raw = await prisma.$queryRaw<Raw[]>`
    WITH h AS (
      SELECT 'Mobile count' AS source, cs.id AS session_id, cs.location_id, a.product_id, a.variation_id, a.at,
             a.system_qty, a.counted_qty, cs.status, a.counted_by AS done_by, NULL::text AS approved_by,
             NULL::text AS reason, NULL::text AS remarks, NULL::text AS file_name, NULL::int AS during_count
      FROM (
        SELECT session_id, product_id, product_variation_id AS variation_id, SUM(qty) AS counted_qty, MAX(counted_at) AS at,
               (ARRAY_AGG(system_qty_at_count ORDER BY counted_at DESC, created_at DESC))[1] AS system_qty,
               STRING_AGG(DISTINCT counted_by_name, ', ') AS counted_by
        FROM count_lines
        WHERE deleted_at IS NULL AND session_id IN (SELECT id FROM count_sessions WHERE business_id = ${b})
        GROUP BY 1, 2, 3
      ) a
      JOIN count_sessions cs ON cs.id = a.session_id

      UNION ALL
      SELECT CASE WHEN ic.reason = 'Admin Physical Inventory Upload' THEN 'Excel upload' ELSE 'Manual correction' END,
             NULL, ic.location_id, ic.product_id, ic.product_variation_id, ic.created_at,
             ic.system_count, ic.physical_count, ic.status, ic.created_by_name, ap.username,
             ic.reason, ic.remarks, NULL,
             (SELECT MIN(cs.id) FROM count_sessions cs
              WHERE cs.business_id = ic.business_id AND cs.location_id = ic.location_id
                AND (ic.created_at BETWEEN cs.started_at AND COALESCE(cs.submitted_at, NOW())
                  OR ic.approved_at BETWEEN cs.started_at AND COALESCE(cs.submitted_at, NOW())))
      FROM inventory_corrections ic
      LEFT JOIN users ap ON ap.id = ic.approved_by
      WHERE ic.business_id = ${b} AND ic.deleted_at IS NULL AND ic.count_session_id IS NULL

      UNION ALL
      SELECT 'Excel upload', NULL, (e->>0)::int, (e->>1)::int, (e->>2)::int, al.created_at,
             (e->>3)::numeric, (e->>3)::numeric, 'matched', al.username, NULL, NULL, NULL, al.metadata->>'fileName', NULL
      FROM audit_logs al
      CROSS JOIN LATERAL jsonb_array_elements(al.metadata->'counted') e
      WHERE al.business_id = ${b} AND al.action = 'admin_physical_inventory_upload' AND al.metadata ? 'counted'

      UNION ALL
      SELECT 'Excel upload', NULL, l.id, ids.pid,
             COALESCE(ph.product_variation_id, (SELECT MIN(id) FROM product_variations WHERE product_id = ids.pid)),
             al.created_at, COALESCE(ph.balance_quantity, 0), COALESCE(ph.balance_quantity, 0), 'matched', al.username,
             NULL, NULL, NULL, al.metadata->>'fileName', NULL
      FROM audit_logs al
      JOIN business_locations l
        ON l.business_id = al.business_id AND LOWER(TRIM(l.name)) = LOWER(TRIM(al.metadata->'locationsAffected'->>0))
      CROSS JOIN LATERAL (SELECT DISTINCT x::int AS pid FROM jsonb_array_elements_text(al.entity_ids::jsonb) x) ids
      LEFT JOIN LATERAL (
        SELECT product_variation_id, balance_quantity FROM product_history
        WHERE product_id = ids.pid AND location_id = l.id AND created_at <= al.created_at
        ORDER BY created_at DESC, id DESC LIMIT 1
      ) ph ON TRUE
      WHERE al.business_id = ${b} AND al.action = 'admin_physical_inventory_upload' AND NOT (al.metadata ? 'counted')
        AND al.created_at BETWEEN ${p.from} AND ${p.to}
        AND jsonb_array_length(al.metadata->'locationsAffected') = 1
        AND NOT EXISTS (
          SELECT 1 FROM inventory_corrections c
          WHERE c.business_id = al.business_id AND c.location_id = l.id AND c.product_id = ids.pid
            AND c.reason = 'Admin Physical Inventory Upload'
            AND c.remarks LIKE 'Admin upload from ' || (al.metadata->>'fileName') || ' - Row%'
        )
    )
    SELECT h.source, h.session_id AS "sessionId", h.at, h.location_id AS "locationId", loc.name AS "locationName",
           h.product_id AS "productId", h.variation_id AS "variationId", p.name AS "productName",
           pv.name AS "variationName", COALESCE(NULLIF(pv.sku, ''), p.sku, '') AS sku,
           h.system_qty AS "systemQty", h.counted_qty AS "countedQty", h.status, COALESCE(h.done_by, '') AS "doneBy",
           h.approved_by AS "approvedBy", h.reason, h.remarks, h.file_name AS "fileName", h.during_count AS "duringCount"
    FROM h
    JOIN products p ON p.id = h.product_id
    JOIN product_variations pv ON pv.id = h.variation_id
    JOIN business_locations loc ON loc.id = h.location_id
    WHERE h.at BETWEEN ${p.from} AND ${p.to} ${branch} ${item}
    ORDER BY h.at DESC
    LIMIT ${MAX_ROWS + 1}`

  const rows = raw.slice(0, MAX_ROWS).map((r, i) => {
    const systemQty = Number(r.systemQty)
    const countedQty = Number(r.countedQty)
    return {
      ...r,
      key: `${i}`,
      variationName: cleanVariation(r.variationName),
      systemQty,
      countedQty,
      difference: countedQty - systemQty,
    }
  })
  return { rows, truncated: raw.length > MAX_ROWS }
}
