<script setup>
import { ref, computed } from 'vue'
import { Plus, Search, Pencil, Trash2, Image as ImageIcon, Settings2, FileSpreadsheet, FileText, FileCode, Paperclip, ExternalLink, Maximize2, Minimize2, Pin, LayoutGrid, List } from 'lucide-vue-next'
import { fmtMoney, fmtDiff, fileUrl } from '../api.js'
import { getAllTemplateColumns, getColRawValue, resolveCellHref, formatLinkLabel, parseExtra, formatExtraValue, statusBadgeClass, sortRecentFirst } from '../templateUtils.js'
import { useColResize } from '../useColResize.js'
import ColSettingsPopover from './ColSettingsPopover.vue'
import ItemDetailModal from './ItemDetailModal.vue'
import ItemCollabBar from './ItemCollabBar.vue'

const props = defineProps({
  groupCode: { type: String, default: 'EXT_COST' },
  groupName: { type: String, default: '合同与增项' },
  items: { type: Array, default: () => [] },
  categories: { type: Array, default: () => [] },
  template: { type: Object, default: null },
  highlightId: { type: Number, default: null }
})
const emit = defineEmits(['add', 'edit', 'delete', 'preview', 'manage-cats', 'quick-price', 'collab', 'clear-collab', 'approve-accept', 'reject-accept', 'pin'])

const customCols = computed(() => getAllTemplateColumns(props.template))
const customColKeys = computed(() => new Set(customCols.value.map(c => c.key)))
const showMoreInfo = computed(() => props.template?.config?.showMoreInfo === true)
const showSpecs = computed(() => props.template?.config?.showSpecs === true)
const showAttachCol = computed(() => props.template?.config?.showAttachments !== false)
const showStatusCol = computed(() => props.template?.config?.showStatus !== false && !customColKeys.value.has('status'))
const { hiddenKeys, isColVisible, toggleCol, showAllCols, colStyle, startResize, resetWidths } = useColResize(() => `reno_col_widths_${props.groupCode}`)
const availableCols = computed(() => {
  const list = [
    { key: 'category', label: '分组' },
    { key: 'location', label: '阶段／区域' },
    { key: 'name', label: '项目名称' }
  ]
  if (showAttachCol.value) list.push({ key: 'attachments', label: '附件' })
  list.push(
    { key: 'quantity', label: '数量' },
    { key: 'unitPrice', label: '预算单价' },
    { key: 'paidAmount', label: '已付金额' },
    { key: 'effectiveTotal', label: '计入总价' },
    { key: 'diffAmount', label: '差额 / 待付' }
  )
  if (showMoreInfo.value) {
    for (const c of [
      { key: 'model', label: '型号／规格' },
      { key: 'vendorNote', label: '渠道说明' },
      { key: 'sourceUrl', label: '商品链接' },
      { key: 'remark', label: '备注' }
    ]) {
      if (!customColKeys.value.has(c.key)) list.push(c)
    }
  }
  if (showSpecs.value) {
    for (const c of [
      { key: 'bodySize', label: '机身尺寸' },
      { key: 'cutoutSize', label: '开孔／预留' },
      { key: 'powerWaterGas', label: '水电气源' },
      { key: 'plumbingPos', label: '给排水接口' }
    ]) {
      if (!customColKeys.value.has(c.key)) list.push(c)
    }
  }
  for (const col of customCols.value) {
    list.push({ key: 'c_' + col.key, label: col.label })
  }
  if (showStatusCol.value) list.push({ key: 'status', label: '状态' })
  return list
})
const totalColSpan = computed(() => 1 + availableCols.value.filter(c => isColVisible(c.key)).length)
function cellVal(it, col) {
  return formatExtraValue(col, getColRawValue(col, it), it)
}

const catOptions = computed(() => {
  const fromDb = props.categories.filter(c => c.itemGroup === props.groupCode).map(c => c.name)
  const fromItems = props.items.map(i => i.category)
  return ['全部', ...Array.from(new Set([...fromDb, ...fromItems]))]
})

const collabFilter = ref('ALL') // ALL | PENDING | PINNED | APPROVED
const detailItemId = ref(null)
const detailItem = computed(() => (detailItemId.value ? props.items.find(x => x.id === detailItemId.value) || null : null))
function onRowClick(e, it) {
  if (quickEditId.value != null) return
  if (e.target.closest('button, a, input, select, textarea, .col-resize-handle, .quick-edit-cell')) return
  detailItemId.value = it.id
}
const pendingAcceptCount = computed(() => props.items.filter(i => String(i.acceptState || '').toUpperCase() === 'PENDING').length)
const pinnedCount = computed(() => props.items.filter(i => i.isPinned).length)
const approvedCount = computed(() => props.items.filter(i => String(i.acceptState || '').toUpperCase() === 'APPROVED').length)
function getHref(col, rawVal) {
  return resolveCellHref(col, rawVal)
}

const viewModeKey = computed(() => `reno_view_mode_${props.groupCode}`)
const savedMode = (() => {
  try {
    const v = localStorage.getItem(`reno_view_mode_${props.groupCode}`)
    return v === 'table' || v === 'card' ? v : null
  } catch {
    return null
  }
})()
const viewMode = ref(savedMode || 'card')
function setViewMode(mode) {
  viewMode.value = mode
  if (mode === 'card') isFullscreen.value = false
  try {
    localStorage.setItem(viewModeKey.value, mode)
  } catch {}
}

function hasExtraForItem(it) {
  const ex = parseExtra(it.extraJson)
  return customCols.value.some(c => {
    if (c.type === 'formula') return Boolean(c.formula)
    return ex[c.key] !== undefined && ex[c.key] !== null && String(ex[c.key]).trim() !== ''
  })
}

const isFullscreen = ref(false)
const activeCat = ref('全部')
const keyword = ref('')
const quickEditId = ref(null)
const quickEditField = ref('unitPrice')
const quickEditVal = ref('')

const filtered = computed(() => {
  const list = props.items.filter(it => {
    if (activeCat.value !== '全部' && it.category !== activeCat.value) return false
    if (collabFilter.value === 'PENDING' && String(it.acceptState || '').toUpperCase() !== 'PENDING') return false
    if (collabFilter.value === 'PINNED' && !it.isPinned) return false
    if (collabFilter.value === 'APPROVED' && String(it.acceptState || '').toUpperCase() !== 'APPROVED') return false
    if (keyword.value.trim()) {
      const kw = keyword.value.trim().toLowerCase()
      return [it.name, it.model, it.location, it.remark, it.vendorNote].some(v => (v || '').toLowerCase().includes(kw))
    }
    return true
  })
  return sortRecentFirst(list, 0)
})

const totalEffective = computed(() => filtered.value.reduce((s, it) => s + Number(it.effectiveTotal || 0), 0))
const totalPaid = computed(() => filtered.value.reduce((s, it) => s + Number(it.paidAmount || 0), 0))

function statusBadge(st) {
  if (['已签约', '已结清', '已安装'].includes(st)) return 'badge-green'
  if (['待发生', '待报价', '待询价'].includes(st)) return 'badge-amber'
  return 'badge-blue'
}

function attType(att) {
  const name = (att?.fileName || '').toLowerCase()
  const ct = (att?.contentType || '').toLowerCase()
  if (ct.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(name)) return 'image'
  if (name.endsWith('.pdf') || ct === 'application/pdf') return 'pdf'
  if (/\.(xlsx?|csv)$/.test(name)) return 'excel'
  if (/\.(dwg|dxf)$/.test(name)) return 'cad'
  return 'other'
}

function startQuickEdit(it, field) {
  quickEditId.value = it.id
  quickEditField.value = field
  quickEditVal.value = it[field] ?? ''
}

function commitQuickEdit(it) {
  if (quickEditId.value !== it.id) return
  const raw = String(quickEditVal.value).trim()
  const num = raw === '' ? null : Number(raw)
  quickEditId.value = null
  if (raw !== '' && Number.isNaN(num)) return
  emit('quick-price', it, quickEditField.value, num)
}
</script>

<template>
  <div class="page-fill">
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ groupName }}</h1>
        <p class="page-desc">
          当前合计 <strong class="num">¥ {{ fmtMoney(totalEffective) }}</strong> · 已付 <strong class="num">¥ {{ fmtMoney(totalPaid) }}</strong>（分段付款未结清不影响总价）· 点价格可直接改，点行看详情
        </p>
      </div>
      <div class="head-actions">
        <button class="btn" :class="{ 'btn-primary': viewMode === 'card' }" @click="setViewMode('card')">
          <LayoutGrid :size="15" /> 卡片
        </button>
        <button class="btn" :class="{ 'btn-primary': viewMode === 'table' }" @click="setViewMode('table')">
          <List :size="15" /> 表格
        </button>
        <button v-if="viewMode === 'table'" class="btn" :title="isFullscreen ? '退出全屏' : '表格全屏查看'" @click="isFullscreen = !isFullscreen">
          <component :is="isFullscreen ? Minimize2 : Maximize2" :size="15" /> {{ isFullscreen ? '退出' : '全屏' }}
        </button>
        <button class="btn" @click="$emit('manage-cats', groupCode)">
          <Settings2 :size="15" /> 管理子分类
        </button>
        <button class="btn btn-primary" @click="$emit('add', groupCode)">
          <Plus :size="15" /> 新增项目
        </button>
      </div>
    </div>

    <div class="toolbar">
      <div class="search-box">
        <Search :size="15" class="search-icon" />
        <input v-model="keyword" placeholder="搜索 踢脚线 / 石膏线 / 阁楼 / 水电增项..." />
      </div>
      <div class="chips">
        <button
          v-for="c in catOptions"
          :key="c"
          class="chip"
          :class="{ active: activeCat === c }"
          @click="activeCat = c"
        >{{ c }}</button>
      </div>
    </div>

    <div class="chips" style="margin-bottom:4px; flex-shrink:0">
      <span class="small muted" style="align-self:center; margin-right:2px">协作：</span>
      <button class="chip" :class="{ active: collabFilter === 'ALL' }" @click="collabFilter = 'ALL'">全部</button>
      <button
        class="chip"
        :class="{ active: collabFilter === 'PENDING' }"
        :style="pendingAcceptCount > 0 && collabFilter !== 'PENDING' ? 'border-color:#f59e0b; background:#fffbeb; color:#b45309; font-weight:700' : ''"
        @click="collabFilter = 'PENDING'"
      >待验收审批 ({{ pendingAcceptCount }})</button>
      <button class="chip" :class="{ active: collabFilter === 'PINNED' }" @click="collabFilter = 'PINNED'">已置顶 ({{ pinnedCount }})</button>
      <button class="chip" :class="{ active: collabFilter === 'APPROVED' }" @click="collabFilter = 'APPROVED'">已验收 ({{ approvedCount }})</button>
    </div>

    <!-- Card View -->
    <div v-if="viewMode === 'card'" class="scroll-region">
      <div v-if="!filtered.length" class="card card-pad td-center muted" style="padding: 40px">
        没有匹配的费用项
      </div>
      <div v-else class="device-grid" style="grid-template-columns:repeat(auto-fill, minmax(340px, 1fr)); gap:14px">
        <div
          v-for="it in filtered"
          :key="it.id"
          :data-item-id="it.id"
          class="device-card row-clickable"
          :class="{ 'card-pinned': it.isPinned, 'card-accept-pending': it.acceptState === 'PENDING', 'card-accept-approved': it.acceptState === 'APPROVED', 'locate-highlight': highlightId === it.id }"
          style="padding:18px; gap:12px"
          @click="onRowClick($event, it)"
        >
          <div class="device-card-head">
            <div style="min-width:0; flex:1">
              <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:4px">
                <span v-if="it.isPinned" class="pin-badge"><Pin :size="10" /> 已置顶</span>
                <span class="badge badge-slate">{{ it.category }}</span>
                <span v-if="it.location" class="badge badge-blue">{{ it.location }}</span>
                <span v-if="it.status" :class="statusBadgeClass(it.status)">{{ it.status }}</span>
              </div>
              <div class="device-name" style="font-size:15.5px; line-height:1.4">{{ it.name }}</div>
              <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:4px; align-items:center">
                <span v-if="it.model" class="small muted" style="background:var(--surface-alt); padding:2px 7px; border-radius:5px">{{ it.model }}</span>
                <span class="small bold" style="color:var(--primary)">数量：{{ it.quantity ?? 1 }} {{ it.unit || '项' }}</span>
              </div>
            </div>
            <div class="device-card-head-right">
              <div class="device-price num" style="cursor:pointer; text-align:right" title="点击快速修改单价" @click.stop="startQuickEdit(it, 'unitPrice')">
                <input
                  v-if="quickEditId === it.id && quickEditField === 'unitPrice'"
                  v-model="quickEditVal"
                  type="number"
                  step="0.01"
                  autofocus
                  style="width:94px; text-align:right; padding:3px 6px; border:1px solid var(--primary); border-radius:6px; font-size:15px"
                  @keyup.enter="commitQuickEdit(it)"
                  @keyup.esc="quickEditId = null"
                  @blur="commitQuickEdit(it)"
                  @click.stop
                />
                <template v-else>
                  <span style="border-bottom:1px dashed var(--border-strong)">
                    {{ it.unitPrice != null || it.paidAmount != null ? '¥' + fmtMoney(it.effectiveTotal) : '填价格' }}
                  </span>
                </template>
              </div>
              <button
                type="button"
                class="pin-icon-btn"
                :class="{ 'is-pinned': it.isPinned }"
                :title="it.isPinned ? '取消置顶' : '置顶'"
                :aria-label="it.isPinned ? '取消置顶' : '置顶'"
                @click.stop="$emit('pin', it, !it.isPinned)"
              >
                <Pin :size="13" />
              </button>
            </div>
          </div>

          <!-- 金额明细条（点击实付可快捷填写） -->
          <div class="spec-list" style="background:var(--surface-alt); padding:8px 12px; border-radius:8px; border:1px solid var(--border); display:flex; flex-wrap:wrap; gap:14px; align-items:center">
            <span class="small muted">预算 <strong class="num" style="color:var(--text)">{{ it.unitPrice != null ? '¥' + fmtMoney(it.budgetTotal) : '—' }}</strong></span>
            <span class="small quick-edit-cell" style="cursor:pointer; color:#059669" title="点击直接填写最终实付" @click.stop="startQuickEdit(it, 'paidAmount')">
              已付
              <input
                v-if="quickEditId === it.id && quickEditField === 'paidAmount'"
                v-model="quickEditVal"
                type="number"
                step="0.01"
                autofocus
                style="width:82px; text-align:right; padding:1px 5px; border:1px solid var(--primary); border-radius:5px; font-size:12px"
                @keyup.enter="commitQuickEdit(it)"
                @keyup.esc="quickEditId = null"
                @blur="commitQuickEdit(it)"
                @click.stop
              />
              <strong v-else class="num" style="border-bottom:1px dashed #6ee7b7">{{ it.paidAmount != null ? '¥' + fmtMoney(it.paidAmount) : '填实付' }}</strong>
            </span>
            <span v-if="it.diffAmount != null" class="small num" :class="it.diffAmount > 0 ? 'diff-pos' : (it.diffAmount < 0 ? 'diff-neg' : 'muted')">
              差额 {{ it.diffAmount === 0 ? '0' : fmtDiff(it.diffAmount) }}
            </span>
            <span v-else-if="Number(it.budgetTotal || 0) > Number(it.paidAmount || 0)" class="small num" style="color:#d97706">
              待付 ¥{{ fmtMoney(Number(it.budgetTotal) - Number(it.paidAmount || 0)) }}
            </span>
          </div>

          <div v-if="it.bodySize || it.cutoutSize || it.powerWaterGas || it.plumbingPos || hasExtraForItem(it)" class="spec-list">
            <div v-if="it.bodySize" class="spec-row"><span class="spec-k">机身尺寸</span><span class="spec-v">{{ it.bodySize }}</span></div>
            <div v-if="it.cutoutSize" class="spec-row"><span class="spec-k">开孔预留</span><span class="spec-v bold">{{ it.cutoutSize }}</span></div>
            <div v-if="it.powerWaterGas" class="spec-row"><span class="spec-k">水电气源</span><span class="spec-v">{{ it.powerWaterGas }}</span></div>
            <div v-if="it.plumbingPos" class="spec-row"><span class="spec-k">接口位置</span><span class="spec-v">{{ it.plumbingPos }}</span></div>
            <template v-for="col in customCols" :key="col.key">
              <div v-if="col.type === 'formula' ? Boolean(col.formula) : (parseExtra(it.extraJson)[col.key] !== undefined && String(parseExtra(it.extraJson)[col.key]).trim() !== '')" class="spec-row">
                <span class="spec-k">{{ col.label }}</span>
                <span class="spec-v" :class="{ num: col.type === 'money' || col.type === 'number' || col.type === 'formula', bold: col.type === 'formula' }">
                  <a v-if="getHref(col, getColRawValue(col, it))" :href="getHref(col, getColRawValue(col, it))" target="_blank" rel="noopener noreferrer" class="cell-link">
                    <ExternalLink :size="12" /> {{ formatLinkLabel(getHref(col, getColRawValue(col, it))) }}
                  </a>
                  <template v-else>{{ cellVal(it, col) }}</template>
                </span>
              </div>
            </template>
          </div>

          <div v-if="it.vendorNote || it.remark" class="small muted" style="line-height:1.5">
            <div v-if="it.vendorNote">渠道：{{ it.vendorNote }}</div>
            <div v-if="it.remark">{{ it.remark }}</div>
          </div>

          <div v-if="it.attachments && it.attachments.length" style="display:flex; flex-direction:column; gap:5px">
            <button
              v-for="att in it.attachments"
              :key="att.id"
              type="button"
              class="btn btn-sm"
              style="justify-content:flex-start; text-align:left; height:auto; padding:5px 9px; font-size:12px; word-break:break-all; white-space:normal"
              @click="$emit('preview', att)"
            >
              <FileSpreadsheet v-if="attType(att) === 'excel'" :size="14" style="color:#16a34a; flex-shrink:0" />
              <FileText v-else-if="attType(att) === 'pdf'" :size="14" style="color:#dc2626; flex-shrink:0" />
              <FileCode v-else-if="attType(att) === 'cad'" :size="14" style="color:#7c3aed; flex-shrink:0" />
              <ImageIcon v-else-if="attType(att) === 'image'" :size="14" style="color:#0284c7; flex-shrink:0" />
              <Paperclip v-else :size="14" style="color:#64748b; flex-shrink:0" />
              <span>{{ att.fileName }}</span>
            </button>
          </div>

          <div class="device-card-foot">
            <div>
              <a v-if="it.sourceUrl" :href="it.sourceUrl" target="_blank" rel="noopener noreferrer" class="small" style="color:var(--primary); display:inline-flex; align-items:center; gap:3px; text-decoration:none">
                <ExternalLink :size="12" /> 官方链接
              </a>
            </div>
            <div style="display:flex; gap:6px">
              <button class="btn btn-sm" @click="$emit('edit', it)"><Pencil :size="13" /> 编辑／传图</button>
              <button class="btn btn-sm btn-icon btn-danger" @click="$emit('delete', it)"><Trash2 :size="13" /></button>
            </div>
          </div>

          <div class="ack-bar" @click.stop>
            <ItemCollabBar
              :item="it"
              mode="owner"
              @toggle="(item, k, chk) => $emit('collab', item, k, chk)"
              @clear="item => $emit('clear-collab', item)"
              @approve-accept="item => $emit('approve-accept', item)"
              @reject-accept="item => $emit('reject-accept', item)"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Table View -->
    <div v-else class="card table-card-fill" :class="{ 'table-fullscreen': isFullscreen }">
      <div v-if="isFullscreen" class="table-fs-bar">
        <span>{{ groupName }}（{{ filtered.length }} 项）</span>
        <button type="button" class="btn btn-sm" style="background:rgba(255,255,255,0.16); color:#fff; border-color:rgba(255,255,255,0.25)" @click="isFullscreen = false">
          <Minimize2 :size="13" /> 退出全屏
        </button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th v-if="isColVisible('category')" :style="colStyle('category', 96)">分组<span class="col-resize-handle" @pointerdown="startResize($event, 'category')" /></th>
              <th v-if="isColVisible('location')" :style="colStyle('location', 96)">阶段／区域<span class="col-resize-handle" @pointerdown="startResize($event, 'location')" /></th>
              <th v-if="isColVisible('name')" :style="colStyle('name', 170)">项目名称<span class="col-resize-handle" @pointerdown="startResize($event, 'name')" /></th>
              <th v-if="showAttachCol && isColVisible('attachments')" class="td-center" :style="colStyle('attachments', 150)">附件<span class="col-resize-handle" @pointerdown="startResize($event, 'attachments')" /></th>
              <th v-if="isColVisible('quantity')" class="td-right" :style="colStyle('quantity', 80)">数量<span class="col-resize-handle" @pointerdown="startResize($event, 'quantity')" /></th>
              <th v-if="isColVisible('unitPrice')" class="td-right" :style="colStyle('unitPrice', 100)">预算单价<span class="col-resize-handle" @pointerdown="startResize($event, 'unitPrice')" /></th>
              <th v-if="isColVisible('paidAmount')" class="td-right" :style="colStyle('paidAmount', 100)">已付金额<span class="col-resize-handle" @pointerdown="startResize($event, 'paidAmount')" /></th>
              <th v-if="isColVisible('effectiveTotal')" class="td-right" :style="colStyle('effectiveTotal', 100)">计入总价<span class="col-resize-handle" @pointerdown="startResize($event, 'effectiveTotal')" /></th>
              <th v-if="isColVisible('diffAmount')" class="td-right" :style="colStyle('diffAmount', 100)">差额 / 待付<span class="col-resize-handle" @pointerdown="startResize($event, 'diffAmount')" /></th>
              <th v-if="showMoreInfo && !customColKeys.has('model') && isColVisible('model')" :style="colStyle('model', 130)">型号／规格<span class="col-resize-handle" @pointerdown="startResize($event, 'model')" /></th>
              <th v-if="showMoreInfo && !customColKeys.has('vendorNote') && isColVisible('vendorNote')" :style="colStyle('vendorNote', 120)">渠道说明<span class="col-resize-handle" @pointerdown="startResize($event, 'vendorNote')" /></th>
              <th v-if="showMoreInfo && !customColKeys.has('sourceUrl') && isColVisible('sourceUrl')" :style="colStyle('sourceUrl', 92)">商品链接<span class="col-resize-handle" @pointerdown="startResize($event, 'sourceUrl')" /></th>
              <th v-if="showMoreInfo && !customColKeys.has('remark') && isColVisible('remark')" :style="colStyle('remark', 160)">备注<span class="col-resize-handle" @pointerdown="startResize($event, 'remark')" /></th>
              <th v-if="showSpecs && !customColKeys.has('bodySize') && isColVisible('bodySize')" :style="colStyle('bodySize', 120)">机身尺寸<span class="col-resize-handle" @pointerdown="startResize($event, 'bodySize')" /></th>
              <th v-if="showSpecs && !customColKeys.has('cutoutSize') && isColVisible('cutoutSize')" :style="colStyle('cutoutSize', 120)">开孔／预留<span class="col-resize-handle" @pointerdown="startResize($event, 'cutoutSize')" /></th>
              <th v-if="showSpecs && !customColKeys.has('powerWaterGas') && isColVisible('powerWaterGas')" :style="colStyle('powerWaterGas', 120)">水电气源<span class="col-resize-handle" @pointerdown="startResize($event, 'powerWaterGas')" /></th>
              <th v-if="showSpecs && !customColKeys.has('plumbingPos') && isColVisible('plumbingPos')" :style="colStyle('plumbingPos', 120)">给排水接口<span class="col-resize-handle" @pointerdown="startResize($event, 'plumbingPos')" /></th>
              <template v-for="col in customCols" :key="col.key">
                <th v-if="isColVisible('c_' + col.key)" :class="{ 'td-right': col.type === 'money' || col.type === 'number' || col.type === 'formula' }" :style="colStyle('c_' + col.key, 110)">{{ col.label }}<span class="col-resize-handle" @pointerdown="startResize($event, 'c_' + col.key)" /></th>
              </template>
              <th v-if="showStatusCol && isColVisible('status')" class="td-center" :style="colStyle('status', 88)">状态<span class="col-resize-handle" @pointerdown="startResize($event, 'status')" /></th>
              <th class="td-right sticky-col-right" style="min-width:98px">
                <ColSettingsPopover
                  :columns="availableCols"
                  :hidden-keys="hiddenKeys"
                  @toggle="toggleCol"
                  @show-all="showAllCols"
                  @reset-widths="resetWidths"
                />
              </th>
            </tr>
          </thead>
          <Transition name="chip-swap" mode="out-in">
          <tbody :key="activeCat">
            <tr
              v-for="it in filtered"
              :key="it.id"
              :data-item-id="it.id"
              class="row-clickable"
              :class="{ 'row-pinned': it.isPinned, 'row-accept-pending': it.acceptState === 'PENDING', 'row-accept-approved': it.acceptState === 'APPROVED', 'locate-highlight': highlightId === it.id }"
              @click="onRowClick($event, it)"
            >
              <td v-if="isColVisible('category')"><span class="badge badge-slate">{{ it.category }}</span></td>
              <td v-if="isColVisible('location')" class="muted">{{ it.location }}</td>
              <td v-if="isColVisible('name')" style="min-width:210px">
                <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap">
                  <span v-if="it.isPinned" class="pin-badge" style="padding:1px 6px; font-size:10px"><Pin :size="9" /> 置顶</span>
                  <span class="bold">{{ it.name }}</span>
                  <button type="button" class="pin-btn" :class="{ 'is-pinned': it.isPinned }" style="padding:1px 6px; font-size:10px" @click.stop="$emit('pin', it, !it.isPinned)">
                    <Pin :size="9" /> {{ it.isPinned ? '取消' : '置顶' }}
                  </button>
                </div>
                <div style="margin-top:4px" @click.stop>
                  <ItemCollabBar
                    :item="it"
                    mode="owner"
                    :compact="true"
                    @toggle="(item, k, chk) => $emit('collab', item, k, chk)"
                    @clear="item => $emit('clear-collab', item)"
                    @approve-accept="item => $emit('approve-accept', item)"
                    @reject-accept="item => $emit('reject-accept', item)"
                  />
                </div>
              </td>
              <td v-if="showAttachCol && isColVisible('attachments')" style="min-width:140px; max-width:260px">
                <div v-if="it.attachments && it.attachments.length" style="display:flex; flex-direction:column; gap:4px">
                  <button
                    v-for="att in it.attachments"
                    :key="att.id"
                    type="button"
                    class="btn btn-sm"
                    style="justify-content:flex-start; text-align:left; height:auto; padding:3px 7px; font-size:11.5px; line-height:1.3; word-break:break-all; white-space:normal"
                    :title="'点击预览/下载：' + att.fileName"
                    @click="$emit('preview', att)"
                  >
                    <FileSpreadsheet v-if="attType(att) === 'excel'" :size="13" style="color:#16a34a; flex-shrink:0" />
                    <FileText v-else-if="attType(att) === 'pdf'" :size="13" style="color:#dc2626; flex-shrink:0" />
                    <FileCode v-else-if="attType(att) === 'cad'" :size="13" style="color:#7c3aed; flex-shrink:0" />
                    <ImageIcon v-else-if="attType(att) === 'image'" :size="13" style="color:#0284c7; flex-shrink:0" />
                    <Paperclip v-else :size="13" style="color:#64748b; flex-shrink:0" />
                    <span>{{ att.fileName }}</span>
                  </button>
                </div>
                <span v-else class="muted small">—</span>
              </td>
              <td v-if="isColVisible('quantity')" class="td-right num small" style="white-space:nowrap">{{ it.quantity ?? 1 }} {{ it.unit || '' }}</td>
              <td v-if="isColVisible('unitPrice')" class="td-right num quick-edit-cell" style="cursor:pointer" title="点击直接修改预算单价" @click.stop="startQuickEdit(it, 'unitPrice')">
                <input
                  v-if="quickEditId === it.id && quickEditField === 'unitPrice'"
                  v-model="quickEditVal"
                  type="number"
                  step="0.01"
                  autofocus
                  style="width:88px; text-align:right; padding:3px 6px; border:1px solid var(--primary); border-radius:5px"
                  @keyup.enter="commitQuickEdit(it)"
                  @keyup.esc="quickEditId = null"
                  @blur="commitQuickEdit(it)"
                  @click.stop
                />
                <span v-else style="border-bottom:1px dashed #cbd5e1">{{ it.unitPrice != null ? fmtMoney(it.unitPrice) : '填价格' }}</span>
              </td>
              <td v-if="isColVisible('paidAmount')" class="td-right num quick-edit-cell" style="cursor:pointer" title="点击直接填写最终实付" @click.stop="startQuickEdit(it, 'paidAmount')">
                <input
                  v-if="quickEditId === it.id && quickEditField === 'paidAmount'"
                  v-model="quickEditVal"
                  type="number"
                  step="0.01"
                  autofocus
                  style="width:88px; text-align:right; padding:3px 6px; border:1px solid var(--primary); border-radius:5px"
                  @keyup.enter="commitQuickEdit(it)"
                  @keyup.esc="quickEditId = null"
                  @blur="commitQuickEdit(it)"
                  @click.stop
                />
                <span v-else style="border-bottom:1px dashed #cbd5e1">{{ it.paidAmount != null ? fmtMoney(it.paidAmount) : '填实付' }}</span>
              </td>
              <td v-if="isColVisible('effectiveTotal')" class="td-right num price-cell">{{ fmtMoney(it.effectiveTotal) }}</td>
              <td v-if="isColVisible('diffAmount')" class="td-right num">
                <span v-if="it.diffAmount != null" :class="it.diffAmount > 0 ? 'diff-pos' : (it.diffAmount < 0 ? 'diff-neg' : 'muted')">
                  {{ it.diffAmount === 0 ? '0' : fmtDiff(it.diffAmount) }}
                </span>
                <span v-else-if="it.paidAmount != null && Number(it.budgetTotal || 0) > Number(it.paidAmount || 0)" class="small" style="color:#d97706" title="分段付款中：预算 - 已付">
                  待付 {{ fmtMoney(Number(it.budgetTotal) - Number(it.paidAmount)) }}
                </span>
                <span v-else-if="Number(it.budgetTotal || 0) > 0 && it.paidAmount == null" class="small muted" title="尚未填写已付金额">
                  待付 {{ fmtMoney(it.budgetTotal) }}
                </span>
                <span v-else class="muted">—</span>
              </td>
              <td v-if="showMoreInfo && !customColKeys.has('model') && isColVisible('model')" class="small">{{ it.model || '—' }}</td>
              <td v-if="showMoreInfo && !customColKeys.has('vendorNote') && isColVisible('vendorNote')" class="small">{{ it.vendorNote || '—' }}</td>
              <td v-if="showMoreInfo && !customColKeys.has('sourceUrl') && isColVisible('sourceUrl')" class="small">
                <a v-if="it.sourceUrl" :href="it.sourceUrl" target="_blank" style="color:var(--primary); display:inline-flex; align-items:center; gap:3px; text-decoration:none; white-space:nowrap">
                  <ExternalLink :size="12" /> 查看链接
                </a>
                <span v-else class="muted">—</span>
              </td>
              <td v-if="showMoreInfo && !customColKeys.has('remark') && isColVisible('remark')" class="small muted" style="min-width:120px; max-width:240px; white-space:normal">{{ it.remark || '—' }}</td>
              <td v-if="showSpecs && !customColKeys.has('bodySize') && isColVisible('bodySize')" class="small">{{ it.bodySize || '—' }}</td>
              <td v-if="showSpecs && !customColKeys.has('cutoutSize') && isColVisible('cutoutSize')" class="small">{{ it.cutoutSize || '—' }}</td>
              <td v-if="showSpecs && !customColKeys.has('powerWaterGas') && isColVisible('powerWaterGas')" class="small">{{ it.powerWaterGas || '—' }}</td>
              <td v-if="showSpecs && !customColKeys.has('plumbingPos') && isColVisible('plumbingPos')" class="small">{{ it.plumbingPos || '—' }}</td>
              <template v-for="col in customCols" :key="col.key">
                <td v-if="isColVisible('c_' + col.key)" class="small" :class="{ 'td-right num': col.type === 'money' || col.type === 'number' || col.type === 'formula' }">
                  <a v-if="getHref(col, getColRawValue(col, it))" :href="getHref(col, getColRawValue(col, it))" target="_blank" rel="noopener noreferrer" class="cell-link">
                    <ExternalLink :size="12" /> {{ formatLinkLabel(getHref(col, getColRawValue(col, it))) }}
                  </a>
                  <span v-else-if="col.key === 'status' && getColRawValue(col, it)" :class="statusBadgeClass(getColRawValue(col, it))">{{ getColRawValue(col, it) }}</span>
                  <span v-else-if="col.type === 'select' && getColRawValue(col, it)" class="badge badge-slate">{{ getColRawValue(col, it) }}</span>
                  <span v-else :class="{ 'bold': col.type === 'formula' }">{{ cellVal(it, col) }}</span>
                </td>
              </template>
              <td v-if="showStatusCol && isColVisible('status')" class="td-center"><span :class="statusBadgeClass(it.status)">{{ it.status }}</span></td>
              <td class="td-right sticky-col-right" style="white-space: nowrap">
                <button class="btn btn-sm btn-icon" title="编辑/传图" @click="$emit('edit', it)"><Pencil :size="14" /></button>
                <button class="btn btn-sm btn-icon btn-danger" title="删除" style="margin-left:4px" @click="$emit('delete', it)"><Trash2 :size="14" /></button>
              </td>
            </tr>
            <tr v-if="!filtered.length">
              <td :colspan="totalColSpan" class="td-center muted" style="padding: 32px">没有匹配的费用项</td>
            </tr>
          </tbody>
          </Transition>
        </table>
      </div>
    </div>

    <ItemDetailModal
      :visible="Boolean(detailItem)"
      :item="detailItem"
      :template="template"
      :allow-ack="true"
      collab-mode="owner"
      @close="detailItemId = null"
      @preview="att => $emit('preview', att)"
      @edit="it => { detailItemId = null; $emit('edit', it) }"
      @delete="it => { detailItemId = null; $emit('delete', it) }"
      @ack="(item, k, chk) => $emit('collab', item, k, chk)"
      @unack="item => $emit('clear-collab', item)"
      @approve-accept="item => $emit('approve-accept', item)"
      @reject-accept="item => $emit('reject-accept', item)"
      @pin="(item, p) => $emit('pin', item, p)"
    />
  </div>
</template>
