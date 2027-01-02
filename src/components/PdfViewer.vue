<script setup>
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Maximize2, RotateCw } from 'lucide-vue-next'
import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

const props = defineProps({
  data: { type: Object, default: null }, // Uint8Array / ArrayBuffer
  fallbackUrl: { type: String, default: '' }
})

const stageRef = ref(null)
const canvasRef = ref(null)

const loading = ref(false)
const renderError = ref('')
const totalPages = ref(0)
const currentPage = ref(1)
const pageInput = ref('1')
const rotation = ref(0)

// Transform state: scale=1 means "fit stage"
const scale = ref(1)
const renderedScale = ref(1)
const panX = ref(0)
const panY = ref(0)
const fitWidthPx = ref(0)
const fitHeightPx = ref(0)
const isInteracting = ref(false)

const MIN_SCALE = 0.6
const MAX_SCALE = 6.0
const MAX_CANVAS_PIXELS = 12_000_000

let pdfDoc = null
let activeRenderTask = null
let rerenderTimer = null
let resizeObserver = null

// Pointer / touch gesture tracking
const activePointers = new Map()
let lastPinchDist = 0
let lastPinchMid = { x: 0, y: 0 }
let lastSinglePos = { x: 0, y: 0 }
let lastTapTime = 0
let lastTapPos = { x: 0, y: 0 }

const displayPct = computed(() => Math.round(scale.value * 100))

// Recompute exact CSS transform so visual size matches target `scale` regardless of canvas backing size
const visualStyle = computed(() => {
  const renderedWidth = fitWidthPx.value * renderedScale.value
  const visualScale = renderedScale.value > 0 ? scale.value / renderedScale.value : 1
  return {
    width: renderedWidth ? `${renderedWidth}px` : 'auto',
    height: fitHeightPx.value * renderedScale.value ? `${fitHeightPx.value * renderedScale.value}px` : 'auto',
    transform: `translate3d(${panX.value}px, ${panY.value}px, 0) scale(${visualScale})`,
    transformOrigin: 'center center',
    transition: isInteracting.value ? 'none' : 'transform 0.12s ease-out',
    cursor: scale.value > 1.02 ? (isInteracting.value ? 'grabbing' : 'grab') : 'zoom-in',
    willChange: 'transform',
    boxShadow: '0 8px 30px rgba(0, 0, 0, 0.35)',
    background: '#fff',
    borderRadius: '2px',
    display: 'block',
    flexShrink: 0,
    userSelect: 'none',
    touchAction: 'none'
  }
})

function clampScale(s) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(s * 1000) / 1000))
}

function clampPan(x, y, s = scale.value) {
  const stage = stageRef.value
  if (!stage || !fitWidthPx.value || !fitHeightPx.value) return { x, y }
  const sw = stage.clientWidth
  const sh = stage.clientHeight
  const cw = fitWidthPx.value * s
  const ch = fitHeightPx.value * s
  const maxX = Math.max(0, (cw - sw) / 2 + 40)
  const maxY = Math.max(0, (ch - sh) / 2 + 40)
  return {
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y))
  }
}

function zoomAround(clientX, clientY, nextScaleRaw, immediate = false) {
  const stage = stageRef.value
  const oldScale = scale.value
  const nextScale = clampScale(nextScaleRaw)
  if (!stage || oldScale === nextScale) return

  const rect = stage.getBoundingClientRect()
  const dx = clientX - (rect.left + rect.width / 2)
  const dy = clientY - (rect.top + rect.height / 2)
  const ratio = nextScale / oldScale

  const nx = dx - (dx - panX.value) * ratio
  const ny = dy - (dy - panY.value) * ratio
  const clamped = clampPan(nx, ny, nextScale)

  scale.value = nextScale
  if (nextScale <= 1.02) {
    panX.value = 0
    panY.value = 0
  } else {
    panX.value = clamped.x
    panY.value = clamped.y
  }

  scheduleCrispRerender(immediate ? 0 : 180)
}

function zoomBy(factor) {
  const stage = stageRef.value
  if (!stage) return
  const rect = stage.getBoundingClientRect()
  zoomAround(rect.left + rect.width / 2, rect.top + rect.height / 2, scale.value * factor, true)
}

function resetFit() {
  scale.value = 1
  panX.value = 0
  panY.value = 0
  scheduleCrispRerender(0)
}

function rotatePage() {
  rotation.value = (rotation.value + 90) % 360
  scale.value = 1
  panX.value = 0
  panY.value = 0
  renderCurrentPage(true)
}

function goPage(num) {
  const target = Math.min(totalPages.value || 1, Math.max(1, Number(num) || 1))
  if (target === currentPage.value) {
    pageInput.value = String(target)
    return
  }
  currentPage.value = target
  pageInput.value = String(target)
  scale.value = 1
  panX.value = 0
  panY.value = 0
  renderCurrentPage(true)
}

function onPageInputSubmit() {
  goPage(pageInput.value)
}

function scheduleCrispRerender(delay = 180) {
  clearTimeout(rerenderTimer)
  rerenderTimer = setTimeout(() => {
    renderCurrentPage(false)
  }, delay)
}

async function renderCurrentPage(recomputeFit = false) {
  if (!pdfDoc || !stageRef.value || !canvasRef.value) return
  const stage = stageRef.value
  const sw = Math.max(240, stage.clientWidth - 20)
  const sh = Math.max(240, stage.clientHeight - 20)

  if (activeRenderTask) {
    try { activeRenderTask.cancel() } catch {}
    activeRenderTask = null
  }

  try {
    const page = await pdfDoc.getPage(currentPage.value)
    const baseVp = page.getViewport({ scale: 1, rotation: rotation.value })

    if (recomputeFit || !fitWidthPx.value || !fitHeightPx.value) {
      const fitScale = Math.min(sw / baseVp.width, sh / baseVp.height)
      fitWidthPx.value = Math.max(1, baseVp.width * fitScale)
      fitHeightPx.value = Math.max(1, baseVp.height * fitScale)
    }

    const fitScale = fitWidthPx.value / baseVp.width
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
    let targetRenderScale = scale.value
    let pixelWidth = baseVp.width * fitScale * targetRenderScale * dpr
    let pixelHeight = baseVp.height * fitScale * targetRenderScale * dpr

    // Safety cap for mobile/iOS canvas memory limit
    if (pixelWidth * pixelHeight > MAX_CANVAS_PIXELS) {
      const factor = Math.sqrt(MAX_CANVAS_PIXELS / (pixelWidth * pixelHeight))
      targetRenderScale = Math.max(0.5, targetRenderScale * factor)
    }

    const finalScale = fitScale * targetRenderScale * dpr
    const viewport = page.getViewport({ scale: finalScale, rotation: rotation.value })
    const canvas = canvasRef.value
    const ctx = canvas.getContext('2d', { alpha: false })
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // Use renderedScale = targetRenderScale so CSS visual size still equals scale.value
    // While maintaining accurate aspect ratio:
    const task = page.render({ canvasContext: ctx, viewport })
    activeRenderTask = task
    await task.promise
    if (activeRenderTask === task) {
      activeRenderTask = null
      renderedScale.value = targetRenderScale
    }
  } catch (err) {
    if (err?.name === 'RenderingCancelledException') return
    console.error('PDF render error:', err)
    renderError.value = err?.message || 'PDF 页面渲染失败，请点击下载打开'
  }
}

async function loadDocument() {
  loading.value = true
  renderError.value = ''
  if (pdfDoc) {
    try { await pdfDoc.destroy() } catch {}
    pdfDoc = null
  }
  totalPages.value = 0
  currentPage.value = 1
  pageInput.value = '1'
  rotation.value = 0
  scale.value = 1
  renderedScale.value = 1
  panX.value = 0
  panY.value = 0
  fitWidthPx.value = 0
  fitHeightPx.value = 0

  if (!props.data) {
    loading.value = false
    return
  }

  try {
    // Copy buffer so pdf.js worker transfer doesn't detach caller's array
    const bytes = props.data instanceof Uint8Array
      ? props.data.slice()
      : new Uint8Array(props.data.slice(0))
    const loadingTask = pdfjsLib.getDocument({ data: bytes })
    pdfDoc = await loadingTask.promise
    totalPages.value = pdfDoc.numPages || 1
    loading.value = false
    await nextTick()
    await renderCurrentPage(true)
  } catch (err) {
    console.error('PDF load error:', err)
    renderError.value = err?.message || 'PDF 解析失败，请点击下载查看'
    loading.value = false
  }
}

// ---------------- Unified Touch + Mouse Gestures ----------------
function onTouchStart(e) {
  isInteracting.value = true
  if (e.touches.length === 1) {
    lastSinglePos = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    const now = Date.now()
    const dt = now - lastTapTime
    const dist = Math.hypot(lastSinglePos.x - lastTapPos.x, lastSinglePos.y - lastTapPos.y)
    if (dt > 40 && dt < 300 && dist < 28) {
      // Double tap toggle fit <-> 2.2x
      zoomAround(lastSinglePos.x, lastSinglePos.y, scale.value > 1.35 ? 1 : 2.2, true)
      lastTapTime = 0
    } else {
      lastTapTime = now
      lastTapPos = { ...lastSinglePos }
    }
  } else if (e.touches.length === 2) {
    const [a, b] = [e.touches[0], e.touches[1]]
    lastPinchDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    lastPinchMid = { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }
  }
}

function onTouchMove(e) {
  if (e.cancelable) e.preventDefault()
  if (e.touches.length === 1) {
    const nx = e.touches[0].clientX
    const ny = e.touches[0].clientY
    const dx = nx - lastSinglePos.x
    const dy = ny - lastSinglePos.y
    lastSinglePos = { x: nx, y: ny }
    if (scale.value > 1.02) {
      const clamped = clampPan(panX.value + dx, panY.value + dy)
      panX.value = clamped.x
      panY.value = clamped.y
    }
  } else if (e.touches.length === 2) {
    const [a, b] = [e.touches[0], e.touches[1]]
    const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    const mid = { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }
    if (lastPinchDist > 10) {
      const factor = dist / lastPinchDist
      const dmx = mid.x - lastPinchMid.x
      const dmy = mid.y - lastPinchMid.y
      panX.value += dmx
      panY.value += dmy
      zoomAround(mid.x, mid.y, scale.value * factor, false)
    }
    lastPinchDist = dist
    lastPinchMid = mid
  }
}

function onTouchEnd(e) {
  if (e.touches.length === 0) {
    isInteracting.value = false
    lastPinchDist = 0
    scheduleCrispRerender(120)
  } else if (e.touches.length === 1) {
    lastSinglePos = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    lastPinchDist = 0
  }
}

function onPointerDown(e) {
  if (e.pointerType === 'touch') return // handled by touch events for rock-solid pinch
  if (e.button !== 0) return
  isInteracting.value = true
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  e.currentTarget.setPointerCapture?.(e.pointerId)
}

function onPointerMove(e) {
  if (e.pointerType === 'touch' || !activePointers.has(e.pointerId)) return
  const prev = activePointers.get(e.pointerId)
  const dx = e.clientX - prev.x
  const dy = e.clientY - prev.y
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (scale.value > 1.02 || Math.abs(panX.value) > 0 || Math.abs(panY.value) > 0) {
    const clamped = clampPan(panX.value + dx, panY.value + dy)
    panX.value = clamped.x
    panY.value = clamped.y
  }
}

function onPointerUp(e) {
  if (e.pointerType === 'touch') return
  activePointers.delete(e.pointerId)
  if (activePointers.size === 0) isInteracting.value = false
}

function onWheel(e) {
  e.preventDefault()
  const step = e.ctrlKey ? 0.08 : 0.14
  const factor = e.deltaY < 0 ? (1 + step) : (1 / (1 + step))
  zoomAround(e.clientX, e.clientY, scale.value * factor, false)
}

function onDblClick(e) {
  zoomAround(e.clientX, e.clientY, scale.value > 1.35 ? 1 : 2.2, true)
}

function onKeyDown(e) {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') goPage(currentPage.value - 1)
  else if (e.key === 'ArrowRight' || e.key === 'PageDown') goPage(currentPage.value + 1)
  else if (e.key === '+' || e.key === '=') zoomBy(1.25)
  else if (e.key === '-') zoomBy(0.8)
  else if (e.key === '0') resetFit()
}

watch(() => props.data, loadDocument, { immediate: true })

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  if (stageRef.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (pdfDoc && !isInteracting.value) {
        renderCurrentPage(true)
      }
    })
    resizeObserver.observe(stageRef.value)
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown)
  clearTimeout(rerenderTimer)
  if (resizeObserver) resizeObserver.disconnect()
  if (activeRenderTask) {
    try { activeRenderTask.cancel() } catch {}
  }
  if (pdfDoc) {
    try { pdfDoc.destroy() } catch {}
  }
})
</script>

<template>
  <div class="pdf-viewer-wrap">
    <div v-if="loading" class="pdf-state">正在解析 PDF 页面...</div>
    <div v-else-if="renderError" class="pdf-state">{{ renderError }}</div>
    <template v-else>
      <div
        ref="stageRef"
        class="pdf-stage"
        @touchstart="onTouchStart"
        @touchmove="onTouchMove"
        @touchend="onTouchEnd"
        @touchcancel="onTouchEnd"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @wheel="onWheel"
        @dblclick="onDblClick"
      >
        <canvas ref="canvasRef" :style="visualStyle"></canvas>
      </div>

      <div class="pdf-toolbar">
        <div class="pdf-tb-group" v-if="totalPages > 1">
          <button type="button" class="pdf-tb-btn" :disabled="currentPage <= 1" title="上一页" @click="goPage(currentPage - 1)">
            <ChevronLeft :size="16" />
          </button>
          <form class="pdf-page-jump" @submit.prevent="onPageInputSubmit">
            <input
              v-model="pageInput"
              type="text"
              inputmode="numeric"
              class="pdf-page-input num"
              aria-label="页码"
              @blur="onPageInputSubmit"
            />
            <span class="pdf-page-total num">/ {{ totalPages }}</span>
          </form>
          <button type="button" class="pdf-tb-btn" :disabled="currentPage >= totalPages" title="下一页" @click="goPage(currentPage + 1)">
            <ChevronRight :size="16" />
          </button>
        </div>
        <div v-else class="pdf-page-total num" style="padding:0 6px">1 / 1</div>

        <div class="pdf-tb-sep"></div>

        <div class="pdf-tb-group">
          <button type="button" class="pdf-tb-btn" title="缩小" @click="zoomBy(0.8)">
            <ZoomOut :size="16" />
          </button>
          <button type="button" class="pdf-tb-pct num" title="重置为适合屏幕" @click="resetFit">
            {{ displayPct }}%
          </button>
          <button type="button" class="pdf-tb-btn" title="放大" @click="zoomBy(1.25)">
            <ZoomIn :size="16" />
          </button>
          <button type="button" class="pdf-tb-btn" title="适合屏幕" @click="resetFit">
            <Maximize2 :size="15" />
          </button>
          <button type="button" class="pdf-tb-btn" title="旋转 90°" @click="rotatePage">
            <RotateCw :size="15" />
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.pdf-viewer-wrap {
  flex: 1;
  min-height: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  position: relative;
  background: #3f4650;
  overflow: hidden;
}
.pdf-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #e2e8f0;
  padding: 24px;
  font-size: 14px;
}
.pdf-stage {
  flex: 1;
  min-height: 0;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  position: relative;
}
.pdf-toolbar {
  position: absolute;
  left: 50%;
  bottom: max(12px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.84);
  backdrop-filter: blur(10px);
  color: #f8fafc;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.32);
  max-width: calc(100% - 16px);
  overflow-x: auto;
  scrollbar-width: none;
  z-index: 5;
}
.pdf-toolbar::-webkit-scrollbar {
  display: none;
}
.pdf-tb-group {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}
.pdf-tb-sep {
  width: 1px;
  height: 18px;
  background: rgba(255, 255, 255, 0.2);
  flex-shrink: 0;
}
.pdf-tb-btn {
  width: 34px;
  height: 34px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: #f8fafc;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.15s;
}
.pdf-tb-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.16);
}
.pdf-tb-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.pdf-tb-pct {
  min-width: 52px;
  height: 32px;
  padding: 0 6px;
  border: none;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.12);
  color: #f8fafc;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.pdf-tb-pct:hover {
  background: rgba(255, 255, 255, 0.22);
}
.pdf-page-jump {
  display: flex;
  align-items: center;
  gap: 4px;
}
.pdf-page-input {
  width: 38px;
  height: 28px;
  padding: 0 4px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  text-align: center;
  font-size: 13px;
  outline: none;
}
.pdf-page-total {
  font-size: 12.5px;
  color: #cbd5e1;
  white-space: nowrap;
}
@media (max-width: 640px) {
  .pdf-toolbar {
    padding: 5px 8px;
    gap: 4px;
  }
  .pdf-tb-btn {
    width: 36px;
    height: 36px;
  }
  .pdf-page-input {
    font-size: 16px;
    width: 42px;
    height: 32px;
  }
}
</style>
