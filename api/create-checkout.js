import { randomUUID } from 'crypto'
import { charms, BASE_OPTIONS, isFillerCharm } from '../src/data/charms.js'
import { ACCESSORY_PRODUCTS } from '../src/data/sellableProducts.js'
import { FLAT_RATE_SHIPPING, SHIPPING_LINE_ITEM_NAME } from '../src/data/shipping.js'
import { recordCheckoutSession } from './_lib/webhookStore.js'
import { revalidateCheckoutInventory } from './_lib/revalidateCheckoutInventory.js'
import { CHECKOUT_ATTEMPT_STAGE as STAGE, countCartItems, logCheckoutAttempt } from './_lib/checkoutAttempts.js'

/**
 * Stamped on every order this endpoint creates. The webhook uses this
 * (backed by the durable `checkout_sessions` table — see recordCheckoutSession
 * below) as a secondary signal; the table itself is the authoritative
 * website-order correlation record.
 */
const CHECKOUT_SOURCE = 'theretrocharmco.com'

/** Compact token for filler slots in Square order metadata (keeps values under size limits). */
const FILLER_METADATA_TOKEN = 'b'

// Single source of truth for what something is allowed to cost. The client
// tells us which items (by id) and how many, but never gets to dictate the
// price or name that actually gets charged.
const CANONICAL_ITEMS = new Map()
for (const c of charms) {
  CANONICAL_ITEMS.set(c.id, { name: c.name, price: c.price })
}
for (const b of BASE_OPTIONS) {
  CANONICAL_ITEMS.set(b.id, { name: b.label, price: b.price })
}
for (const a of ACCESSORY_PRODUCTS) {
  CANONICAL_ITEMS.set(a.id, { name: a.name, price: a.price })
}

/** Server-side stock revalidation; swappable only by tests (see below). */
let revalidateInventory = revalidateCheckoutInventory

/** Test-only: replace the inventory revalidator (pass null to restore the real one). */
export function __setCheckoutInventoryRevalidatorForTests(fn) {
  revalidateInventory = fn ?? revalidateCheckoutInventory
}

const MAX_QUANTITY_PER_LINE_ITEM = 50
const MAX_BRACELET_BUILDS_METADATA = 10
const MAX_METADATA_VALUE_LENGTH = 450

function resolveBuildBaseId(build) {
  if (typeof build?.baseId === 'string' && BASE_OPTIONS.some((b) => b.id === build.baseId)) {
    return build.baseId
  }
  // Legacy builds may only send metal; map to the classic (non-watch) base.
  if (build?.metal === 'silver' || build?.metal === 'gold') {
    return build.metal
  }
  return null
}

function isValidBraceletBuild(build) {
  if (!build || typeof build !== 'object') return false
  if (!resolveBuildBaseId(build)) return false
  if (!Array.isArray(build.charms)) return false

  for (const charm of build.charms) {
    if (!charm || typeof charm.id !== 'string' || !CANONICAL_ITEMS.has(charm.id)) {
      return false
    }
  }

  return true
}

function encodeCharmIdForMetadata(charm) {
  if (!charm?.id) return FILLER_METADATA_TOKEN
  if (isFillerCharm(charm)) return FILLER_METADATA_TOKEN
  return charm.id
}

/** Metadata value: `baseId:id,id,...` in exact builder order (fillers → compact `b` token). */
function buildBraceletMetadataValue(baseId, charms) {
  // Preserve every slot in array order — never sort, group, or drop fillers.
  const ids = charms.map((charm) => encodeCharmIdForMetadata(charm))
  const prefix = `${baseId}:`
  let value = prefix + ids.join(',')

  if (value.length <= MAX_METADATA_VALUE_LENGTH) {
    return value
  }

  console.warn(
    `Bracelet metadata value exceeds ${MAX_METADATA_VALUE_LENGTH} characters; truncating charm list`,
  )

  const truncatedIds = []
  for (const id of ids) {
    const candidate = prefix + [...truncatedIds, id].join(',')
    if (candidate.length > MAX_METADATA_VALUE_LENGTH) break
    truncatedIds.push(id)
  }

  return prefix + truncatedIds.join(',')
}

function buildOrderBraceletMetadata(braceletBuilds) {
  if (!Array.isArray(braceletBuilds) || braceletBuilds.length === 0) {
    return null
  }

  const builds = braceletBuilds.slice(0, MAX_BRACELET_BUILDS_METADATA)
  const metadata = {}
  let written = 0

  builds.forEach((build) => {
    if (!isValidBraceletBuild(build)) {
      console.warn('Skipping invalid bracelet build for order metadata', {
        baseId: build?.baseId,
        metal: build?.metal,
        charmCount: Array.isArray(build?.charms) ? build.charms.length : 0,
      })
      return
    }

    const baseId = resolveBuildBaseId(build)
    // build.charms is the full left-to-right slot array from the builder (includes fillers).
    metadata[`bracelet_${written + 1}`] = buildBraceletMetadataValue(baseId, build.charms)
    written += 1
  })

  return written > 0 ? metadata : null
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  // Every response below records one anonymous checkout_attempts row first.
  // logCheckoutAttempt never throws and is time-capped, so it cannot block checkout.
  const itemCount = countCartItems(req.body?.items)
  const isMobile = req.body?.isMobile
  async function respond(status, body, stage, errorCode = null) {
    await logCheckoutAttempt({ stage, ok: stage === STAGE.CREATED, errorCode, itemCount, isMobile })
    return res.status(status).json(body)
  }

  const accessToken = process.env.SQUARE_ACCESS_TOKEN
  const locationId = process.env.SQUARE_LOCATION_ID
  const siteUrl = process.env.VITE_SITE_URL

  if (!accessToken || !locationId) {
    return respond(500, { error: 'Square is not configured' }, STAGE.CONFIG, 'square_not_configured')
  }

  if (!siteUrl) {
    return respond(500, { error: 'Site URL is not configured' }, STAGE.CONFIG, 'site_url_not_configured')
  }

  const { items, idempotencyKey, braceletBuilds } = req.body ?? {}

  if (!Array.isArray(items) || items.length === 0) {
    return respond(400, { error: 'Cart items are required' }, STAGE.REQUEST_INVALID, 'no_items')
  }

  const lineItems = []

  for (const item of items) {
    const { id, quantity } = item ?? {}

    const canonical = typeof id === 'string' ? CANONICAL_ITEMS.get(id) : undefined

    if (!canonical) {
      return respond(
        400,
        { error: 'One of the items in your cart is not recognized. Please refresh and try again.' },
        STAGE.REQUEST_INVALID,
        'unknown_item',
      )
    }

    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > MAX_QUANTITY_PER_LINE_ITEM) {
      return respond(400, { error: 'Each item must include a valid quantity' }, STAGE.REQUEST_INVALID, 'invalid_quantity')
    }

    // Name and price always come from our own catalog, never from the request body.
    lineItems.push({
      name: canonical.name,
      quantity: String(quantity),
      base_price_money: {
        amount: Math.round(canonical.price * 100),
        currency: 'USD',
      },
    })
  }

  // Square expects integer cents (e.g. $6.00 → 600), never a float dollar amount.
  const shippingAmountCents = Math.round(Number(FLAT_RATE_SHIPPING) * 100)
  if (!Number.isInteger(shippingAmountCents) || shippingAmountCents <= 0) {
    console.error('Invalid FLAT_RATE_SHIPPING config:', FLAT_RATE_SHIPPING)
    return respond(500, { error: 'Shipping is misconfigured' }, STAGE.CONFIG, 'shipping_misconfigured')
  }

  // Do NOT add shipping as a line_item — that shows as a product and still leaves
  // Square's native "Shipping method" section as Free. Use checkout_options.shipping_fee
  // so Payment Links puts $6 in the Shipping method UI and adds it as a service charge.
  // https://developer.squareup.com/docs/checkout-api/optional-checkout-configurations
  const shippingFee = {
    name: SHIPPING_LINE_ITEM_NAME,
    charge: {
      amount: shippingAmountCents,
      currency: 'USD',
    },
  }

  console.log('create-checkout payload:', {
    lineItems: lineItems.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      amount: item.base_price_money.amount,
    })),
    shippingFee,
  })

  // Reuse a client-supplied idempotency key when it looks sane so that retries of the
  // exact same cart don't create duplicate Square payment links. Fall back to a fresh
  // random key (unique request) if it's missing or malformed.
  const safeIdempotencyKey =
    typeof idempotencyKey === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(idempotencyKey)
      ? idempotencyKey
      : randomUUID()

  const braceletMetadata = buildOrderBraceletMetadata(braceletBuilds)

  // Set once server-side stock revalidation has passed. A throw before then
  // is treated exactly like unverified stock (503), never as a generic 500.
  let inventoryVerified = false

  try {
    // Fail-safe: never create a Square Payment Link when stock cannot be verified.
    const inventoryCheck = await revalidateInventory({
      items: items.map((item) => ({ id: item?.id, quantity: item?.quantity })),
      braceletBuilds: Array.isArray(braceletBuilds) ? braceletBuilds : [],
    })
    if (!inventoryCheck.createdPaymentLinkAllowed) {
      const inventoryCode = inventoryCheck.validation.reason || 'inventory_unverified'
      return respond(
        503,
        {
          error: inventoryCheck.validation.message || 'Live inventory is temporarily unavailable. Please try again shortly.',
          code: inventoryCode,
          unavailableItems: inventoryCheck.validation.unavailableItems ?? [],
        },
        STAGE.INVENTORY,
        inventoryCode,
      )
    }
    inventoryVerified = true

    const order = {
      location_id: locationId,
      line_items: lineItems,
      taxes: [
        {
          uid: 'sales-tax',
          name: 'Utah Sales Tax',
          percentage: '7',
          scope: 'ORDER',
        },
      ],
    }

    // Always stamped (independent of whether this cart has bracelet builds) so
    // every order this endpoint creates carries a website-origin marker. The
    // durable `checkout_sessions` record written below is the authoritative
    // correlation source; this metadata is a secondary, human-inspectable signal.
    order.metadata = { ...braceletMetadata, checkout_source: CHECKOUT_SOURCE }

    // Confirm order shape (taxes sibling to line_items) before Payment Links POST.
    console.log('create-checkout Square order:', JSON.stringify(order, null, 2))

    const squareRes = await fetch('https://connect.squareup.com/v2/online-checkout/payment-links', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Square-Version': '2024-07-17',
      },
      body: JSON.stringify({
        idempotency_key: safeIdempotencyKey,
        checkout_options: {
          redirect_url: `${siteUrl}/order-confirmation?order=${encodeURIComponent(safeIdempotencyKey)}`,
          ask_for_shipping_address: true,
          shipping_fee: shippingFee,
          // Shows Square Marketing coupon field when at least one coupon is active.
          enable_coupon: true,
        },
        order,
      }),
    })

    const data = await squareRes.json()

    if (!squareRes.ok) {
      console.error('Square payment-links error:', data)
      const message = data.errors?.[0]?.detail || data.errors?.[0]?.code || 'Failed to create checkout'
      // Log Square's machine error code only — never its free-text detail.
      return respond(
        squareRes.status,
        { error: message },
        STAGE.SQUARE,
        data.errors?.[0]?.code || `http_${squareRes.status}`,
      )
    }

    const checkoutUrl = data.payment_link?.url || data.payment_link?.long_url

    if (!checkoutUrl) {
      return respond(500, { error: 'No checkout URL returned from Square' }, STAGE.SQUARE, 'no_checkout_url')
    }

    // Durable website-order correlation record — the webhook's
    // purchase_completed gate consults this table (not just the metadata
    // above) to prove a completed payment came from this checkout flow.
    // Square has already created the Payment Link at this point, but we
    // must NOT hand it to the customer unless this write is confirmed:
    // an uncorrelated checkout URL would let a real payment complete with
    // no durable proof it was a website order, permanently blocking that
    // purchase from ever being counted or safely re-processed. Fail closed
    // instead — the customer can retry, which creates a fresh, correlatable
    // Payment Link; the orphaned one above simply goes unused.
    const squareOrderId = data.payment_link?.order_id
    if (!squareOrderId) {
      console.error('create-checkout: Square did not return payment_link.order_id; refusing to hand out an uncorrelated checkout URL')
      return respond(503, { error: 'Checkout could not be completed. Please try again.' }, STAGE.SQUARE, 'missing_order_id')
    }

    const sessionResult = await recordCheckoutSession(squareOrderId, safeIdempotencyKey)
    if (!sessionResult.ok) {
      console.error('create-checkout: failed to durably record checkout session; refusing to hand out an uncorrelated checkout URL', {
        reason: sessionResult.reason ?? 'unknown',
      })
      return respond(
        503,
        { error: 'Checkout could not be completed. Please try again.' },
        STAGE.SESSION_RECORD,
        sessionResult.reason ?? 'unknown',
      )
    }

    return respond(200, { checkoutUrl }, STAGE.CREATED)
  } catch (error) {
    if (!inventoryVerified) {
      console.error('create-checkout: inventory revalidation threw; refusing to create a Payment Link:', error)
      return respond(
        503,
        {
          error: 'Live inventory is temporarily unavailable. Please try again shortly.',
          code: 'inventory_unverified',
          unavailableItems: [],
        },
        STAGE.INVENTORY,
        'exception',
      )
    }
    console.error('create-checkout unexpected error:', error)
    return respond(500, { error: 'Failed to create checkout' }, STAGE.UNEXPECTED, 'exception')
  }
}
