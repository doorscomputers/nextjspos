'use client'

import { useEffect, useState } from 'react'
import { ArrowTopRightOnSquareIcon, ExclamationTriangleIcon, InformationCircleIcon } from '@heroicons/react/24/outline'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { phDay } from '@/lib/mobileCountRules'

export type WhyItem = {
  variationId: number
  productName: string
  variationName: string
  sku: string
  counted: number
  systemAtCount: number
  difference: number
  value: number
  replacedBy: number | null
  result: 'pending' | 'posted' | 'matched' | 'skipped' | 'replaced'
}

type Detail = {
  lines: {
    id: string
    qty: number
    spot: string | null
    countedByName: string
    countedAt: string
    systemQtyAtCount: number
    deleted: boolean
    edits: { oldQty: number; newQty: number | null; editedByName: string; editedAt: string }[]
  }[]
  movements: {
    id: number
    type: string
    quantity: number
    balanceQty: number
    referenceType: string | null
    referenceId: number | null
    notes: string | null
    createdAt: string
    byName: string
  }[]
  movementsCapped: boolean
  systemNow: number
  posted: { difference: number; approvedAt: string | null } | null
}

const qty = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 4 })
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${qty(Math.abs(n))}`
const peso = (n: number) =>
  `${n < 0 ? '−' : ''}₱${Math.abs(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const when = (s: string) => new Date(s).toLocaleString()
const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00+08:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

const TYPE_LABEL: Record<string, string> = {
  sale: 'Sold',
  purchase: 'Received (purchase)',
  transfer_in: 'Transfer in',
  transfer_out: 'Transfer out',
  adjustment: 'Adjustment',
  opening_stock: 'Opening stock',
  sale_return: 'Customer return',
  customer_return: 'Customer return',
  supplier_return: 'Returned to supplier',
}
const typeLabel = (t: string) => TYPE_LABEL[t] ?? t.replace(/_/g, ' ')

const th = 'px-2 py-1.5 text-left font-semibold text-gray-700 dark:text-gray-300 whitespace-nowrap'
const td = 'px-2 py-1.5 text-gray-900 dark:text-gray-100 whitespace-nowrap'

/** Explains one counted item in plain words: how the total was made, why it differs, and what "moved" means. */
export function CountItemWhyDialog({ sessionId, item, ledgerHref, onClose }: {
  sessionId: string
  item: WhyItem | null
  /** Stock History V2 of this item at this branch */
  ledgerHref?: string
  onClose: () => void
}) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!item) return
    let live = true
    setDetail(null)
    setError('')
    fetch(`/api/count-sessions/${sessionId}/items/${item.variationId}`)
      .then(async r => {
        const j = await r.json()
        if (!r.ok) throw new Error(j.error || 'Failed to load')
        if (live) setDetail(j)
      })
      .catch(e => live && setError((e as Error).message))
    return () => {
      live = false
    }
  }, [sessionId, item])

  const active = detail?.lines.filter(l => !l.deleted) ?? []
  const lastAt = active.length ? active[active.length - 1].countedAt : null
  const days = [...new Set(active.map(l => phDay(new Date(l.countedAt))))]
  const after = detail && lastAt ? detail.movements.filter(m => new Date(m.createdAt) > new Date(lastAt)) : []
  const during = detail && lastAt ? detail.movements.filter(m => new Date(m.createdAt) <= new Date(lastAt)) : []
  const movedNet = after.reduce((a, m) => a + m.quantity, 0)
  // Active lines whose qty was changed after a movement started (snapshot stays at the first count time).
  const editedAfterMove = (detail ? active : []).flatMap(l => {
    const changes = l.edits.filter(e => e.newQty !== null)
    const last = changes[changes.length - 1]
    if (!last) return []
    // Since the fix, an edit re-takes the system qty (countedAt = edit time); only older edits keep the first snapshot.
    if (new Date(last.editedAt).getTime() - new Date(l.countedAt).getTime() < 60_000) return []
    const moves = detail!.movements.filter(m => new Date(m.createdAt) > new Date(l.countedAt))
    if (moves.length === 0) return []
    return [{
      id: l.id,
      first: l.edits[0].oldQty,
      qty: l.qty,
      system: l.systemQtyAtCount,
      countedAt: l.countedAt,
      editedAt: last.editedAt,
      moved: moves.reduce((a, m) => a + m.quantity, 0),
    }]
  })
  const name = item ? (item.variationName ? `${item.productName} - ${item.variationName}` : item.productName) : ''
  const d = item?.difference ?? 0

  return (
    <Dialog open={!!item} onOpenChange={o => !o && onClose()}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="pr-6">{name}</DialogTitle>
          <DialogDescription>SKU {item?.sku || '—'} · Why this item shows these numbers</DialogDescription>
        </DialogHeader>

        {item && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { label: 'System at count', value: qty(item.systemAtCount), tone: 'text-gray-900 dark:text-gray-100' },
              { label: 'Counted', value: qty(item.counted), tone: 'text-gray-900 dark:text-gray-100' },
              { label: 'Difference', value: signed(d), tone: d > 0 ? 'text-green-700 dark:text-green-400' : d < 0 ? 'text-red-700 dark:text-red-400' : 'text-gray-700 dark:text-gray-300' },
              { label: 'Value (at cost)', value: peso(item.value), tone: item.value < 0 ? 'text-red-700 dark:text-red-400' : item.value > 0 ? 'text-green-700 dark:text-green-400' : 'text-gray-700 dark:text-gray-300' },
            ].map(c => (
              <div key={c.label} className="rounded-lg border border-gray-200 bg-gray-50 p-2 dark:border-gray-700 dark:bg-gray-900">
                <div className="text-xs uppercase tracking-wide text-gray-600 dark:text-gray-400">{c.label}</div>
                <div className={`text-lg font-bold ${c.tone}`}>{c.value}</div>
              </div>
            ))}
          </div>
        )}

        {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        {!detail && !error && <p className="text-sm text-gray-600 dark:text-gray-400">Loading…</p>}

        {item && detail && (
          <>
            {/* In plain words */}
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-100 space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold">
                <InformationCircleIcon className="h-5 w-5" /> In plain words
              </div>
              <p>
                When it was counted{lastAt ? ` (${when(lastAt)})` : ''}, the system said there should be <strong>{qty(item.systemAtCount)}</strong>.
                {active.some(l => l.edits.length > 0) && ' A changed count is compared with the system number at the time it was changed.'}
              </p>
              <p>
                The counters found <strong>{qty(item.counted)}</strong>
                {active.length > 1 ? (
                  <> — {active.length} counts added together: {active.map(l => qty(l.qty)).join(' + ')} = {qty(item.counted)}.</>
                ) : (
                  '.'
                )}
              </p>
              <p>
                {d === 0 ? (
                  <>The count <strong>matches</strong> the system. Nothing will change.</>
                ) : (
                  <>
                    So the stock is <strong>{d < 0 ? `short by ${qty(-d)}` : `over by ${qty(d)}`}</strong>.{' '}
                    {item.result === 'replaced'
                      ? <>But this item was <strong>counted again in count #{item.replacedBy}</strong> (a later day). The newer count is used, so this one will <strong>not</strong> change stock.</>
                      : item.result === 'posted'
                      ? <>This was approved: the stock was adjusted by <strong>{signed(d)}</strong> ({peso(item.value)}).</>
                      : item.result === 'skipped'
                        ? <>This was <strong>skipped</strong> at approval: stock was not changed.</>
                        : <>If approved, the stock will be adjusted by <strong>{signed(d)}</strong> ({peso(item.value)}).</>}
                  </>
                )}
              </p>
            </div>

            {/* Counted on different days */}
            {days.length > 1 && (
              <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100">
                <div className="flex items-center gap-1.5 font-semibold">
                  <ExclamationTriangleIcon className="h-5 w-5" /> Counted on {days.length} different days ({days.map(dayLabel).join(', ')})
                </div>
                <p className="mt-1">
                  These counts were <strong>added together</strong>. That is right only if they are different units (e.g. shelf + stockroom).
                  If a later day was a <strong>recount of the same units</strong>, the total is too high: send the count back and ask the branch.
                </p>
              </div>
            )}

            {/* Edited later while stock moved: the snapshot is still the first count time */}
            {editedAfterMove.length > 0 && (
              <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100">
                <div className="flex items-center gap-1.5 font-semibold">
                  <ExclamationTriangleIcon className="h-5 w-5" /> Count was changed later, and stock moved in between — check before approving
                </div>
                {editedAfterMove.map(x => (
                  <p key={x.id} className="mt-1">
                    First counted <strong>{qty(x.first)}</strong> at {when(x.countedAt)} (system then {qty(x.system)}), changed to{' '}
                    <strong>{qty(x.qty)}</strong> at {when(x.editedAt)}. Stock moved after the first count by <strong>{signed(x.moved)}</strong>.
                  </p>
                ))}
                <p className="mt-1">
                  &quot;System at count&quot; is still the number from the <strong>first</strong> count time. If the counter changed the
                  number <strong>because</strong> of that sale/transfer, the movement is counted twice and this difference is wrong:
                  untick this item (or send back).
                </p>
              </div>
            )}

            {/* Moved after count */}
            {after.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100">
                <div className="flex items-center gap-1.5 font-semibold">
                  <ExclamationTriangleIcon className="h-5 w-5" /> Why &quot;moved&quot;: stock changed {after.length} time(s) after the count
                </div>
                <p className="mt-1">
                  After it was counted, the stock changed by <strong>{signed(movedNet)}</strong> (see the yellow rows below: sales,
                  transfers, receipts). This is normal and does <strong>not</strong> make the count wrong — the difference above uses the
                  number <strong>at count time</strong>. Stock now is <strong>{qty(detail.systemNow)}</strong>
                  {item.result === 'pending' && d !== 0 && <>; after approval it becomes <strong>{qty(detail.systemNow + d)}</strong></>}.
                </p>
                <p className="mt-1">Check it only if a movement happened while the item was being counted (it may have been counted before or after leaving the shelf).</p>
              </div>
            )}
            {during.length > 0 && active.length > 1 && (
              <p className="text-sm text-amber-800 dark:text-amber-300">
                Note: stock also changed {during.length} time(s) between the first and the last count of this item.
              </p>
            )}

            {/* Lines */}
            <div>
              <h3 className="mb-1 text-sm font-semibold text-gray-900 dark:text-gray-100">Count lines ({detail.lines.length})</h3>
              <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-100 dark:bg-gray-800">
                    <tr>
                      <th className={th}>When</th><th className={th}>Counted by</th><th className={th}>Spot</th>
                      <th className={`${th} text-right`}>Qty</th><th className={`${th} text-right`}>System then</th><th className={th}>Changes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.lines.map(l => (
                      <tr key={l.id} className={`border-t border-gray-200 dark:border-gray-700 ${l.deleted ? 'opacity-60 line-through' : ''}`}>
                        <td className={td}>{when(l.countedAt)}</td>
                        <td className={td}>{l.countedByName}</td>
                        <td className={td}>{l.spot || '—'}</td>
                        <td className={`${td} text-right font-semibold`}>{qty(l.qty)}</td>
                        <td className={`${td} text-right`}>{qty(l.systemQtyAtCount)}</td>
                        <td className={`${td} whitespace-normal text-xs`}>
                          {l.deleted && <span className="mr-1 font-semibold text-red-700 dark:text-red-400 no-underline">Deleted (not added)</span>}
                          {l.edits.map((e, i) => (
                            <div key={i}>
                              {e.newQty === null ? `deleted ${qty(e.oldQty)}` : `${qty(e.oldQty)} → ${qty(e.newQty)}`} by {e.editedByName}, {when(e.editedAt)}
                            </div>
                          ))}
                          {!l.deleted && l.edits.length === 0 && '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Movements */}
            <div>
              <h3 className="mb-1 text-sm font-semibold text-gray-900 dark:text-gray-100">
                Stock movements at this branch since the first count ({detail.movements.length}{detail.movementsCapped ? '+, first 200 shown' : ''})
              </h3>
              {detail.movements.length === 0 ? (
                <p className="text-sm text-gray-600 dark:text-gray-400">No movement since the count. The system number has not changed.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
                  <table className="min-w-full text-sm">
                    <thead className="bg-gray-100 dark:bg-gray-800">
                      <tr>
                        <th className={th}>When</th><th className={th}>What</th><th className={`${th} text-right`}>Qty</th>
                        <th className={`${th} text-right`}>Stock after</th><th className={th}>Reference</th><th className={th}>By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.movements.map(m => {
                        const isAfter = lastAt !== null && new Date(m.createdAt) > new Date(lastAt)
                        return (
                          <tr key={m.id} className={`border-t border-gray-200 dark:border-gray-700 ${isAfter ? 'bg-amber-50 dark:bg-amber-950/40' : ''}`}>
                            <td className={td}>{when(m.createdAt)}</td>
                            <td className={td}>
                              {typeLabel(m.type)}
                              <span className="ml-1 text-xs text-gray-600 dark:text-gray-400">{isAfter ? '(after count)' : '(during count)'}</span>
                            </td>
                            <td className={`${td} text-right font-semibold ${m.quantity < 0 ? 'text-red-700 dark:text-red-400' : 'text-green-700 dark:text-green-400'}`}>
                              {signed(m.quantity)}
                            </td>
                            <td className={`${td} text-right`}>{qty(m.balanceQty)}</td>
                            <td className={`${td} whitespace-normal text-xs`}>
                              {m.referenceType ? `${m.referenceType.replace(/_/g, ' ')} #${m.referenceId ?? ''}` : '—'}
                              {m.notes ? <div className="text-gray-600 dark:text-gray-400">{m.notes}</div> : null}
                            </td>
                            <td className={td}>{m.byName}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        <DialogFooter className="gap-2">
          {ledgerHref && (
            <Button asChild variant="outline" className="gap-2 hover:border-blue-500 hover:text-blue-700 dark:hover:text-blue-400">
              <a href={ledgerHref} target="_blank" rel="noopener noreferrer">
                <ArrowTopRightOnSquareIcon className="h-4 w-4" /> Open item stock history
              </a>
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>Close (Esc)</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
