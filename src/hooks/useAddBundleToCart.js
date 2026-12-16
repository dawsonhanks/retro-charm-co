import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCart } from '../context/CartContext.jsx'
import { buildBundleCartPayload, getBundleById, resolveBundle, withBundleSize } from '../data/bundles'
import { getInventory, isInventoryAuthoritative, INVENTORY_OUTAGE_MESSAGE } from '../lib/inventory'
import { trackBundleAdded } from '../lib/analytics'

/**
 * Adds a ready-made bundle to the cart: re-checks live inventory, resolves
 * substitutions, adds the same line items + bracelet build as the builder,
 * then goes to the cart. Shared by the Best Sellers cards and bundle pages.
 *
 * @param {{ source: string }} options Analytics surface, e.g. "best_sellers" or "bundle_page".
 */
export function useAddBundleToCart({ source }) {
  const navigate = useNavigate()
  const { addItem, addBraceletBuild } = useCart()
  const [addingId, setAddingId] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const addLockRef = useRef(false)

  /**
   * @param {string} bundleId
   * @param {{ charmCount?: number }} [options] Size in links; defaults to the bundle's own size.
   */
  async function addBundle(bundleId, { charmCount } = {}) {
    if (addLockRef.current || addingId) return
    addLockRef.current = true
    setAddingId(bundleId)
    setFeedback(null)

    try {
      const rowsResult = await getInventory()
      if (!isInventoryAuthoritative(rowsResult)) {
        setFeedback({
          type: 'error',
          message: rowsResult.message ?? INVENTORY_OUTAGE_MESSAGE,
        })
        return
      }

      const definition = getBundleById(bundleId)
      if (!definition) throw new Error('Bundle not found.')
      const bundle = withBundleSize(definition, charmCount)

      const fresh = resolveBundle(bundle, rowsResult.map, { status: rowsResult.status })
      if (!fresh.available) {
        setFeedback({
          type: 'error',
          message: `${bundle.name} is currently unavailable. Customize a similar look in Charm Studio.`,
        })
        return
      }

      const { items, build } = buildBundleCartPayload(fresh)
      for (const item of items) {
        addItem(item)
      }
      addBraceletBuild(build)

      trackBundleAdded({
        bundleId: bundle.id,
        baseColor: fresh.base?.metal ?? null,
        charmCount: fresh.resolvedCharms?.length ?? bundle.charmIds.length,
        cartValue: fresh.price,
        itemCount: items.reduce((sum, item) => sum + (item.quantity ?? 1), 0),
        sizeLinks: bundle.charmCount,
        source,
      })

      setFeedback({
        type: 'success',
        message: `${bundle.name} added to cart.`,
      })

      await new Promise((resolve) => setTimeout(resolve, 350))
      navigate('/cart')
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not add this bundle to cart.',
      })
    } finally {
      addLockRef.current = false
      setAddingId(null)
    }
  }

  return { addBundle, addingId, feedback }
}
