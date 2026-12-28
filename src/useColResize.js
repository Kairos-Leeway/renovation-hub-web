import { ref, watch } from 'vue'

export function useColResize(storageKeyFn) {
  const widths = ref({})
  const hiddenKeys = ref([])

  function hiddenKey() {
    return `${storageKeyFn()}_hidden`
  }

  function load() {
    try {
      const raw = localStorage.getItem(storageKeyFn())
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') {
          widths.value = parsed
        } else {
          widths.value = {}
        }
      } else {
        widths.value = {}
      }
    } catch {
      widths.value = {}
    }
    try {
      const rawH = localStorage.getItem(hiddenKey())
      if (rawH) {
        const parsedH = JSON.parse(rawH)
        hiddenKeys.value = Array.isArray(parsedH) ? parsedH : []
      } else {
        hiddenKeys.value = []
      }
    } catch {
      hiddenKeys.value = []
    }
  }

  function save() {
    try {
      localStorage.setItem(storageKeyFn(), JSON.stringify(widths.value))
    } catch {}
  }

  function saveHidden() {
    try {
      localStorage.setItem(hiddenKey(), JSON.stringify(hiddenKeys.value))
    } catch {}
  }

  load()
  watch(storageKeyFn, () => load())

  function isColVisible(key) {
    return !hiddenKeys.value.includes(key)
  }

  function toggleCol(key) {
    if (hiddenKeys.value.includes(key)) {
      hiddenKeys.value = hiddenKeys.value.filter(k => k !== key)
    } else {
      hiddenKeys.value = [...hiddenKeys.value, key]
    }
    saveHidden()
  }

  function showAllCols() {
    hiddenKeys.value = []
    saveHidden()
  }

  function colStyle(key, defaultMin = 84) {
    const w = widths.value[key]
    if (w && Number.isFinite(Number(w))) {
      const px = Math.max(56, Math.round(Number(w)))
      return {
        width: px + 'px',
        minWidth: px + 'px',
        maxWidth: px + 'px'
      }
    }
    return {
      minWidth: defaultMin + 'px'
    }
  }

  function startResize(event, key, minWidth = 56) {
    event.preventDefault()
    event.stopPropagation()
    const th = event.currentTarget?.parentElement
    const startX = event.clientX
    const startW = th ? th.getBoundingClientRect().width : (widths.value[key] || 120)
    const prevCursor = document.body.style.cursor
    const prevSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    function onMove(ev) {
      const delta = ev.clientX - startX
      const next = Math.max(minWidth, Math.round(startW + delta))
      widths.value = { ...widths.value, [key]: next }
    }

    function onUp() {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.body.style.cursor = prevCursor
      document.body.style.userSelect = prevSelect
      save()
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  function resetWidths() {
    widths.value = {}
    try {
      localStorage.removeItem(storageKeyFn())
    } catch {}
  }

  return { widths, hiddenKeys, isColVisible, toggleCol, showAllCols, colStyle, startResize, resetWidths }
}
