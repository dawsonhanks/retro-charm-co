import { useEffect } from 'react'

const HREF = '/holiday-favicon.svg'

// Swaps the tab icon for the holiday version while mounted, then puts the
// original <link rel="icon"> tags back. Browsers without SVG favicon support
// (Safari) simply keep showing the normal icon.
export function HolidayFavicon() {
  useEffect(() => {
    const head = document.head
    const originals = [...head.querySelectorAll('link[rel="icon"]')]
    originals.forEach((el) => el.remove())

    const link = document.createElement('link')
    link.rel = 'icon'
    link.type = 'image/svg+xml'
    link.href = HREF
    head.appendChild(link)

    return () => {
      link.remove()
      originals.forEach((el) => head.appendChild(el))
    }
  }, [])

  return null
}
