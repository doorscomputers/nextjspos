import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth.simple'
import { prisma } from '@/lib/prisma.simple'
import { blockIfCounting } from '@/lib/countInProgress'
import { PERMISSIONS, getUserAccessibleLocationIds } from '@/lib/rbac'
import { createAuditLog, AuditAction, EntityType, getIpAddress, getUserAgent } from '@/lib/auditLog'
import { getCurrentStock, StockTransactionType, updateStock } from '@/lib/stockOperations'
import { sendTelegramInventoryCorrectionAlert } from '@/lib/telegram'
import { sendSemaphoreInventoryCorrectionAlert } from '@/lib/semaphore'

// Thrown inside the transaction when another request already approved the correction
const ALREADY_APPROVED = 'ALREADY_APPROVED'

/**
 * POST /api/inventory-corrections/[id]/approve
 * Approve an inventory correction and update stock levels
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const user = session.user as any
    const businessId = parseInt(String(user.businessId))
    const userId = user.id
    const businessIdNumber = Number(businessId)
    const userIdNumber = Number(userId)
    const userDisplayName =
      [user.firstName, user.lastName].filter(Boolean).join(' ') ||
      user.username ||
      `User#${userIdNumber}`

    if (!businessId) {
      return NextResponse.json({ error: 'No business associated with user' }, { status: 400 })
    }

    // Check permission - need approve permission
    if (!user.permissions?.includes(PERMISSIONS.INVENTORY_CORRECTION_APPROVE)) {
      return NextResponse.json({ error: 'Forbidden - You do not have permission to approve inventory corrections' }, { status: 403 })
    }

    const correctionId = Number((await params).id)

    // Get the correction with all related data
    const correction = await prisma.inventoryCorrection.findFirst({
      where: {
        id: correctionId,
        businessId: businessIdNumber,
        deletedAt: null
      },
      include: {
        product: { select: { id: true, name: true, sku: true } },
        productVariation: { select: { id: true, name: true, sku: true } },
        location: { select: { id: true, name: true } }
      }
    })

    if (!correction) {
      return NextResponse.json({ error: 'Inventory correction not found' }, { status: 404 })
    }

    // Check location access
    const accessibleLocationIds = getUserAccessibleLocationIds(user)
    if (accessibleLocationIds !== null && !accessibleLocationIds.includes(correction.locationId)) {
      return NextResponse.json(
        { error: 'You do not have access to this location' },
        { status: 403 }
      )
    }

    // Check if already approved
    if (correction.status === 'approved') {
      return NextResponse.json({
        error: 'This inventory correction has already been approved'
      }, { status: 400 })
    }

    // Check if user is trying to approve their own correction (self-approval restriction)
    if (correction.createdBy === userIdNumber) {
      return NextResponse.json({
        error: 'You cannot approve your own inventory corrections. This requires approval from another user.'
      }, { status: 403 })
    }

    const counting = await blockIfCounting(businessIdNumber, [correction.locationId])
    if (counting) return counting

    const recordedDifference = parseFloat(correction.difference.toString())
    const physicalCount = parseFloat(correction.physicalCount.toString())
    const systemCount = parseFloat(correction.systemCount.toString())

    const result = await prisma.$transaction(async (tx) => {
      // ATOMIC CLAIM: flip the status first so a retry of the same approve
      // (lost response, double click) cannot adjust stock twice.
      const claim = await tx.inventoryCorrection.updateMany({
        where: { id: correctionId, status: { not: 'approved' } },
        data: { status: 'approved' },
      })
      if (claim.count === 0) {
        throw new Error(ALREADY_APPROVED)
      }

      const currentQty = await getCurrentStock({
        productVariationId: correction.productVariationId,
        locationId: correction.locationId,
        tx,
      })

      const adjustmentQty = physicalCount - currentQty

      const stockResult = await updateStock({
        tx,
        businessId: businessIdNumber,
        productId: correction.productId,
        productVariationId: correction.productVariationId,
        locationId: correction.locationId,
        quantity: adjustmentQty,
        type: StockTransactionType.ADJUSTMENT,
        referenceType: 'inventory_correction',
        referenceId: correctionId,
        userId: userIdNumber,
        userDisplayName,
        notes: `Inventory correction: ${correction.reason}${correction.remarks ? ' - ' + correction.remarks : ''}`,
        allowNegative: true,
      })

      const updatedCorrection = await tx.inventoryCorrection.update({
        where: { id: correctionId },
        data: {
          status: 'approved',
          approvedBy: userIdNumber,
          approvedAt: new Date(),
          stockTransactionId: stockResult.transaction.id,
          difference: recordedDifference,
          systemCount: currentQty,
          physicalCount: stockResult.newBalance,
        },
        include: {
          product: { select: { id: true, name: true, sku: true } },
          productVariation: { select: { id: true, name: true, sku: true } },
          location: { select: { id: true, name: true } },
          approvedByUser: { select: { username: true, firstName: true, lastName: true } },
        },
      })

      return { correction: updatedCorrection, stockResult, previousQty: currentQty }
    }, {
      timeout: 60000, // 60 seconds timeout for network resilience
    })

    const actualDifference = result.stockResult.newBalance - result.previousQty

    try {
      await createAuditLog({
        businessId: businessIdNumber,
        userId: userIdNumber,
        username: user.username,
        action: 'inventory_correction_approve' as AuditAction,
        entityType: EntityType.PRODUCT,
        entityIds: [correction.productId],
        description: `Approved inventory correction #${correctionId} for ${correction.product.name} (${correction.productVariation.name}) at ${correction.location.name}. Stock adjusted from ${result.previousQty} to ${result.stockResult.newBalance} (${actualDifference >= 0 ? '+' : ''}${actualDifference})`,
        metadata: {
          correctionId,
          stockTransactionId: result.stockResult.transaction.id,
          locationId: correction.locationId,
          locationName: correction.location.name,
          productId: correction.productId,
          productName: correction.product.name,
          productSku: correction.product.sku,
          variationId: correction.productVariationId,
          variationName: correction.productVariation.name,
          variationSku: correction.productVariation.sku,
          systemCount,
          physicalCount: result.stockResult.newBalance,
          difference: actualDifference,
          reason: correction.reason,
          remarks: correction.remarks,
          beforeQty: result.previousQty,
          afterQty: result.stockResult.newBalance,
          approvedBy: user.username,
          approvedAt: new Date().toISOString(),
          inventoryValueImpact:
            actualDifference *
            (result.stockResult.transaction.unitCost
              ? parseFloat(result.stockResult.transaction.unitCost.toString())
              : 0),
        },
        requiresPassword: false,
        passwordVerified: false,
        ipAddress: getIpAddress(request),
        userAgent: getUserAgent(request)
      })
    } catch (auditError) {
      console.error('Audit logging failed:', auditError)
    }

    // Send Telegram notification to business owner
    try {
      await sendTelegramInventoryCorrectionAlert({
        productName: correction.product.name,
        variationName: correction.productVariation.name,
        sku: correction.productVariation.sku || correction.product.sku,
        previousInventory: result.previousQty,
        currentInventory: result.stockResult.newBalance,
        difference: actualDifference,
        reason: correction.reason,
        remarks: correction.remarks || undefined,
        locationName: correction.location.name,
        correctedBy: userDisplayName,
        timestamp: new Date()
      })
    } catch (telegramError) {
      console.error('Telegram notification failed:', telegramError)
      // Don't fail the request if Telegram notification fails
    }

    // Send SMS notification via Semaphore (NON-BLOCKING - Fire and forget)
    Promise.resolve().then(async () => {
      try {
        await sendSemaphoreInventoryCorrectionAlert({
          productName: correction.product.name,
          sku: correction.productVariation.sku || correction.product.sku || '',
          previousInventory: result.previousQty,
          currentInventory: result.stockResult.newBalance,
          difference: actualDifference,
          reason: correction.reason,
          locationName: correction.location.name,
          correctedBy: userDisplayName,
          timestamp: new Date(),
        })

        console.log('[Inventory Correction] SMS notification sent successfully')
      } catch (smsError) {
        console.error('[Inventory Correction] Failed to send SMS notification:', smsError)
      }
    })

    return NextResponse.json({
      message: `Inventory correction approved successfully. Stock adjusted from ${result.previousQty} to ${result.stockResult.newBalance}.`,
      correction: result.correction,
      stockTransaction: result.stockResult.transaction,
    })
  } catch (error: any) {
    if (error?.message === ALREADY_APPROVED) {
      return NextResponse.json({
        error: 'This inventory correction has already been approved'
      }, { status: 409 })
    }
    console.error('Error approving inventory correction:', error)
    return NextResponse.json({
      error: error.message || 'Failed to approve inventory correction'
    }, { status: 500 })
  }
}
