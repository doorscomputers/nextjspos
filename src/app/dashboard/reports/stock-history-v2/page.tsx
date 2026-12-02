'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { usePermissions } from '@/hooks/usePermissions'
import { PERMISSIONS, isSuperAdmin } from '@/lib/rbac'
import { BookOpen, RefreshCw, Search, Info, X } from 'lucide-react'
import { StockHistoryEntry } from '@/types/product'
import { generateStockHistoryNarrative } from '@/utils/stockHistoryNarrative'
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import DataGrid, {
  Column,
  ColumnChooser,
  ColumnChooserSearch,
  ColumnChooserSelection,
  Export,
  FilterRow,
  Pager,
  Paging,
  SearchPanel,
  Sorting,
  HeaderFilter,
  LoadPanel,
  Scrolling,
  Toolbar,
  Item,
} from 'devextreme-react/data-grid'
import { SelectBox } from 'devextreme-react/select-box'
import { Workbook } from 'exceljs'
import { saveAs } from 'file-saver'
import { exportDataGrid as exportToExcel } from 'devextreme/excel_exporter'
import { exportDataGrid as exportToPDF } from 'devextreme/pdf_exporter'
import { jsPDF } from 'jspdf'
import { useRouter, useSearchParams } from 'next/navigation'

interface Product {
  id: number
  name: string
  sku: string
  variations: ProductVariation[]
}

interface ProductVariation {
  id: number
  name: string
  sku: string
}

interface Location {
  id: number
  name: string
}

// Flattened product option for SelectBox
interface ProductOption {
  id: number
  productId: number
  variationId: number
  displayName: string
  sku: string
}

export default function StockHistoryV2Page() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { can, user } = usePermissions()
  const [locations, setLocations] = useState<Location[]>([])
  const [history, setHistory] = useState<StockHistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [loadingProductFromUrl, setLoadingProductFromUrl] = useState(false)
  const dataGridRef = useRef<DataGrid>(null)

  // Filters
  const [selectedProduct, setSelectedProduct] = useState<ProductOption | null>(null)
  const [selectedLocationId, setSelectedLocationId] = useState<number | null>(null)

  // Set default date range: first day of current month to today
  const getDefaultStartDate = () => {
    const now = new Date()
    const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
    return firstDayOfMonth.toISOString().split('T')[0]
  }

  const getDefaultEndDate = () => {
    const now = new Date()
    return now.toISOString().split('T')[0]
  }

  const [startDate, setStartDate] = useState(() => {
    // Optional ?startDate=YYYY-MM-DD (e.g. from a physical count) so older movements are included.
    const fromUrl = searchParams?.get('startDate')
    const date = fromUrl && /^\d{4}-\d{2}-\d{2}$/.test(fromUrl) ? fromUrl : getDefaultStartDate()
    console.log('📅 V2 Initializing Start Date:', date)
    return date
  })
  const [endDate, setEndDate] = useState(() => {
    const date = getDefaultEndDate()
    console.log('📅 V2 Initializing End Date:', date)
    return date
  })

  console.log('🔍 V2 Current State - Start Date:', startDate, 'End Date:', endDate)

  // Product autocomplete state
  const [searchTerm, setSearchTerm] = useState('')
  const [searchResults, setSearchResults] = useState<ProductOption[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const searchTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined)

  // Get location object from ID
  const selectedLocation = locations.find(l => l.id === selectedLocationId) || null

  // Debounced product search
  useEffect(() => {
    if (!searchTerm.trim()) {
      setSearchResults([])
      setShowDropdown(false)
      setSelectedIndex(0)
      return
    }

    // Clear previous timeout
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current)
    }

    // Debounce search by 300ms
    searchTimeoutRef.current = setTimeout(async () => {
      // Only search if 3+ characters
      if (searchTerm.trim().length < 3) {
        setSearchResults([])
        setShowDropdown(false)
        return
      }

      try {
        setSearchLoading(true)
        const response = await fetch(
          `/api/products/search-async?q=${encodeURIComponent(searchTerm.trim())}&limit=50`
        )

        if (response.ok) {
          const data = await response.json()
          setSearchResults(data.data || [])
          setSelectedIndex(0)
          setShowDropdown(true)
        } else {
          console.error('Failed to search products')
          setSearchResults([])
          setShowDropdown(false)
        }
      } catch (error) {
        console.error('Error searching products:', error)
        setSearchResults([])
        setShowDropdown(false)
      } finally {
        setSearchLoading(false)
      }
    }, 300)

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current)
      }
    }
  }, [searchTerm])

  // Scroll selected item into view
  const scrollToSelected = useCallback((index: number) => {
    setTimeout(() => {
      const selectedElement = dropdownRef.current?.querySelector(
        `[data-index="${index}"]`
      )
      if (selectedElement) {
        selectedElement.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        })
      }
    }, 0)
  }, [])

  // Handle keyboard navigation
  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown || searchResults.length === 0) {
      return
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setSelectedIndex((prev) => {
          const newIndex = (prev + 1) % searchResults.length
          scrollToSelected(newIndex)
          return newIndex
        })
        break

      case 'ArrowUp':
        e.preventDefault()
        setSelectedIndex((prev) => {
          const newIndex = (prev - 1 + searchResults.length) % searchResults.length
          scrollToSelected(newIndex)
          return newIndex
        })
        break

      case 'Enter':
        e.preventDefault()
        if (searchResults[selectedIndex]) {
          handleProductSelect(searchResults[selectedIndex])
        }
        break

      case 'Escape':
        e.preventDefault()
        setShowDropdown(false)
        setSearchTerm('')
        break
    }
  }, [showDropdown, searchResults, selectedIndex, scrollToSelected])

  // Handle product selection
  const handleProductSelect = useCallback((product: ProductOption) => {
    setSelectedProduct(product)
    setSearchTerm(product.displayName)
    setSearchResults([])
    setShowDropdown(false)
    setSelectedIndex(0)
  }, [])

  // Clear search
  const handleClearSearch = useCallback(() => {
    setSearchTerm('')
    setSelectedProduct(null)
    setSearchResults([])
    setShowDropdown(false)
    setSelectedIndex(0)
    searchInputRef.current?.focus()
  }, [])

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        searchInputRef.current &&
        !searchInputRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Initialize: Check permissions and load product from URL
  useEffect(() => {
    if (!can(PERMISSIONS.PRODUCT_VIEW)) {
      router.push('/dashboard')
      return
    }

    const init = async () => {
      console.log('🚀 Initializing Stock History V2 page...')

      setLoading(false) // Initial load complete

      // Check for productId in URL and auto-load
      const productIdParam = searchParams.get('productId')
      if (productIdParam) {
        const productId = parseInt(productIdParam)
        console.log('🔍 Found productId in URL:', productId)
        console.log('⏳ Auto-loading product...')

        // Inline the product loading logic to avoid dependency issues
        try {
          setLoadingProductFromUrl(true)

          const response = await fetch(`/api/products/search-async?productId=${productId}`)
          console.log('📡 API Response status:', response.status)

          if (response.ok) {
            const data = await response.json()
            console.log('📊 API Data:', data)
            const products = data.data || []

            if (products.length > 0) {
              // Optional ?variationId= picks the exact variation (else the first one, as before).
              const variationIdParam = Number(searchParams?.get('variationId'))
              const productOption = (products.find((p: ProductOption) => p.variationId === variationIdParam) ?? products[0]) as ProductOption
              console.log('✅ Product loaded:', productOption.displayName)

              setSelectedProduct(productOption)
              setSearchTerm(productOption.displayName)

              // Location will be auto-selected by fetchLocations when user data loads
              console.log('ℹ️ Product set, waiting for location to be auto-selected...')
            } else {
              console.error('❌ Product not found with ID:', productId)
            }
          } else {
            console.error('❌ API Error:', response.status, response.statusText)
          }
        } catch (error) {
          console.error('❌ Error loading product from URL:', error)
        } finally {
          setLoadingProductFromUrl(false)
        }
      } else {
        console.log('ℹ️ No productId in URL - manual search mode')
      }
    }

    init()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Load locations when user data becomes available
  useEffect(() => {
    if (user) {
      console.log('👤 User loaded, fetching locations...')
      fetchLocations()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  useEffect(() => {
    if (selectedProduct && selectedLocation) {
      fetchStockHistory()
    }
  }, [selectedProduct, selectedLocation, startDate, endDate])

  // Load product from URL parameter - OPTIMIZED for speed
  const loadProductFromUrl = useCallback(async (productId: number) => {
    try {
      console.log('📦 Starting product load for ID:', productId)
      setLoadingProductFromUrl(true)

      // FAST: Use search-async endpoint which is optimized and returns flattened data
      const response = await fetch(`/api/products/search-async?productId=${productId}`)

      console.log('📡 API Response status:', response.status)

      if (response.ok) {
        const data = await response.json()
        console.log('📊 API Data:', data)
        const products = data.data || []

        if (products.length > 0) {
          // The search-async endpoint returns ProductOption format directly
          const productOption = products[0] as ProductOption

          console.log('✅ Product loaded:', productOption.displayName)

          setSelectedProduct(productOption)
          setSearchTerm(productOption.displayName)

          // Location will be auto-selected by fetchLocations when user data loads
          console.log('ℹ️ Product set, waiting for location to be auto-selected...')
        } else {
          console.error('❌ Product not found with ID:', productId)
        }
      } else {
        console.error('❌ API Error:', response.status, response.statusText)
      }
    } catch (error) {
      console.error('❌ Error loading product from URL:', error)
    } finally {
      setLoadingProductFromUrl(false)
    }
  }, [user])

  const fetchLocations = async () => {
    try {
      console.log('📍 Fetching locations for Stock History V2...')

      // Fetch user's assigned locations and primary location ID
      const userLocationsResponse = await fetch('/api/user-locations')
      const userLocationsData = await userLocationsResponse.json()
      const primaryLocationId = userLocationsData.primaryLocationId

      console.log('👤 User primary location ID:', primaryLocationId)
      console.log('📋 User has access to all locations:', userLocationsData.hasAccessToAll)

      // Show ALL accessible locations in the dropdown
      if (userLocationsData.locations.length > 0) {
        console.log(`✅ Loading ${userLocationsData.locations.length} accessible location(s)`)
        setLocations(userLocationsData.locations)

        // Optional ?locationId= (e.g. the branch of a physical count), only if the user can access it.
        const urlLocationId = Number(searchParams?.get('locationId'))
        const urlLocation = urlLocationId ? userLocationsData.locations.find((loc: any) => loc.id === urlLocationId) : null
        if (urlLocation) {
          setSelectedLocationId(urlLocation.id)
        } else if (primaryLocationId) {
          const primaryLocation = userLocationsData.locations.find((loc: any) => loc.id === primaryLocationId)
          if (primaryLocation) {
            console.log('✅ Primary location selected by default:', primaryLocation.name)
            setSelectedLocationId(primaryLocation.id)
          } else {
            // Primary location not in accessible list, use first location
            console.log('📌 Using first accessible location as default:', userLocationsData.locations[0].name)
            setSelectedLocationId(userLocationsData.locations[0].id)
          }
        } else {
          // No primary location set, use first accessible location
          console.log('📌 No primary location, using first accessible location:', userLocationsData.locations[0].name)
          setSelectedLocationId(userLocationsData.locations[0].id)
        }
      } else {
        console.warn('⚠️ No assigned locations found for user')
        setLocations([])
      }

    } catch (error) {
      console.error('❌ Error fetching locations:', error)
      setLocations([])
    }
  }

  const fetchStockHistory = async () => {
    if (!selectedProduct || !selectedLocation) return

    setLoadingHistory(true)
    try {
      const queryParams = new URLSearchParams({
        variationId: selectedProduct.variationId.toString(),
        locationId: selectedLocation.id.toString()
      })

      if (startDate) queryParams.append('startDate', startDate)
      if (endDate) queryParams.append('endDate', endDate)

      const response = await fetch(
        `/api/products/${selectedProduct.productId}/stock-history?${queryParams.toString()}`
      )
      const data = await response.json()
      if (response.ok) {
        setHistory(data.history || [])
      }
    } catch (error) {
      console.error('Error fetching stock history:', error)
    } finally {
      setLoadingHistory(false)
    }
  }

  const handleRefresh = () => {
    fetchStockHistory()
  }

  const onExporting = (e: any) => {
    const workbook = new Workbook()
    const worksheet = workbook.addWorksheet('Stock History')

    exportToExcel({
      component: e.component,
      worksheet,
      autoFilterEnabled: true,
    }).then(() => {
      workbook.xlsx.writeBuffer().then((buffer) => {
        saveAs(
          new Blob([buffer], { type: 'application/octet-stream' }),
          `Stock_History_${selectedProduct?.displayName}_${selectedLocation?.name}_${new Date().toISOString()}.xlsx`
        )
      })
    })
    e.cancel = true
  }

  const onExportingToPDF = () => {
    const doc = new jsPDF('l', 'mm', 'a4')

    if (dataGridRef.current) {
      exportToPDF({
        jsPDFDocument: doc,
        component: dataGridRef.current.instance,
      }).then(() => {
        doc.save(`Stock_History_${selectedProduct?.displayName}_${selectedLocation?.name}_${new Date().toISOString()}.pdf`)
      })
    }
  }

  // Calculate summary metrics
  const summaryMetrics = {
    totalPurchase: history.filter(h => h.transactionType === 'purchase').reduce((sum, h) => sum + h.quantityAdded, 0),
    openingStock: history.filter(h => h.transactionType === 'opening_stock').reduce((sum, h) => sum + h.quantityAdded, 0),
    totalSellReturn: history.filter(h => h.transactionType === 'customer_return').reduce((sum, h) => sum + h.quantityAdded, 0),
    transfersIn: history.filter(h => h.transactionType === 'transfer_in').reduce((sum, h) => sum + h.quantityAdded, 0),
    totalSold: history.filter(h => h.transactionType === 'sale').reduce((sum, h) => sum + h.quantityRemoved, 0),
    totalAdjustment: history.filter(h => h.transactionType === 'adjustment').reduce((sum, h) => sum + h.quantityRemoved, 0),
    totalPurchaseReturn: history.filter(h => h.transactionType === 'purchase_return' || h.transactionType === 'supplier_return').reduce((sum, h) => sum + h.quantityRemoved, 0),
    transfersOut: history.filter(h => h.transactionType === 'transfer_out').reduce((sum, h) => sum + h.quantityRemoved, 0),
    currentStock: history.length > 0 ? history[0].runningBalance : 0
  }

  if (loading) {
    return (
      <div className="p-6">
        <div className="text-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 dark:border-blue-400 mx-auto"></div>
          <p className="mt-4 text-gray-600 dark:text-gray-300">Loading...</p>
        </div>
      </div>
    )
  }

  if (loadingProductFromUrl) {
    return (
      <div className="p-6">
        <div className="text-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 dark:border-blue-400 mx-auto"></div>
          <p className="mt-4 text-gray-600 dark:text-gray-300">Loading product details...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <div className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6 py-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Stock History Report V2</h1>
        <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">View detailed stock movements with DevExtreme components</p>
      </div>

      <div className="p-6">
        {/* Info Note */}
        <div className="mb-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-lg p-4">
          <div className="flex items-start gap-3">
            <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-blue-900 dark:text-blue-200">
              <p className="font-semibold mb-1">How Stock History is Calculated:</p>
              <p>This report shows the complete transaction history and calculates accurate stock levels based on:</p>
              <ul className="list-disc list-inside mt-2 space-y-1 text-blue-800 dark:text-blue-300">
                <li><strong>Beginning Inventory:</strong> Initial stock when the product was added to the system</li>
                <li><strong>Inventory Corrections:</strong> Manual adjustments made by authorized users</li>
                <li><strong>All Transactions:</strong> Purchases, sales, transfers, and adjustments</li>
              </ul>
              <p className="mt-2">The "Quantity on Hand" shown after each transaction is the actual calculated stock level at that point in time.</p>
            </div>
          </div>
        </div>

        {/* Filter Controls */}
        <Card className="mb-6 bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700">
          <CardContent className="pt-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-900 dark:text-white">
                  Product:
                </label>
                {searchParams.get('productId') && selectedProduct ? (
                  <p className="text-xs text-green-600 dark:text-green-400 mb-1 font-medium">
                    ✓ Auto-loaded from products page
                  </p>
                ) : (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                    Type at least 3 characters to search by name or SKU
                  </p>
                )}
                <div className="relative">
                  {/* Search Input */}
                  <div className="relative">
                    <Search className="absolute left-3 top-3 h-5 w-5 text-gray-400" />
                    <Input
                      ref={searchInputRef}
                      type="text"
                      placeholder={loadingProductFromUrl ? "Loading product..." : selectedProduct ? selectedProduct.displayName : "Type to search products (min 3 chars)..."}
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      onKeyDown={handleKeyDown}
                      onFocus={() => {
                        if (searchResults.length > 0) {
                          setShowDropdown(true)
                        }
                      }}
                      disabled={loadingProductFromUrl || !!searchParams.get('productId')}
                      className="pl-10 pr-10 text-base h-10 disabled:opacity-50 disabled:cursor-not-allowed"
                      title={selectedProduct ? `Product: ${selectedProduct.displayName}` : "Search for a product"}
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={handleClearSearch}
                        className="absolute right-3 top-3 hover:bg-gray-100 dark:hover:bg-gray-700 rounded p-1 transition-colors"
                        tabIndex={-1}
                      >
                        <X className="h-4 w-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" />
                      </button>
                    )}
                  </div>

                  {/* Loading indicator */}
                  {searchLoading && (
                    <div className="absolute right-12 top-3 text-sm text-gray-500">
                      Searching...
                    </div>
                  )}

                  {/* Dropdown Results */}
                  {showDropdown && searchResults.length > 0 && (
                    <div
                      ref={dropdownRef}
                      className="absolute z-50 w-full mt-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg max-h-96 overflow-y-auto"
                    >
                      {searchResults.map((product, index) => {
                        const isSelected = index === selectedIndex

                        return (
                          <button
                            key={product.id}
                            type="button"
                            data-index={index}
                            onClick={() => handleProductSelect(product)}
                            onMouseEnter={() => setSelectedIndex(index)}
                            className={`
                              w-full px-4 py-3 text-left flex justify-between items-center transition-colors
                              ${isSelected
                                ? 'bg-blue-50 dark:bg-blue-900/20 border-l-4 border-blue-600'
                                : 'hover:bg-gray-50 dark:hover:bg-gray-700/30 border-l-4 border-transparent'
                              }
                            `}
                          >
                            <div className="flex-1">
                              <div className="font-medium text-gray-900 dark:text-white">
                                {product.displayName}
                              </div>
                              <div className="text-sm text-gray-600 dark:text-gray-400">
                                SKU: <span className="font-mono">{product.sku}</span>
                              </div>
                            </div>
                            {isSelected && (
                              <div className="ml-4 text-blue-600 dark:text-blue-400 font-medium text-sm">
                                Press Enter
                              </div>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {/* No Results */}
                  {showDropdown && !searchLoading && searchResults.length === 0 && searchTerm.trim().length >= 3 && (
                    <div className="absolute z-50 w-full mt-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg">
                      <div className="px-4 py-8 text-center text-gray-500 dark:text-gray-400">
                        <p className="font-medium">No products found</p>
                        <p className="text-sm mt-1">
                          Try searching by SKU or product name
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Keyboard Hints */}
                  {showDropdown && searchResults.length > 0 && (
                    <div className="mt-2 text-xs text-gray-500 dark:text-gray-400 flex items-center gap-4">
                      <span>
                        <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded border border-gray-300 dark:border-gray-600">
                          ↑↓
                        </kbd>{' '}
                        Navigate
                      </span>
                      <span>
                        <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded border border-gray-300 dark:border-gray-600">
                          Enter
                        </kbd>{' '}
                        Select
                      </span>
                      <span>
                        <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded border border-gray-300 dark:border-gray-600">
                          Esc
                        </kbd>{' '}
                        Clear
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-900 dark:text-white">
                  Business Location:
                </label>
                <SelectBox
                  items={locations}
                  value={selectedLocationId}
                  onValueChanged={(e) => setSelectedLocationId(e.value)}
                  displayExpr="name"
                  valueExpr="id"
                  searchEnabled={true}
                  placeholder="Select a location..."
                  showClearButton={true}
                  className="dx-theme-material-typography"
                  stylingMode="outlined"
                />
              </div>
            </div>

            {/* Date Range Filters */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-900 dark:text-white">
                  Start Date:
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-10 px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-300 dark:border-gray-600 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-900 dark:text-white">
                  End Date:
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full h-10 px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-300 dark:border-gray-600 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <Button
                onClick={handleRefresh}
                disabled={!selectedProduct || !selectedLocation || loadingHistory}
                className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium"
              >
                <RefreshCw className={`w-4 h-4 ${loadingHistory ? 'animate-spin' : ''}`} />
                {loadingHistory ? 'Loading...' : 'Generate Report'}
              </Button>
              <Button
                onClick={onExportingToPDF}
                disabled={!history.length}
                className="bg-red-600 hover:bg-red-700 text-white font-medium border-2 border-red-700 hover:border-red-800 shadow-md hover:shadow-lg transition-all disabled:opacity-50"
              >
                Export to PDF
              </Button>
              <Button
                onClick={() => {
                  setStartDate(getDefaultStartDate())
                  setEndDate(getDefaultEndDate())
                }}
                disabled={startDate === getDefaultStartDate() && endDate === getDefaultEndDate()}
                className="bg-gray-600 hover:bg-gray-700 text-white font-medium border-2 border-gray-700 hover:border-gray-800 shadow-md hover:shadow-lg transition-all disabled:opacity-50"
              >
                Reset Filters
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Summary Section */}
        {selectedProduct && selectedLocation && history.length > 0 && (
          <Card className="mb-6 bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700">
            <CardContent className="pt-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                {/* Quantities In */}
                <div>
                  <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Quantities In</h3>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-700 dark:text-gray-300">Total Purchase</span>
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {summaryMetrics.totalPurchase.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-700 dark:text-gray-300">Opening Stock</span>
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {summaryMetrics.openingStock.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-700 dark:text-gray-300">Total Sell Return</span>
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {summaryMetrics.totalSellReturn.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-700 dark:text-gray-300">Stock Transfers (In)</span>
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {summaryMetrics.transfersIn.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Quantities Out */}
                <div className="md:border-l md:border-r border-gray-200 dark:border-gray-700 md:px-8">
                  <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Quantities Out</h3>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-700 dark:text-gray-300">Total Sold</span>
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {summaryMetrics.totalSold.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-700 dark:text-gray-300">Total Stock Adjustment</span>
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {summaryMetrics.totalAdjustment.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-700 dark:text-gray-300">Total Purchase Return</span>
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {summaryMetrics.totalPurchaseReturn.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-700 dark:text-gray-300">Stock Transfers (Out)</span>
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {summaryMetrics.transfersOut.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Totals */}
                <div>
                  <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Totals</h3>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-700 dark:text-gray-300">Current stock</span>
                      <span className="text-sm font-medium text-gray-900 dark:text-white">
                        {summaryMetrics.currentStock.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Stock Story Narrative */}
        {selectedProduct && selectedLocation && history.length > 0 && (
          <Card className="mb-6 bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-blue-900 dark:text-blue-300">
                <BookOpen className="w-5 h-5" />
                Understanding Your Stock Numbers
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="prose prose-sm max-w-none text-gray-700 dark:text-gray-300">
                {generateStockHistoryNarrative(
                  history,
                  selectedProduct.displayName,
                  selectedLocation.name
                ).split('\n').map((line, index) => {
                  if (line.startsWith('📊') || line.startsWith('✅') || line.startsWith('❌') || line.startsWith('🔢') || line.startsWith('⚠️') || line.startsWith('📝')) {
                    return <p key={index} className="font-semibold mb-2 text-gray-900 dark:text-white">{line}</p>
                  } else if (line.startsWith('- ')) {
                    return <p key={index} className="ml-4 mb-1">{line}</p>
                  } else if (line.trim() === '') {
                    return <div key={index} className="h-2" />
                  } else {
                    return <p key={index} className="mb-2">{line}</p>
                  }
                })}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Stock History DataGrid */}
        <Card className="bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700">
          <CardContent className="p-0">
            {loadingHistory ? (
              <div className="text-center py-12">
                <RefreshCw className="w-12 h-12 text-gray-400 mx-auto mb-4 animate-spin" />
                <p className="mt-4 text-gray-600 dark:text-gray-300">Loading stock history...</p>
              </div>
            ) : !selectedProduct || !selectedLocation ? (
              <div className="text-center py-12">
                <Search className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-600 dark:text-gray-300">Please select a product and location to view stock history</p>
              </div>
            ) : history.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-gray-600 dark:text-gray-300">No stock history found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <DataGrid
                  ref={dataGridRef}
                  dataSource={history}
                  showBorders={true}
                  showRowLines={true}
                  showColumnLines={true}
                  rowAlternationEnabled={true}
                  allowColumnReordering={true}
                  allowColumnResizing={true}
                  columnAutoWidth={false}
                  columnMinWidth={100}
                  wordWrapEnabled={true}
                  onExporting={onExporting}
                  className="dx-card"
                  width="100%"
                >
                  <LoadPanel enabled={true} />
                  <Scrolling mode="virtual" />
                  <Paging defaultPageSize={20} />
                  <Pager
                    visible={true}
                    displayMode="full"
                    showPageSizeSelector={true}
                    allowedPageSizes={[10, 20, 50, 100]}
                    showInfo={true}
                    showNavigationButtons={true}
                  />
                  <FilterRow visible={true} />
                  <HeaderFilter visible={true} />
                  <SearchPanel visible={true} width={240} placeholder="Search..." />
                  <ColumnChooser enabled={true} mode="select" height={400}>
                    <ColumnChooserSearch enabled={true} />
                    <ColumnChooserSelection allowSelectAll={true} />
                  </ColumnChooser>
                  <Sorting mode="multiple" />
                  <Export enabled={true} allowExportSelectedData={false} />
                  <Toolbar>
                    <Item name="searchPanel" />
                    <Item name="columnChooserButton" />
                    <Item name="exportButton" />
                  </Toolbar>

                  <Column
                    dataField="transactionTypeLabel"
                    caption="Type"
                    width={150}
                  />
                  <Column
                    dataField="quantityChange"
                    caption="Quantity Change"
                    width={150}
                    cellRender={(data) => {
                      const entry = data.data as StockHistoryEntry
                      if (entry.quantityAdded > 0) {
                        return <span className="text-green-600 dark:text-green-400 font-semibold">+{entry.quantityAdded.toFixed(2)}</span>
                      } else if (entry.quantityRemoved > 0) {
                        return <span className="text-red-600 dark:text-red-400 font-semibold">-{entry.quantityRemoved.toFixed(2)}</span>
                      } else {
                        return <span className="text-gray-400">0.00</span>
                      }
                    }}
                  />
                  <Column
                    dataField="runningBalance"
                    caption="New Quantity"
                    width={150}
                    format={{ type: 'fixedPoint', precision: 2 }}
                    cellRender={(data) => (
                      <span className="font-semibold text-gray-900 dark:text-white">
                        {data.value.toFixed(2)}
                      </span>
                    )}
                  />
                  <Column
                    dataField="date"
                    caption="Date"
                    dataType="date"
                    width={150}
                    format="MM/dd/yyyy"
                  />
                  <Column
                    dataField="referenceNumber"
                    caption="Reference No"
                    width={150}
                  />
                  <Column
                    dataField="createdBy"
                    caption="Customer/Supplier"
                    minWidth={200}
                  />
                </DataGrid>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
