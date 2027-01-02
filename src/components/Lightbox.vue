<script setup>
import { ref, shallowRef, computed, watch, onUnmounted, defineAsyncComponent } from 'vue'
import { X, Download, ExternalLink, FileSpreadsheet, FileText, FileCode, Paperclip, ZoomIn, ZoomOut, RotateCw, RotateCcw } from 'lucide-vue-next'
import { fileUrl, downloadUrl, getToken } from '../api.js'

const PdfViewer = defineAsyncComponent(() => import('./PdfViewer.vue'))

const props = defineProps({ image: Object })
defineEmits(['close'])

const loading = ref(false)
const loadProgress = ref(0)
const loadError = ref('')
const pdfBlobUrl = ref('')
const pdfBytes = ref(null)
const sheets = shallowRef([])
const activeSheetIdx = ref(0)
const visibleExcelRows = ref(60)
const textContent = ref('')
const MAX_EXCEL_PARSE_ROWS = 200
const MAX_EXCEL_COLS = 40
const EXCEL_PAGE_STEP = 60

function revokePdfBlob() {
  if (pdfBlobUrl.value) {
    URL.revokeObjectURL(pdfBlobUrl.value)
    pdfBlobUrl.value = ''
  }
  pdfBytes.value = null
}
onUnmounted(revokePdfBlob)

// 图片缩放、拖拽平移与旋转
const imgScale = ref(1)
const imgRotate = ref(0)
const imgX = ref(0)
const imgY = ref(0)
const dragging = ref(false)
let dragStartX = 0
let dragStartY = 0
let originX = 0
let originY = 0

function resetImgTransform() {
  imgScale.value = 1
  imgRotate.value = 0
  imgX.value = 0
  imgY.value = 0
}
function zoomBy(delta) {
  const next = Math.min(5, Math.max(0.25, Math.round((imgScale.value + delta) * 100) / 100))
  imgScale.value = next
  if (next <= 1) {
    imgX.value = 0
    imgY.value = 0
  }
}
function onImgWheel(e) {
  zoomBy(e.deltaY < 0 ? 0.25 : -0.25)
}
function onImgDblClick() {
  if (imgScale.value > 1) resetImgTransform()
  else imgScale.value = 2
}
function onImgPointerDown(e) {
  if (imgScale.value <= 1) return
  dragging.value = true
  dragStartX = e.clientX
  dragStartY = e.clientY
  originX = imgX.value
  originY = imgY.value
  window.addEventListener('pointermove', onImgPointerMove)
  window.addEventListener('pointerup', onImgPointerUp)
}
function onImgPointerMove(e) {
  if (!dragging.value) return
  imgX.value = originX + (e.clientX - dragStartX)
  imgY.value = originY + (e.clientY - dragStartY)
}
function onImgPointerUp() {
  dragging.value = false
  window.removeEventListener('pointermove', onImgPointerMove)
  window.removeEventListener('pointerup', onImgPointerUp)
}

const fileName = computed(() => props.image?.fileName || '附件')
const resolvedUrl = computed(() => fileUrl(props.image?.url || ''))
const resolvedDownloadUrl = computed(() => downloadUrl(props.image?.url || ''))

const fileKind = computed(() => {
  const att = props.image
  if (!att) return 'none'
  const name = (att.fileName || '').toLowerCase()
  const ct = (att.contentType || '').toLowerCase()
  if (ct.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(name)) return 'image'
  if (ct === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  if (/\.(xlsx|xls|csv)$/.test(name) || ct.includes('spreadsheet') || ct.includes('excel')) return 'excel'
  if (/\.(txt|md|json|log)$/.test(name) || ct.startsWith('text/')) return 'text'
  if (/\.(dwg|dxf|rvt|step|stp)$/.test(name)) return 'cad'
  return 'other'
})

function fmtSize(bytes) {
  const b = Number(bytes || 0)
  if (!b) return ''
  if (b < 1024) return b + ' B'
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB'
  return (b / (1024 * 1024)).toFixed(1) + ' MB'
}

function fmtCell(val) {
  if (val === null || val === undefined) return ''
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10)
  }
  return String(val)
}

watch(
  () => props.image,
  async (att) => {
    sheets.value = []
    activeSheetIdx.value = 0
    textContent.value = ''
    loadError.value = ''
    loadProgress.value = 0
    revokePdfBlob()
    resetImgTransform()
    if (!att) return

    const kind = fileKind.value
    const fetchUrl = fileUrl(att.url || '')
    const token = getToken()
    const headers = token && !fetchUrl.includes('/share/public/')
      ? { Authorization: `Bearer ${token}` }
      : {}

    if (kind === 'pdf') {
      loading.value = true
      try {
        const res = await fetch(fetchUrl, { headers })
        if (!res.ok) throw new Error(`读取 PDF 失败 (HTTP ${res.status})`)
        const total = Number(res.headers.get('Content-Length') || att.fileSize || 0)
        let blob
        if (res.body && typeof res.body.getReader === 'function') {
          const reader = res.body.getReader()
          const chunks = []
          let received = 0
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            chunks.push(value)
            received += value.byteLength
            if (total > 0) loadProgress.value = Math.min(99, Math.round((received / total) * 100))
          }
          blob = new Blob(chunks, { type: 'application/pdf' })
          const merged = new Uint8Array(received)
          let offset = 0
          for (const c of chunks) {
            merged.set(c, offset)
            offset += c.byteLength
          }
          pdfBytes.value = merged
        } else {
          const buf = await res.arrayBuffer()
          pdfBytes.value = new Uint8Array(buf)
          blob = new Blob([buf], { type: 'application/pdf' })
        }
        loadProgress.value = 100
        pdfBlobUrl.value = URL.createObjectURL(blob)
      } catch (e) {
        loadError.value = e.message || 'PDF 加载失败，请点击下载到本地查看'
      } finally {
        loading.value = false
      }
    } else if (kind === 'excel') {
      loading.value = true
      visibleExcelRows.value = EXCEL_PAGE_STEP
      try {
        const res = await fetch(fetchUrl, { headers })
        if (!res.ok) throw new Error(`读取文件失败 (HTTP ${res.status})`)
        const buf = await res.arrayBuffer()
        if (!buf || buf.byteLength === 0) {
          throw new Error('文件内容为空')
        }
        // Let the loading indicator paint before synchronous workbook parse
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))
        const XLSX = await import('xlsx')
        const wb = XLSX.read(buf, {
          type: 'array',
          cellDates: true,
          cellFormula: false,
          cellHTML: false,
          cellNF: false,
          cellStyles: false,
          sheetRows: MAX_EXCEL_PARSE_ROWS
        })
        const parsed = wb.SheetNames.map(name => {
          const ws = wb.Sheets[name]
          const refRange = ws && ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : null
          // Guard against phantom empty formatting extending to col XFD (16384)
          if (refRange) {
            const clampedEndRow = Math.min(refRange.e.r, refRange.s.r + MAX_EXCEL_PARSE_ROWS - 1)
            const clampedEndCol = Math.min(refRange.e.c, refRange.s.c + MAX_EXCEL_COLS - 1)
            if (clampedEndRow < refRange.e.r || clampedEndCol < refRange.e.c) {
              ws['!ref'] = XLSX.utils.encode_range({
                s: refRange.s,
                e: { r: clampedEndRow, c: clampedEndCol }
              })
            }
          }
          const rawRows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: false })
          // Compute true last non-empty column so trailing blank cells never bloat the DOM
          let trueMaxCols = 0
          for (const r of rawRows) {
            if (!Array.isArray(r)) continue
            for (let c = Math.min(r.length, MAX_EXCEL_COLS) - 1; c >= trueMaxCols; c--) {
              if (r[c] !== '' && r[c] !== null && r[c] !== undefined) {
                trueMaxCols = c + 1
                break
              }
            }
          }
          const maxCols = Math.min(MAX_EXCEL_COLS, trueMaxCols)
          const rows = rawRows
            .filter(r => Array.isArray(r) && r.slice(0, maxCols).some(v => v !== '' && v !== null && v !== undefined))
            .map(r => {
              const arr = new Array(maxCols)
              for (let c = 0; c < maxCols; c++) {
                arr[c] = fmtCell(r[c])
              }
              return Object.freeze(arr)
            })
          const truncatedCols = Boolean(refRange && (refRange.e.c - refRange.s.c + 1) > MAX_EXCEL_COLS)
          const truncatedRows = Boolean(refRange && (refRange.e.r - refRange.s.r + 1) >= MAX_EXCEL_PARSE_ROWS)
          return Object.freeze({ name, rows: Object.freeze(rows), totalRows: rows.length, maxCols, truncatedCols, truncatedRows })
        })
        sheets.value = Object.freeze(parsed)
        const firstNonEmpty = parsed.findIndex(s => s.rows.length > 0)
        activeSheetIdx.value = firstNonEmpty >= 0 ? firstNonEmpty : 0
      } catch (e) {
        loadError.value = e.message || 'Excel 解析失败，请下载到本地查看'
      } finally {
        loading.value = false
      }
    } else if (kind === 'text') {
      loading.value = true
      try {
        const res = await fetch(fetchUrl, { headers })
        if (!res.ok) throw new Error(`读取失败 (HTTP ${res.status})`)
        textContent.value = await res.text()
      } catch (e) {
        loadError.value = e.message || '文本读取失败'
      } finally {
        loading.value = false
      }
    }
  },
  { immediate: true }
)

const activeSheet = computed(() => sheets.value[activeSheetIdx.value] || null)
const displayedExcelRows = computed(() => {
  const s = activeSheet.value
  return s ? s.rows.slice(0, visibleExcelRows.value) : []
})
watch(activeSheetIdx, () => {
  visibleExcelRows.value = EXCEL_PAGE_STEP
})
</script>

<template>
  <Teleport to="body">
  <!-- 图片灯箱（支持滚轮缩放、拖拽平移、双击放大、旋转） -->
  <div v-if="image && fileKind === 'image'" class="lightbox" style="overflow:hidden; z-index:1200" @click.self="$emit('close')" @wheel.prevent="onImgWheel">
    <button class="lightbox-close" @click="$emit('close')">×</button>
    <img
      :src="resolvedUrl"
      :alt="fileName"
      draggable="false"
      :style="{
        transform: `translate(${imgX}px, ${imgY}px) scale(${imgScale}) rotate(${imgRotate}deg)`,
        transition: dragging ? 'none' : 'transform 0.14s ease-out',
        cursor: imgScale > 1 ? (dragging ? 'grabbing' : 'grab') : 'zoom-in',
        userSelect: 'none'
      }"
      @dblclick.stop="onImgDblClick"
      @pointerdown.prevent="onImgPointerDown"
    />
    <div class="lightbox-cap" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; justify-content:center; background:rgba(15,23,42,0.72); padding:7px 14px; border-radius:999px; backdrop-filter:blur(6px)">
      <span style="max-width:260px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; margin-right:4px">{{ fileName }}</span>
      <button type="button" class="btn btn-sm btn-icon" style="background:rgba(255,255,255,0.16); color:#fff; border:none" title="缩小" @click.stop="zoomBy(-0.25)"><ZoomOut :size="14" /></button>
      <button type="button" class="btn btn-sm num" style="background:rgba(255,255,255,0.16); color:#fff; border:none; min-width:52px" title="重置缩放" @click.stop="resetImgTransform">{{ Math.round(imgScale * 100) }}%</button>
      <button type="button" class="btn btn-sm btn-icon" style="background:rgba(255,255,255,0.16); color:#fff; border:none" title="放大" @click.stop="zoomBy(0.25)"><ZoomIn :size="14" /></button>
      <button type="button" class="btn btn-sm btn-icon" style="background:rgba(255,255,255,0.16); color:#fff; border:none" title="旋转 90°" @click.stop="imgRotate = (imgRotate + 90) % 360"><RotateCw :size="14" /></button>
      <button type="button" class="btn btn-sm btn-icon" style="background:rgba(255,255,255,0.16); color:#fff; border:none" title="重置" @click.stop="resetImgTransform"><RotateCcw :size="14" /></button>
      <a :href="resolvedDownloadUrl" :download="fileName" class="btn btn-sm" style="background:rgba(56,189,248,0.28); color:#fff; border:none; text-decoration:none">
        <Download :size="13" /> 下载
      </a>
    </div>
  </div>

  <!-- 文档 / PDF / Excel / CAD 统一预览弹窗 -->
  <div v-else-if="image" class="modal-mask" style="z-index:1200" @click.self="$emit('close')">
    <div class="modal-box" style="max-width: min(1140px, 95vw); width: 95vw; height: 88vh; display:flex; flex-direction:column">
      <div class="modal-head" style="gap:10px; flex-shrink:0">
        <div style="display:flex; align-items:center; gap:8px; min-width:0; flex:1">
          <FileSpreadsheet v-if="fileKind === 'excel'" :size="18" style="color:#16a34a; flex-shrink:0" />
          <FileText v-else-if="fileKind === 'pdf'" :size="18" style="color:#dc2626; flex-shrink:0" />
          <FileCode v-else-if="fileKind === 'cad'" :size="18" style="color:#7c3aed; flex-shrink:0" />
          <Paperclip v-else :size="18" style="color:#2563eb; flex-shrink:0" />
          <h3 style="margin:0; font-size:15px; word-break:break-all; line-height:1.3">{{ fileName }}</h3>
          <span v-if="image.fileSize" class="badge badge-slate" style="flex-shrink:0">{{ fmtSize(image.fileSize) }}</span>
        </div>
        <div style="display:flex; gap:6px; flex-shrink:0">
          <a :href="(fileKind === 'pdf' && pdfBlobUrl) ? pdfBlobUrl : resolvedUrl" target="_blank" class="btn btn-sm" style="text-decoration:none">
            <ExternalLink :size="13" /> 新窗口
          </a>
          <a :href="resolvedDownloadUrl" :download="fileName" class="btn btn-sm btn-primary" style="text-decoration:none">
            <Download :size="13" /> 下载
          </a>
          <button class="btn btn-sm btn-icon" @click="$emit('close')"><X :size="16" /></button>
        </div>
      </div>

      <div style="flex:1; min-height:0; display:flex; flex-direction:column; overflow:hidden; background:#f8fafc">
        <!-- PDF 预览（同源 Blob URL，绕开 COS 默认域名强制下载，保留直连高速下载） -->
        <template v-if="fileKind === 'pdf'">
          <div v-if="loading" style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; color:var(--text-muted)">
            <div>正在加载 PDF{{ loadProgress > 0 ? `（${loadProgress}%）` : '...' }}</div>
            <div style="width:min(260px, 70vw); height:6px; border-radius:999px; background:#e2e8f0; overflow:hidden">
              <div :style="{ width: `${loadProgress || 12}%`, height: '100%', background: 'var(--primary)', transition: 'width 0.15s ease' }"></div>
            </div>
          </div>
          <div v-else-if="loadError" style="padding:48px; text-align:center">
            <p class="muted" style="margin-bottom:14px">{{ loadError }}</p>
            <a :href="resolvedDownloadUrl" :download="fileName" class="btn btn-primary" style="text-decoration:none">
              <Download :size="15" /> 下载到本地打开
            </a>
          </div>
          <PdfViewer
            v-else-if="pdfBytes"
            :data="pdfBytes"
            :fallback-url="pdfBlobUrl"
          />
        </template>

        <!-- Excel / CSV 在线表格预览 -->
        <template v-else-if="fileKind === 'excel'">
          <div v-if="loading" style="padding:48px; text-align:center; color:var(--text-muted)">正在解析 Excel 表格...</div>
          <div v-else-if="loadError" style="padding:48px; text-align:center">
            <p class="muted" style="margin-bottom:14px">{{ loadError }}</p>
            <a :href="resolvedDownloadUrl" :download="fileName" class="btn btn-primary" style="text-decoration:none">
              <Download :size="15" /> 下载到本地打开
            </a>
          </div>
          <template v-else-if="sheets.length">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 12px; background:#fff; border-bottom:1px solid var(--border); flex-wrap:wrap; flex-shrink:0">
              <div class="chips">
                <button
                  v-for="(sh, idx) in sheets"
                  :key="sh.name"
                  class="chip"
                  :class="{ active: idx === activeSheetIdx }"
                  @click="activeSheetIdx = idx"
                >{{ sh.name }} ({{ sh.totalRows }}行)</button>
              </div>
              <span v-if="activeSheet" class="small muted">
                显示 {{ displayedExcelRows.length }} / {{ activeSheet.totalRows }} 行 × {{ activeSheet.maxCols }} 列{{ (activeSheet.truncatedRows || activeSheet.truncatedCols) ? '（已自动裁剪超大范围，完整请下载）' : '' }}
              </span>
            </div>
            <div v-if="activeSheet && activeSheet.rows.length" class="excel-preview-scroll">
              <table class="excel-preview-table">
                <tbody>
                  <tr
                    v-for="(row, rIdx) in displayedExcelRows"
                    :key="rIdx"
                    :class="{ 'is-head': rIdx === 0 }"
                  >
                    <td class="excel-rn">{{ rIdx + 1 }}</td>
                    <td v-for="(cell, cIdx) in row" :key="cIdx">{{ cell }}</td>
                  </tr>
                </tbody>
              </table>
              <div v-if="displayedExcelRows.length < activeSheet.totalRows" style="padding:12px; text-align:center; background:#f8fafc; border-top:1px solid #e2e8f0">
                <button type="button" class="btn btn-sm" @click="visibleExcelRows += EXCEL_PAGE_STEP">
                  再加载 {{ Math.min(EXCEL_PAGE_STEP, activeSheet.totalRows - displayedExcelRows.length) }} 行（剩余 {{ activeSheet.totalRows - displayedExcelRows.length }} 行）
                </button>
              </div>
            </div>
            <div v-else style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:40px; gap:12px">
              <div class="muted">当前工作表没有可预览的数据（可能为空表或受保护格式）</div>
              <a :href="resolvedDownloadUrl" :download="fileName" class="btn btn-primary" style="text-decoration:none">
                <Download :size="15" /> 下载到本地打开
              </a>
            </div>
          </template>
          <div v-else style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:40px; gap:12px">
            <div class="muted">未识别到工作表内容，请下载到本地使用 Excel 打开</div>
            <a :href="resolvedDownloadUrl" :download="fileName" class="btn btn-primary" style="text-decoration:none">
              <Download :size="15" /> 下载到本地打开
            </a>
          </div>
        </template>

        <!-- TXT / MD / JSON 预览 -->
        <template v-else-if="fileKind === 'text'">
          <div v-if="loading" style="padding:48px; text-align:center; color:var(--text-muted)">正在读取文件内容...</div>
          <div v-else-if="loadError" style="padding:48px; text-align:center" class="muted">{{ loadError }}</div>
          <pre v-else style="flex:1; margin:0; padding:16px; overflow:auto; font-size:13px; line-height:1.55; white-space:pre-wrap; word-break:break-word; background:#fff">{{ textContent }}</pre>
        </template>

        <!-- CAD / Word / 压缩包等不可直览文件：友好下载引导 -->
        <div v-else style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:32px; text-align:center; gap:12px">
          <FileCode v-if="fileKind === 'cad'" :size="56" style="color:#7c3aed" />
          <Paperclip v-else :size="52" style="color:#2563eb" />
          <div style="font-size:16px; font-weight:700; word-break:break-all; max-width:560px">{{ fileName }}</div>
          <div class="small muted" style="max-width:460px">
            <template v-if="fileKind === 'cad'">
              CAD 图纸（.dwg / .dxf）需要专业软件（AutoCAD / CAD 看图王等）打开，请点击下方按钮下载查看。
            </template>
            <template v-else>
              当前文件格式暂不支持浏览器直接在线预览，请下载到本地使用对应软件打开。
            </template>
          </div>
          <div style="display:flex; gap:10px; margin-top:4px">
            <a :href="resolvedDownloadUrl" :download="fileName" class="btn btn-primary" style="text-decoration:none">
              <Download :size="15" /> 下载到本地打开
            </a>
            <a :href="resolvedUrl" target="_blank" class="btn" style="text-decoration:none">
              <ExternalLink :size="15" /> 新窗口打开
            </a>
          </div>
        </div>
      </div>
    </div>
  </div>
  </Teleport>
</template>

<style scoped>
.excel-preview-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  background: #fff;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  contain: content;
}
.excel-preview-table {
  border-collapse: collapse;
  width: max-content;
  min-width: 100%;
  font-size: 12.5px;
  background: #fff;
}
.excel-preview-table tr.is-head {
  background: #f1f5f9;
  font-weight: 600;
}
.excel-preview-table td {
  border: 1px solid #e2e8f0;
  padding: 5px 10px;
  white-space: pre-wrap;
  max-width: 320px;
  vertical-align: top;
  word-break: break-word;
}
.excel-preview-table td.excel-rn {
  padding: 4px 8px;
  color: #94a3b8;
  text-align: right;
  background: #f8fafc;
  min-width: 38px;
  max-width: 56px;
  user-select: none;
}
</style>
