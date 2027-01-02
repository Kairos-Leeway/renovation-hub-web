import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { getSavedTheme, applyTheme } from './themes.js'

applyTheme(getSavedTheme())

// Global mobile/iOS scroll-lock guard when any modal or lightbox is open
function installModalScrollLock() {
  let locked = false
  let startX = 0
  let startY = 0
  let savedScrollY = 0

  const isOverlayOpen = () => Boolean(document.querySelector('.modal-mask, .lightbox'))

  const findScrollable = (target, overlay, horizontal) => {
    let el = target
    while (el && el !== document.body && el !== document.documentElement) {
      if (!overlay.contains(el)) return null
      const cs = window.getComputedStyle(el)
      if (horizontal) {
        if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 1) {
          return el
        }
      } else if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
        return el
      }
      el = el.parentElement
    }
    return null
  }

  const onTouchStart = (e) => {
    if (e.touches.length !== 1) return
    startX = e.touches[0].clientX
    startY = e.touches[0].clientY
  }

  const onTouchMove = (e) => {
    if (!locked || e.touches.length !== 1) return
    const overlays = document.querySelectorAll('.modal-mask, .lightbox')
    const topOverlay = overlays[overlays.length - 1]
    if (!topOverlay) return

    const target = e.target
    if (target && target.closest && target.closest('input[type="range"], .col-resize-handle, .pdf-stage')) return

    const dx = e.touches[0].clientX - startX
    const dy = e.touches[0].clientY - startY
    const isHorizontal = Math.abs(dx) > Math.abs(dy)
    const scroller = findScrollable(target, topOverlay, isHorizontal)
    if (!scroller) {
      if (e.cancelable) e.preventDefault()
      return
    }
    if (isHorizontal) {
      const atLeft = scroller.scrollLeft <= 0 && dx > 0
      const atRight = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 1 && dx < 0
      if ((atLeft || atRight) && e.cancelable) e.preventDefault()
    } else {
      const atTop = scroller.scrollTop <= 0 && dy > 0
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1 && dy < 0
      if ((atTop || atBottom) && e.cancelable) e.preventDefault()
    }
  }

  const syncLock = () => {
    const shouldLock = isOverlayOpen()
    if (shouldLock && !locked) {
      locked = true
      savedScrollY = window.scrollY || 0
      document.documentElement.classList.add('reno-scroll-lock')
      document.body.classList.add('reno-scroll-lock')
      document.addEventListener('touchstart', onTouchStart, { passive: true })
      document.addEventListener('touchmove', onTouchMove, { passive: false })
    } else if (!shouldLock && locked) {
      locked = false
      document.documentElement.classList.remove('reno-scroll-lock')
      document.body.classList.remove('reno-scroll-lock')
      document.removeEventListener('touchstart', onTouchStart)
      document.removeEventListener('touchmove', onTouchMove)
      if (Math.abs((window.scrollY || 0) - savedScrollY) > 2) {
        window.scrollTo(0, savedScrollY)
      }
    }
  }

  const mo = new MutationObserver(syncLock)
  mo.observe(document.body, { childList: true, subtree: true })
  syncLock()
}

installModalScrollLock()
createApp(App).mount('#app')
