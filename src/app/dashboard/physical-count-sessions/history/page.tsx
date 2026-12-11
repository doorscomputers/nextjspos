'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeftIcon, ClockIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { usePermissions } from '@/hooks/usePermissions'
import { PERMISSIONS } from '@/lib/rbac'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CountGrid } from '@/components/physical-count/CountGrid'
import { phDay } from '@/lib/mobileCountRules'

type Row = {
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
  item: string
  flag: string
}

const todayPH = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const yearAgoPH = () => phDay(new Date(Date.now() - 365 * 86400000))
const qty = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 4 })

const TABS = [
  { key: 'all', label: 'All records' },
  { key: 'flags', label: 'Red flags — changed during a count' },
] as const

const SOURCE_STYLE: Record<Row['source'], string> = {
  'Mobile count': 'bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950 dark:text-teal-300 dark:border-teal-700',
  'Excel upload': 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950 dark:text-blue-300 dark:border-blue-700',
  'Manual correction': 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-700',
}

export default function CountHistoryPage() {
  const router = useRouter()
  const { can } = usePermissions()
  const allowed = can(PERMISSIONS.PHYSICAL_COUNT_VIEW) || can(PERMISSIONS.INVENTORY_CORRECTION_APPROVE)

  const [item, setItem] = useState('')
  const [locationId, setLocationId] = useState('')
  const [from, setFrom] = useState(yearAgoPH)
  const [to, setTo] = useState(todayPH)
  const [locations, setLocations] = useState<{ id: number; name: string }[]>([])
  const [rows, setRows] = useState<Row[]>([])
  const [truncated, setTruncated] = useState(false)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('all')
  const itemRef = useRef<HTMLInputElement | null>(null)
  const fields = useRef<(HTMLInputElement | HTMLSelectElement | null)[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      // Read the box itself, so typing does not reload on every key (search runs on Enter / Search).
      const it = (itemRef.current?.value ?? '').trim()
      const q = new URLSearchParams({ from, to, ...(locationId ? { locationId } : {}), ...(it ? { item: it } : {}) })
      const res = await fetch(`/api/count-sessions/history?${q}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to load')
      setLocations(json.locations)
      setTruncated(json.truncated)
      setRows(
        json.rows.map((r: Row) => ({
          ...r,
          at: new Date(r.at),
          item: r.productName + (r.variationName ? ` - ${r.variationName}` : ''),
          flag: r.duringCount ? `Changed during count #${r.duringCount}` : '',
        }))
      )
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [from, to, locationId])

  useEffect(() => {
    if (!allowed) {
      router.push('/dashboard')
      return
    }
    load()
  }, [allowed, load, router])

  useEffect(() => itemRef.current?.focus(), [])

  // Ctrl+Enter = search (from anywhere on this page).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault()
        load()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [load])

  /** Up/Down move between the filter boxes; Enter in the item box searches, elsewhere moves on. */
  const fieldKeys = (i: number) => (e: React.KeyboardEvent) => {
    if (e.ctrlKey) return
    const go = (j: number) => fields.current[j]?.focus()
    if (e.key === 'ArrowDown' && e.currentTarget.tagName !== 'SELECT') { e.preventDefault(); go(i + 1) }
    else if (e.key === 'ArrowUp' && e.currentTarget.tagName !== 'SELECT') { e.preventDefault(); go(i - 1) }
    else if (e.key === 'Enter') {
      e.preventDefault()
      if (i === 0) load()
      else go(i + 1)
    }
  }

  const flags = useMemo(() => rows.filter(r => r.duringCount), [rows])
  const lastCount = useMemo(() => rows.find(r => r.source !== 'Manual correction'), [rows])
  const corrections = useMemo(() => rows.filter(r => r.source === 'Manual correction'), [rows])

  const branchLabel = locationId ? (locations.find(l => String(l.id) === locationId)?.name ?? '') : 'All branches'
  const period = from === to ? from : `${from} to ${to}`

  const columns = [
    { dataField: 'at', caption: 'Date / time', dataType: 'datetime' as const, format: 'MM/dd/yyyy hh:mm a', width: 160 },
    { dataField: 'locationName', caption: 'Branch' },
    {
      dataField: 'source',
      caption: 'Source',
      cellRender: ({ value }: { value: Row['source'] }) => (
        <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${SOURCE_STYLE[value]}`}>{value}</span>
      ),
    },
    {
      dataField: 'item',
      caption: 'Item',
      cellRender: ({ data: r }: { data: Row }) => (
        <a
          href={`/dashboard/reports/stock-history-v2?productId=${r.productId}&variationId=${r.variationId}&locationId=${r.locationId}&startDate=${phDay(new Date(r.at.getTime() - 30 * 86400000))}`}
          target="_blank"
          rel="noopener noreferrer"
          title="Open this item's stock history at this branch in a new tab"
          className="font-medium text-blue-700 hover:underline dark:text-blue-400"
        >
          {r.item}
        </a>
      ),
    },
    { dataField: 'sku', caption: 'SKU' },
    { dataField: 'systemQty', caption: 'System qty', dataType: 'number' as const, alignment: 'right' as const },
    { dataField: 'countedQty', caption: 'Counted / new qty', dataType: 'number' as const, alignment: 'right' as const },
    {
      dataField: 'difference',
      caption: 'Difference',
      dataType: 'number' as const,
      alignment: 'right' as const,
      cellRender: ({ value }: { value: number }) => (
        <span className={`font-bold ${value < 0 ? 'text-red-700 dark:text-red-400' : value > 0 ? 'text-green-700 dark:text-green-400' : 'text-gray-500'}`}>
          {value > 0 ? '+' : ''}
          {qty(value)}
        </span>
      ),
    },
    {
      dataField: 'flag',
      caption: 'Red flag',
      cellRender: ({ data: r }: { data: Row }) =>
        r.duringCount ? (
          <Link
            href={`/dashboard/physical-count-sessions/${r.duringCount}`}
            title="This correction was made or approved while this branch was being counted"
            className="inline-block rounded-full border border-red-400 bg-red-100 px-2 py-0.5 text-xs font-bold text-red-800 hover:underline dark:border-red-700 dark:bg-red-950 dark:text-red-300"
          >
            ⚠ During count #{r.duringCount}
          </Link>
        ) : null,
    },
    { dataField: 'doneBy', caption: 'Counted / made by' },
    { dataField: 'approvedBy', caption: 'Approved by' },
    { dataField: 'status', caption: 'Status' },
    { dataField: 'reason', caption: 'Reason' },
    { dataField: 'remarks', caption: 'Remarks' },
    {
      dataField: 'sessionId',
      caption: 'Count # / file',
      cellRender: ({ data: r }: { data: Row }) =>
        r.sessionId ? (
          <Link href={`/dashboard/physical-count-sessions/${r.sessionId}`} className="font-semibold text-blue-700 hover:underline dark:text-blue-400">
            #{r.sessionId}
          </Link>
        ) : (
          <span className="text-gray-700 dark:text-gray-300">{r.fileName ?? ''}</span>
        ),
      printValue: (r: Row) => (r.sessionId ? `#${r.sessionId}` : (r.fileName ?? '')),
    },
  ]

  const selectCls =
    'mt-1 h-9 w-full rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100'

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-6">
        <Link href="/dashboard/physical-count-sessions" className="mb-2 inline-flex items-center gap-1 text-sm text-blue-700 hover:underline dark:text-blue-400">
          <ArrowLeftIcon className="h-4 w-4" /> Physical Count Sessions
        </Link>
        <h1 className="text-2xl sm:text-3xl font-bold text-teal-900 dark:text-teal-200 flex items-center gap-3">
          <ClockIcon className="h-8 w-8 text-teal-600 dark:text-teal-400" />
          Count History
        </h1>
        <p className="text-gray-600 dark:text-gray-400 mt-2">
          Every time an item was counted or its quantity was set: mobile counts, Excel uploads (including items that matched) and manual corrections.
        </p>
      </div>

      {/* Filters */}
      <div className="mb-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="lg:col-span-2">
          <Label htmlFor="item">Item name or SKU</Label>
          <Input
            id="item"
            ref={el => { itemRef.current = el; fields.current[0] = el }}
            value={item}
            onChange={e => setItem(e.target.value)}
            onKeyDown={fieldKeys(0)}
            placeholder="e.g. FG1012 — blank = all items"
            className="mt-1"
          />
        </div>
        <div>
          <Label htmlFor="branch">Branch</Label>
          <select
            id="branch"
            ref={el => { fields.current[1] = el }}
            value={locationId}
            onChange={e => setLocationId(e.target.value)}
            onKeyDown={fieldKeys(1)}
            className={selectCls}
          >
            <option value="">All branches</option>
            {locations.map(l => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="from">Date — from</Label>
          <Input id="from" ref={el => { fields.current[2] = el }} type="date" value={from} max={to} onKeyDown={fieldKeys(2)} onChange={e => e.target.value && setFrom(e.target.value)} className="mt-1" />
        </div>
        <div>
          <Label htmlFor="to">Date — to</Label>
          <div className="mt-1 flex gap-2">
            <Input id="to" ref={el => { fields.current[3] = el }} type="date" value={to} min={from} onKeyDown={fieldKeys(3)} onChange={e => e.target.value && setTo(e.target.value)} />
            <Button variant="success" size="default" onClick={load} disabled={loading} className="gap-2 shrink-0">
              {loading ? <span className="animate-spin">⏳</span> : <MagnifyingGlassIcon className="h-4 w-4" />}
              Search
            </Button>
          </div>
        </div>
      </div>
      <p className="mb-5 text-xs text-gray-600 dark:text-gray-400">
        Keys: <kbd className="rounded border border-gray-300 bg-gray-100 px-1 dark:border-gray-600 dark:bg-gray-900">Enter</kbd> in the item box = search ·{' '}
        <kbd className="rounded border border-gray-300 bg-gray-100 px-1 dark:border-gray-600 dark:bg-gray-900">↑ ↓</kbd> = move between boxes ·{' '}
        <kbd className="rounded border border-gray-300 bg-gray-100 px-1 dark:border-gray-600 dark:bg-gray-900">Ctrl+Enter</kbd> = search from anywhere
      </p>

      {truncated && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
          Showing the newest 10,000 records only. Narrow the dates, branch or item to see everything.
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {[
          { label: 'Records', value: rows.length.toLocaleString(), tone: 'text-gray-900 dark:text-gray-100' },
          { label: 'Manual corrections', value: corrections.length.toLocaleString(), tone: 'text-amber-700 dark:text-amber-400' },
          { label: 'Red flags', value: flags.length.toLocaleString(), tone: flags.length ? 'text-red-700 dark:text-red-400' : 'text-green-700 dark:text-green-400' },
          {
            label: 'Last count shown',
            value: lastCount ? `${lastCount.at.toLocaleDateString('en-US', { timeZone: 'Asia/Manila' })} · ${lastCount.source}` : '—',
            tone: 'text-teal-800 dark:text-teal-300',
          },
        ].map(c => (
          <div key={c.label} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-gray-400">{c.label}</div>
            <div className={`mt-1 text-lg sm:text-xl font-bold ${c.tone}`}>{c.value}</div>
          </div>
        ))}
      </div>

      {/* Folder tabs */}
      <div className="flex flex-wrap gap-1 border-b-2 border-teal-700 dark:border-teal-500" role="tablist">
        {TABS.map(t => {
          const active = tab === t.key
          const n = t.key === 'flags' ? flags.length : rows.length
          return (
            <button
              key={t.key}
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.key)}
              className={
                'px-4 py-2 rounded-t-lg border border-b-0 text-sm font-medium transition-colors ' +
                (active
                  ? 'bg-teal-700 border-teal-700 text-white dark:bg-teal-600 dark:border-teal-600'
                  : 'bg-gray-100 border-gray-300 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700')
              }
            >
              {t.label} <span className="ml-1 opacity-90">({n})</span>
            </button>
          )
        })}
      </div>

      <CountGrid
        key={tab}
        title={`Count History - ${branchLabel} - ${period}${item.trim() ? ` - "${item.trim()}"` : ''}${tab === 'flags' ? ' (red flags)' : ''}`}
        fileName={`count_history_${from}_${to}`}
        data={tab === 'flags' ? flags : rows}
        keyExpr="key"
        loading={loading}
        emptyText={tab === 'flags' ? 'No corrections were made while a count was in progress. ✅' : 'No counts found for this filter.'}
        columns={columns}
        totals={[
          { column: 'at', summaryType: 'count', displayFormat: '{0} records' },
          { column: 'difference' },
        ]}
      />
    </div>
  )
}
