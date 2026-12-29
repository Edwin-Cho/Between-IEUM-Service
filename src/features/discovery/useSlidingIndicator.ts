import { useLayoutEffect, useRef } from 'react'

/**
 * Repositions one decorative indicator without remounting/relayout of its interactive siblings.
 * Measure offset geometry instead of transformed rects (press/hover transitions do not shift the target).
 */
export function useSlidingIndicator<C extends HTMLElement, I extends HTMLElement>(
  activeSelector: string,
  activeKey: string,
) {
  const containerRef = useRef<C>(null)
  const indicatorRef = useRef<I>(null)

  useLayoutEffect(() => {
    const container = containerRef.current
    const indicator = indicatorRef.current
    if (!container || !indicator) return
    let alive = true
    const measure = () => {
      if (!alive) return
      const active = container.querySelector<HTMLElement>(activeSelector)
      if (!active || !active.offsetWidth || !active.offsetHeight || !container.clientWidth) {
        container.dataset.indicatorReady = 'false'
        indicator.style.opacity = '0'
        return
      }

      let x = 0
      let y = 0
      let node: HTMLElement | null = active
      while (node && node !== container) {
        x += node.offsetLeft
        y += node.offsetTop
        node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null
      }
      if (node !== container) {
        const parentRect = container.getBoundingClientRect()
        const activeRect = active.getBoundingClientRect()
        x = activeRect.left - parentRect.left
        y = activeRect.top - parentRect.top
      }

      const first = container.dataset.indicatorReady !== 'true'
      if (first) indicator.style.transition = 'none'
      indicator.style.setProperty('--indicator-x', `${x}px`)
      indicator.style.setProperty('--indicator-y', `${y}px`)
      indicator.style.setProperty('--indicator-w', `${active.offsetWidth}px`)
      indicator.style.setProperty('--indicator-h', `${active.offsetHeight}px`)
      indicator.style.opacity = '1'
      container.dataset.indicatorReady = 'true'
      if (first) {
        // Apply the first measured position instantly, then enable animated moves.
        void indicator.offsetWidth
        indicator.style.removeProperty('transition')
      }
    }

    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(container)
    const active = container.querySelector<HTMLElement>(activeSelector)
    if (active) observer?.observe(active)
    window.addEventListener('resize', measure)
    void document.fonts?.ready.then(measure)

    return () => {
      alive = false
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [activeSelector, activeKey])

  return { containerRef, indicatorRef }
}
