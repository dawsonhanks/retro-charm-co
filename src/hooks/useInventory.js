import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getInventory,
  INVENTORY_OUTAGE_MESSAGE,
  INVENTORY_RETRY_BACKOFF_MS,
  INVENTORY_STALE_AFTER_MS,
  isInventoryAuthoritative,
  isInventoryStale,
} from '../lib/inventory'
import { logInventoryDiagnostic } from '../lib/inventoryDiagnostics'
import { logInventoryMismatches } from '../utils/inventory'

const CACHE_KEY = 'rcc:inventory:last-good:v1'
/** Cached stock is display-only (never unlocks buttons); it is ignored once this old. */
const CACHE_MAX_AGE_MS = 5 * 60 * 1000

function readCachedInventory() {
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed.map !== 'object' || parsed.map == null) return null
    if (typeof parsed.fetchedAt !== 'number' || Date.now() - parsed.fetchedAt > CACHE_MAX_AGE_MS) {
      return null
    }
    return { map: parsed.map, fetchedAt: parsed.fetchedAt }
  } catch {
    return null
  }
}

function writeCachedInventory(map, fetchedAt) {
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ map, fetchedAt }))
  } catch {
    // Storage full or disabled — caching is best-effort.
  }
}

function clearCachedInventory() {
  try {
    window.sessionStorage.removeItem(CACHE_KEY)
  } catch {
    // Storage disabled — nothing to clear.
  }
}

/**
 * Live inventory with fail-safe status, manual retry, and exponential backoff.
 * Does not clear builds/favorites — only refreshes stock state.
 *
 * `status` is 'loading' until the first live response, then 'ready' | 'mock' | 'unavailable'.
 * The outage message is only set once a request has actually failed or timed out.
 * The last good live 'ready' map is cached in sessionStorage so return visits can show each
 * item's last known look (`fromCache`) while the live request runs. The cache never unlocks
 * purchasing: `verified` / `purchasesBlocked` are tied to this page load's live result only.
 * A failed or timed-out request clears the cache. Checkout never reads it.
 */
export function useInventory() {
  const [cached] = useState(readCachedInventory)
  const [status, setStatus] = useState('loading')
  const [map, setMap] = useState(() => cached?.map ?? null)
  const [fetchedAt, setFetchedAt] = useState(() => cached?.fetchedAt ?? null)
  const [message, setMessage] = useState(null)
  const [reason, setReason] = useState(null)
  const [retrying, setRetrying] = useState(false)
  const [retryToken, setRetryToken] = useState(0)

  const attemptRef = useRef(0)
  const timerRef = useRef(null)
  const prevAuthoritativeRef = useRef(false)
  const mismatchLoggedRef = useRef(false)

  const clearTimer = () => {
    if (timerRef.current != null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => {
    let cancelled = false

    const run = async () => {
      try {
        const result = await getInventory()
        if (cancelled) return

        const authoritative = isInventoryAuthoritative(result)
        setStatus(result.status === 'unconfigured' ? 'unavailable' : result.status)
        setMap(result.map ?? {})
        setFetchedAt(result.fetchedAt ?? null)
        setReason(result.reason ?? null)
        setMessage(authoritative ? null : (result.message ?? INVENTORY_OUTAGE_MESSAGE))
        setRetrying(false)

        if (result.status === 'ready' && result.map) {
          writeCachedInventory(result.map, result.fetchedAt ?? Date.now())
        } else if (!authoritative) {
          clearCachedInventory()
        }

        if (authoritative && !mismatchLoggedRef.current) {
          mismatchLoggedRef.current = true
          logInventoryMismatches(result.map)
        }

        if (authoritative && !prevAuthoritativeRef.current && attemptRef.current > 0) {
          logInventoryDiagnostic('inventory_recovered', { reason: result.status })
        }
        prevAuthoritativeRef.current = authoritative

        clearTimer()
        if (authoritative) {
          attemptRef.current = 0
          return
        }

        const delay =
          INVENTORY_RETRY_BACKOFF_MS[
            Math.min(attemptRef.current, INVENTORY_RETRY_BACKOFF_MS.length - 1)
          ]
        attemptRef.current += 1
        timerRef.current = setTimeout(() => {
          if (!cancelled) setRetryToken((n) => n + 1)
        }, delay)
      } catch {
        if (cancelled) return
        clearCachedInventory()
        setStatus('unavailable')
        setMap({})
        setFetchedAt(null)
        setReason('network_error')
        setMessage(INVENTORY_OUTAGE_MESSAGE)
        setRetrying(false)
      }
    }

    void run()

    return () => {
      cancelled = true
      clearTimer()
    }
  }, [retryToken])

  useEffect(() => {
    if (status !== 'ready' && status !== 'mock') return undefined
    const id = setInterval(() => {
      if (isInventoryStale(fetchedAt)) {
        logInventoryDiagnostic('inventory_stale', {
          ageMs: fetchedAt == null ? -1 : Date.now() - fetchedAt,
          staleAfterMs: INVENTORY_STALE_AFTER_MS,
        })
        setRetryToken((n) => n + 1)
      }
    }, 60_000)
    return () => clearInterval(id)
  }, [status, fetchedAt])

  const retry = useCallback(() => {
    setRetrying(true)
    clearTimer()
    setRetryToken((n) => n + 1)
  }, [])

  const verified = status === 'ready' || status === 'mock'
  const loading = status === 'loading'
  const fromCache = loading && cached != null
  /**
   * Status for each item's *look* only (badges, dimming) — never for enabling purchase.
   * While loading, cached stock reads as 'ready'; with no cache it stays 'loading'.
   */
  const displayStatus = fromCache ? 'ready' : status

  return {
    status,
    displayStatus,
    loading,
    fromCache,
    map,
    fetchedAt,
    message,
    reason,
    retrying,
    verified,
    purchasesBlocked: !verified,
    outageMessage: !verified && !loading ? (message ?? INVENTORY_OUTAGE_MESSAGE) : null,
    retry,
    refresh: retry,
  }
}
