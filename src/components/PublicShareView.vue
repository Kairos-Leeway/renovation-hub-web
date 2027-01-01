<script setup>
import { ref, computed, onMounted } from 'vue'
import { Lock, Image as ImageIcon, ExternalLink, Search, LayoutGrid, List, FileSpreadsheet, FileText, FileCode, Paperclip, Clock, X } from 'lucide-vue-next'
import { api, fmtMoney, fmtDiff } from '../api.js'
import { getListColumns, getColRawValue, isNativeFieldKey, resolveCellHref, formatLinkLabel, formatExtraValue, statusBadgeClass, isRecentlyUpdated, sortRecentFirst, formatDateTime, formatRelativeTime, RECENT_DAYS } from '../templateUtils.js'
import Lightbox from './Lightbox.vue'
import ItemDetailModal from './ItemDetailModal.vue'

const props = defineProps({
  token: { type: String, required: true }
})

const loading = ref(true)
const errorMsg = ref('')
const data = ref(null)
const activeCode = ref('')
const VIEW_MODE_KEY = 'reno_share_view_mode'
const savedViewMode = (() => {
  try {
    const v = localStorage.getItem(VIEW_MODE_KEY)
    return v === 'table' || v === 'card' ? v : null
  } catch {
    return null
  }
})()
const viewMode = ref(savedViewMode || 'card')
function setViewMode(mode) {
  viewMode.value = mode
  try {
    localStorage.setItem(VIEW_MODE_KEY, mode)
  } catch {}
}
const keyword = ref('')
const previewImg = ref(null)
const detailItem = ref(null)
const showUpdateNotice = ref(true)

function onRowClick(e, it) {
  if (e.target.closest('button, a, input, select, textarea, .col-resize-handle')) return
  detailItem.value = it
}

function getHref(col, rawVal) {
  return resolveCellHref(col, rawVal)
}

const allowCols = computed(() => new Set(data.value?.allowColumns || []))
const allColsAllowed = computed(() => !data.value?.allowColumns?.length)
const canSee = (key) => allColsAllowed.value || allowCols.value.has(key)
const recentDays = computed(() => {
  const n = data.value?.recentDays
  return typeof n === 'number' && Number.isFinite(n) ? n : RECENT_DAYS
})
const isItemRecent = (it) => isRecentlyUpdated(it, recentDays.value)

const groups = computed(() => data.value?.groups || [])
const activeGroup = computed(() => groups.value.find(g => g.code === activeCode.value) || groups.value[0] || null)
const activeTemplate = computed(() => {
  const tid = activeGroup.value?.templateId
  if (!tid) return null
  return (data.value?.templates || []).find(t => t.id === tid) || null
})
const customCols = computed(() => getListColumns(activeTemplate.value))
const customColKeys = computed(() => new Set(customCols.value.map(c => c.key)))
const tplShowMoreInfo = computed(() => activeTemplate.value?.config?.showMoreInfo === true)
const tplShowSpecs = computed(() => activeTemplate.value?.config?.showSpecs === true)
const tplShowStatus = computed(() => activeTemplate.value?.config?.showStatus !== false)
const tplShowAttach = computed(() => activeTemplate.value?.config?.showAttachments !== false)
const visibleCustomCols = computed(() =>
  customCols.value.filter(col => !isNativeFieldKey(col.key) || canSee(col.key))
)
const showAttachCol = computed(() => canSee('attachments') && tplShowAttach.value)
const showNativeModelCol = computed(() => tplShowMoreInfo.value && canSee('model') && !customColKeys.value.has('model'))
const showCardModel = computed(() => canSee('model') && (tplShowMoreInfo.value || customColKeys.value.has('model')))
const showCardStatus = computed(() => canSee('status') && (tplShowStatus.value || customColKeys.value.has('status')))
const showCardVendorNote = computed(() => canSee('vendorNote') && (tplShowMoreInfo.value || customColKeys.value.has('vendorNote')))
const showCardRemark = computed(() => canSee('remark') && (tplShowMoreInfo.value || customColKeys.value.has('remark')))
const showCardSourceUrl = computed(() => canSee('sourceUrl') && (tplShowMoreInfo.value || customColKeys.value.has('sourceUrl')))
const showNativeRemarkSub = computed(() => tplShowMoreInfo.value && canSee('remark') && !customColKeys.value.has('remark'))
const showNativeBodySize = computed(() => tplShowSpecs.value && canSee('bodySize') && !customColKeys.value.has('bodySize'))
const showNativeCutoutSize = computed(() => tplShowSpecs.value && canSee('cutoutSize') && !customColKeys.value.has('cutoutSize'))
const showNativePowerWaterGas = computed(() => tplShowSpecs.value && canSee('powerWaterGas') && !customColKeys.value.has('powerWaterGas'))
const showNativePlumbingPos = computed(() => tplShowSpecs.value && canSee('plumbingPos') && !customColKeys.value.has('plumbingPos'))
const showNativeStatus = computed(() => tplShowStatus.value && canSee('status') && !customColKeys.value.has('status'))
const tableColCount = computed(() => {
  let n = 2 // name + quantity
  if (canSee('category')) n++
  if (canSee('location')) n++
  if (showAttachCol.value) n++
  if (showNativeModelCol.value) n++
  if (canSee('unitPrice')) n++
  if (canSee('paidAmount')) n++
  if (canSee('effectiveTotal')) n++
  if (canSee('diffAmount')) n++
  n += visibleCustomCols.value.length
  if (showNativeBodySize.value) n++
  if (showNativeCutoutSize.value) n++
  if (showNativePowerWaterGas.value) n++
  if (showNativePlumbingPos.value) n++
  if (showNativeStatus.value) n++
  return n
})

const allActiveItems = computed(() => {
  if (!activeGroup.value) return []
  return (data.value?.items || []).filter(i => i.itemGroup === activeGroup.value.code)
})

const activeItems = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  const base = !kw
    ? allActiveItems.value
    : allActiveItems.value.filter(it =>
        [it.name, it.model, it.category, it.location, it.remark, it.bodySize, it.cutoutSize, it.powerWaterGas]
          .some(v => (v || '').toLowerCase().includes(kw))
      )
  return sortRecentFirst(base, recentDays.value)
})

const recentCount = computed(() => activeItems.value.filter(it => isItemRecent(it)).length)

const groupCountMap = computed(() => {
  const map = {}
  for (const it of (data.value?.items || [])) {
    map[it.itemGroup] = (map[it.itemGroup] || 0) + 1
  }
  return map
})

const groupRecentMap = computed(() => {
  const map = {}
  if (recentDays.value <= 0) return map
  for (const it of (data.value?.items || [])) {
    if (isItemRecent(it)) {
      map[it.itemGroup] = (map[it.itemGroup] || 0) + 1
    }
  }
  return map
})

const updatedGroups = computed(() =>
  groups.value
    .map(g => ({ code: g.code, name: g.name, count: groupRecentMap.value[g.code] || 0 }))
    .filter(g => g.count > 0)
)

const totalRecentCount = computed(() =>
  updatedGroups.value.reduce((s, g) => s + g.count, 0)
)

const summaryStats = computed(() => {
  let total = 0
  let paid = 0
  for (const it of activeItems.value) {
    total += Number(it.effectiveTotal || 0)
    paid += Number(it.paidAmount || 0)
  }
  return {
    count: activeItems.value.length,
    total,
    paid,
    remaining: Math.max(total - paid, 0)
  }
})

function cellVal(it, col) {
  return formatExtraValue(col, getColRawValue(col, it), it)
}

function hasCardColValue(it, col) {
  if (col.type === 'formula') return Boolean(col.formula)
  const v = getColRawValue(col, it)
  return v !== undefined && v !== null && String(v).trim() !== ''
}

const EXCLUDED_SPEC_KEYS = new Set(['model', 'status', 'sourceUrl', 'vendorNote', 'remark'])
function cardSpecCols(it) {
  return visibleCustomCols.value.filter(col => !EXCLUDED_SPEC_KEYS.has(col.key) && hasCardColValue(it, col))
}
function hasCardSpecs(it) {
  if (showNativeBodySize.value && it.bodySize) return true
  if (showNativeCutoutSize.value && it.cutoutSize) return true
  if (showNativePowerWaterGas.value && it.powerWaterGas) return true
  if (showNativePlumbingPos.value && it.plumbingPos) return true
  return cardSpecCols(it).length > 0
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

onMounted(async () => {
  loading.value = true
  try {
    const res = await api.getPublicShare(props.token)
    data.value = res
    if (res.groups?.length) {
      activeCode.value = res.groups[0].code
    }
  } catch (e) {
    errorMsg.value = e.message || '分享链接已失效'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div style="height:100vh; overflow:hidden; background:#f4f6f9; display:flex; flex-direction:column">
    <!-- 顶部只读栏 -->
    <header style="flex-shrink:0; background:#0f172a; color:#fff; padding:10px 20px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; box-shadow:0 2px 10px rgba(15,23,42,0.16)">
      <div style="display:flex; align-items:center; gap:10px">
        <span style="display:inline-flex; align-items:center; gap:4px; background:rgba(56,189,248,0.18); border:1px solid rgba(125,211,252,0.3); color:#7dd3fc; font-size:11px; font-weight:600; padding:2px 8px; border-radius:999px">
          <Lock :size="11" /> 只读分享
        </span>
        <div>
          <span style="font-size:15px; font-weight:700">{{ data?.houseName || '装修清单' }}</span>
          <span v-if="data?.title" style="font-size:12.5px; color:#cbd5e1; margin-left:10px">{{ data.title }}</span>
        </div>
      </div>
      <div v-if="data?.expiresAt" style="font-size:11.5px; color:#94a3b8; background:rgba(255,255,255,0.08); padding:3px 9px; border-radius:6px">
        有效期至 {{ String(data.expiresAt).slice(0, 10) }}
      </div>
    </header>

    <div v-if="loading" style="padding:80px; text-align:center; color:var(--text-muted)">正在加载分享内容...</div>

    <div v-else-if="errorMsg" style="max-width:460px; margin:80px auto; padding:28px; background:#fff; border-radius:14px; border:1px solid var(--border); text-align:center; box-shadow:var(--shadow)">
      <div style="font-size:16px; font-weight:700; margin-bottom:8px">无法访问该分享</div>
      <div class="small muted">{{ errorMsg }}</div>
    </div>

    <main v-else style="width:100%; max-width:100%; margin:0; padding:12px 18px 16px; flex:1; min-height:0; display:flex; flex-direction:column; overflow:hidden">
      <!-- 进入分享页时的近期更新提醒 -->
      <div v-if="showUpdateNotice && recentDays > 0 && totalRecentCount > 0" class="share-update-banner">
        <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0">
          <span class="recent-dot" />
          <strong>最近有更新</strong>
          <span>近 {{ recentDays }} 天共 <strong>{{ totalRecentCount }}</strong> 项变动：</span>
          <button
            v-for="ug in updatedGroups"
            :key="ug.code"
            type="button"
            class="share-update-chip"
            @click="activeCode = ug.code"
          >
            {{ ug.name }} {{ ug.count }} 项
          </button>
        </div>
        <button
          type="button"
          class="btn btn-sm btn-icon"
          aria-label="关闭提醒"
          style="background:rgba(255,255,255,0.85); border:1px solid rgba(15,23,42,0.14); color:#334155"
          @click="showUpdateNotice = false"
        >
          <X :size="14" />
        </button>
      </div>

      <!-- 菜单标签 + 搜索 + 视图切换 -->
      <div style="flex-shrink:0; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:10px">
        <div class="chips">
          <button
            v-for="g in groups"
            :key="g.code"
            class="chip"
            :class="{ active: activeGroup?.code === g.code }"
            style="padding:5px 12px; font-size:13px; display:inline-flex; align-items:center"
            @click="activeCode = g.code"
          >
            <span>{{ g.name }}</span>
            <span style="opacity:0.75; margin-left:3px; font-size:11.5px">({{ groupCountMap[g.code] || 0 }})</span>
            <span v-if="groupRecentMap[g.code]" class="tab-update-badge" :title="`近 ${recentDays} 天有 ${groupRecentMap[g.code]} 项更新`">
              {{ groupRecentMap[g.code] }}
            </span>
          </button>
        </div>

        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap">
          <div class="search-box" style="min-width:200px; max-width:240px">
            <Search :size="14" class="search-icon" />
            <input v-model="keyword" placeholder="搜索名称 / 型号 / 位置..." style="padding:6px 10px 6px 32px; font-size:12.5px" />
          </div>
          <button class="btn btn-sm" :class="{ 'btn-primary': viewMode === 'table' }" @click="setViewMode('table')">
            <List :size="13" /> 表格
          </button>
          <button class="btn btn-sm" :class="{ 'btn-primary': viewMode === 'card' }" @click="setViewMode('card')">
            <LayoutGrid :size="13" /> 卡片
          </button>
        </div>
      </div>

      <!-- 当前菜单汇总条 -->
      <div class="card" style="flex-shrink:0; padding:9px 16px; margin-bottom:10px; display:flex; align-items:center; flex-wrap:wrap; gap:18px; font-size:13px">
        <div>
          <span class="small muted">当前菜单：</span>
          <strong style="color:var(--primary)">{{ activeGroup?.name }}</strong>
        </div>
        <div>
          <span class="small muted">数量：</span>
          <strong class="num">{{ summaryStats.count }} 项</strong>
        </div>
        <div v-if="canSee('effectiveTotal')">
          <span class="small muted">计入总价：</span>
          <strong class="num" style="color:var(--primary)">¥ {{ fmtMoney(summaryStats.total) }}</strong>
        </div>
        <div v-if="canSee('paidAmount')">
          <span class="small muted">已付：</span>
          <strong class="num" style="color:var(--success)">¥ {{ fmtMoney(summaryStats.paid) }}</strong>
        </div>
        <div v-if="canSee('effectiveTotal') && canSee('paidAmount')">
          <span class="small muted">待付：</span>
          <strong class="num" style="color:#d97706">¥ {{ fmtMoney(summaryStats.remaining) }}</strong>
        </div>
        <div v-if="recentCount > 0" class="recent-summary-pill">
          <span class="recent-dot" /> 近{{ recentDays }}天更新 {{ recentCount }} 项
        </div>
      </div>

      <!-- 卡片视图（内部滚动，留足上下左右空间避免 3D hover 阴影被裁切） -->
      <div v-if="viewMode === 'card'" class="scroll-region" style="padding:18px 16px 28px; margin:0 -16px">
        <div class="device-grid" style="grid-template-columns:repeat(auto-fill, minmax(340px, 1fr)); gap:14px">
        <div v-for="it in activeItems" :key="it.id" class="device-card row-clickable" :class="{ 'card-recent': isItemRecent(it) }" style="padding:18px; gap:12px" @click="onRowClick($event, it)">
          <div class="device-card-head">
            <div style="min-width:0; flex:1">
              <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:4px">
                <span v-if="isItemRecent(it)" class="recent-badge"><span class="recent-dot" /> 近{{ recentDays }}天更新</span>
                <span v-if="canSee('location') && it.location" class="badge badge-blue">{{ it.location }}</span>
                <span v-if="canSee('category') && it.category" class="badge badge-slate">{{ it.category }}</span>
                <span v-if="showCardStatus && it.status" :class="statusBadgeClass(it.status)">{{ it.status }}</span>
              </div>
              <div class="device-name" style="font-size:16px; line-height:1.4">{{ it.name }}</div>
              <div v-if="it.updatedAt" class="meta-updated" :class="{ 'is-recent': isItemRecent(it) }" :title="'最近修改：' + formatDateTime(it.updatedAt)">
                <Clock :size="11" /> {{ formatRelativeTime(it.updatedAt) }} · {{ formatDateTime(it.updatedAt) }}
              </div>
              <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:4px; align-items:center">
                <span v-if="showCardModel && it.model" class="small muted" style="background:#f1f5f9; padding:2px 7px; border-radius:5px">型号：{{ it.model }}</span>
                <span v-if="it.quantity != null" class="small bold" style="color:var(--primary)">数量：{{ it.quantity }} {{ it.unit || '' }}</span>
              </div>
            </div>
            <div v-if="canSee('effectiveTotal')" class="device-price num" style="font-size:19px">
              {{ it.effectiveTotal != null ? '¥' + fmtMoney(it.effectiveTotal) : '—' }}
            </div>
          </div>

          <div v-if="hasCardSpecs(it)" class="spec-list" style="background:#f8fafc; padding:10px 12px; border-radius:8px; border:1px solid var(--border)">
            <div v-if="showNativeBodySize && it.bodySize" class="spec-row"><span class="spec-k" style="min-width:76px">机身尺寸</span><span class="spec-v">{{ it.bodySize }}</span></div>
            <div v-if="showNativeCutoutSize && it.cutoutSize" class="spec-row"><span class="spec-k" style="min-width:76px">开孔预留</span><span class="spec-v bold">{{ it.cutoutSize }}</span></div>
            <div v-if="showNativePowerWaterGas && it.powerWaterGas" class="spec-row"><span class="spec-k" style="min-width:76px">水电气源</span><span class="spec-v">{{ it.powerWaterGas }}</span></div>
            <div v-if="showNativePlumbingPos && it.plumbingPos" class="spec-row"><span class="spec-k" style="min-width:76px">接口位置</span><span class="spec-v">{{ it.plumbingPos }}</span></div>
            <div v-for="col in cardSpecCols(it)" :key="col.key" class="spec-row">
              <span class="spec-k" style="min-width:76px">{{ col.label }}</span>
              <span class="spec-v">{{ cellVal(it, col) }}</span>
            </div>
          </div>

          <div v-if="(showCardVendorNote && it.vendorNote) || (showCardRemark && it.remark)" class="small muted" style="line-height:1.5">
            <div v-if="showCardVendorNote && it.vendorNote">渠道：{{ it.vendorNote }}</div>
            <div v-if="showCardRemark && it.remark">{{ it.remark }}</div>
          </div>

          <div v-if="showAttachCol && it.attachments?.length" style="display:flex; flex-direction:column; gap:5px">
            <button
              v-for="att in it.attachments"
              :key="att.id"
              type="button"
              class="btn btn-sm"
              style="justify-content:flex-start; text-align:left; height:auto; padding:5px 9px; font-size:12px; word-break:break-all; white-space:normal"
              @click="previewImg = att"
            >
              <FileSpreadsheet v-if="attType(att) === 'excel'" :size="14" style="color:#16a34a; flex-shrink:0" />
              <FileText v-else-if="attType(att) === 'pdf'" :size="14" style="color:#dc2626; flex-shrink:0" />
              <FileCode v-else-if="attType(att) === 'cad'" :size="14" style="color:#7c3aed; flex-shrink:0" />
              <ImageIcon v-else-if="attType(att) === 'image'" :size="14" style="color:#0284c7; flex-shrink:0" />
              <Paperclip v-else :size="14" style="color:#64748b; flex-shrink:0" />
              <span>{{ att.fileName }}</span>
            </button>
          </div>

          <div v-if="showCardSourceUrl && it.sourceUrl" class="device-card-foot">
            <a :href="it.sourceUrl" target="_blank" rel="noopener noreferrer" class="cell-link small">
              <ExternalLink :size="12" /> 官方链接
            </a>
          </div>
        </div>
        </div>
      </div>

      <!-- 表格视图（固定高度、内部滚动、表头吸顶） -->
      <div v-else class="card table-card-fill">
        <div class="table-wrap">
          <table style="border-collapse:separate; border-spacing:0; width:100%; min-width:960px">
            <thead>
              <tr>
                <th v-if="canSee('category')" style="min-width:92px; white-space:nowrap">分类</th>
                <th v-if="canSee('location')" style="min-width:82px; white-space:nowrap">位置</th>
                <th style="min-width:190px">产品名称</th>
                <th v-if="showAttachCol" style="min-width:165px">附件</th>
                <th v-if="showNativeModelCol" style="min-width:140px">型号 / 规格</th>
                <th class="td-center" style="min-width:74px; white-space:nowrap">数量</th>
                <th v-if="canSee('unitPrice')" class="td-right" style="min-width:84px; white-space:nowrap">单价</th>
                <th v-if="canSee('paidAmount')" class="td-right" style="min-width:84px; white-space:nowrap">已付</th>
                <th v-if="canSee('effectiveTotal')" class="td-right" style="min-width:90px; white-space:nowrap">计入总价</th>
                <th v-if="canSee('diffAmount')" class="td-right" style="min-width:92px; white-space:nowrap">差额/待付</th>
                <th v-for="col in visibleCustomCols" :key="col.key" :class="{ 'td-right': col.type === 'money' || col.type === 'number' || col.type === 'formula', 'td-center': col.key === 'status' }" style="min-width:104px; white-space:nowrap">{{ col.label }}</th>
                <th v-if="showNativeBodySize" style="min-width:140px">机身尺寸</th>
                <th v-if="showNativeCutoutSize" style="min-width:150px">开孔预留</th>
                <th v-if="showNativePowerWaterGas" style="min-width:140px">水电气源</th>
                <th v-if="showNativePlumbingPos" style="min-width:130px">给排水接口</th>
                <th v-if="showNativeStatus" class="td-center" style="min-width:82px; white-space:nowrap">状态</th>
              </tr>
            </thead>
            <Transition name="chip-swap" mode="out-in">
          <tbody :key="activeCode">
              <tr v-for="(it, idx) in activeItems" :key="it.id" class="row-clickable" :class="{ 'row-recent': isItemRecent(it) }" :style="!isItemRecent(it) && idx % 2 === 1 ? 'background:#fafcff' : ''" @click="onRowClick($event, it)">
                <td v-if="canSee('category')" style="white-space:nowrap"><span class="badge badge-slate">{{ it.category }}</span></td>
                <td v-if="canSee('location')" class="muted" style="white-space:nowrap">{{ it.location }}</td>
                <td style="min-width:190px; max-width:280px; line-height:1.45">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap">
                    <span style="font-weight:600; color:#0f172a">{{ it.name }}</span>
                    <span v-if="isItemRecent(it)" class="recent-badge"><span class="recent-dot" /> 近{{ recentDays }}天</span>
                  </div>
                  <div v-if="it.updatedAt" class="meta-updated" :class="{ 'is-recent': isItemRecent(it) }" :title="'最近修改：' + formatDateTime(it.updatedAt)">
                    <Clock :size="11" /> {{ formatRelativeTime(it.updatedAt) }}
                  </div>
                  <div v-if="showNativeRemarkSub && it.remark" class="small muted" style="margin-top:3px; line-height:1.4">{{ it.remark }}</div>
                </td>
                <td v-if="showAttachCol" style="min-width:165px; max-width:240px">
                  <div v-if="it.attachments?.length" style="display:flex; flex-direction:column; gap:4px">
                    <button
                      v-for="att in it.attachments"
                      :key="att.id"
                      type="button"
                      class="btn btn-sm"
                      style="justify-content:flex-start; text-align:left; height:auto; padding:4px 8px; font-size:11.5px; line-height:1.3; word-break:break-all; white-space:normal"
                      @click="previewImg = att"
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
                <td v-if="showNativeModelCol" class="small" style="color:#334155; line-height:1.4">{{ it.model || '—' }}</td>
                <td class="td-center num" style="white-space:nowrap">
                  <span v-if="it.quantity != null" style="font-size:12px; color:var(--primary); background:#eff6ff; padding:2px 7px; border-radius:4px; font-weight:600">
                    {{ it.quantity }} {{ it.unit || '项' }}
                  </span>
                  <span v-else class="muted">—</span>
                </td>
                <td v-if="canSee('unitPrice')" class="td-right num" style="white-space:nowrap">{{ it.unitPrice != null ? fmtMoney(it.unitPrice) : '—' }}</td>
                <td v-if="canSee('paidAmount')" class="td-right num" style="white-space:nowrap; color:var(--success)">{{ it.paidAmount != null ? fmtMoney(it.paidAmount) : '—' }}</td>
                <td v-if="canSee('effectiveTotal')" class="td-right num price-cell" style="white-space:nowrap">{{ it.effectiveTotal != null ? fmtMoney(it.effectiveTotal) : '—' }}</td>
                <td v-if="canSee('diffAmount')" class="td-right num" style="white-space:nowrap">
                  <span v-if="it.diffAmount != null" :class="it.diffAmount > 0 ? 'diff-pos' : (it.diffAmount < 0 ? 'diff-neg' : 'muted')">
                    {{ it.diffAmount === 0 ? '0' : fmtDiff(it.diffAmount) }}
                  </span>
                  <span v-else-if="it.budgetTotal != null && Number(it.budgetTotal) > Number(it.paidAmount || 0)" class="small" style="color:#d97706">
                    待付 {{ fmtMoney(Number(it.budgetTotal) - Number(it.paidAmount || 0)) }}
                  </span>
                  <span v-else class="muted">—</span>
                </td>
                <td v-for="col in visibleCustomCols" :key="col.key" class="small" :class="{ 'td-right num': col.type === 'money' || col.type === 'number' || col.type === 'formula', 'td-center': col.key === 'status', 'bold': col.key === 'cutoutSize' }" style="line-height:1.45; color:#334155">
                  <a v-if="getHref(col, getColRawValue(col, it))" :href="getHref(col, getColRawValue(col, it))" target="_blank" rel="noopener noreferrer" class="cell-link">
                    <ExternalLink :size="12" /> {{ formatLinkLabel(getHref(col, getColRawValue(col, it))) }}
                  </a>
                  <span v-else-if="col.key === 'status' && getColRawValue(col, it)" :class="statusBadgeClass(getColRawValue(col, it))">{{ getColRawValue(col, it) }}</span>
                  <span v-else-if="col.type === 'select' && getColRawValue(col, it)" class="badge badge-slate">{{ getColRawValue(col, it) }}</span>
                  <span v-else>{{ cellVal(it, col) }}</span>
                </td>
                <td v-if="showNativeBodySize" class="small" style="line-height:1.45; color:#334155">{{ it.bodySize || '—' }}</td>
                <td v-if="showNativeCutoutSize" class="small bold" style="line-height:1.45; color:#0f172a">{{ it.cutoutSize || '—' }}</td>
                <td v-if="showNativePowerWaterGas" class="small" style="line-height:1.45; color:#334155">{{ it.powerWaterGas || '—' }}</td>
                <td v-if="showNativePlumbingPos" class="small" style="line-height:1.45; color:#334155">{{ it.plumbingPos || '—' }}</td>
                <td v-if="showNativeStatus" class="td-center" style="white-space:nowrap"><span v-if="it.status" :class="statusBadgeClass(it.status)">{{ it.status }}</span></td>
              </tr>
              <tr v-if="!activeItems.length">
                <td :colspan="tableColCount" class="td-center muted" style="padding:40px">暂无可查看项目</td>
              </tr>
            </tbody>
            </Transition>
          </table>
        </div>
      </div>
    </main>

    <ItemDetailModal
      :visible="Boolean(detailItem)"
      :item="detailItem"
      :template="activeTemplate"
      :readonly="true"
      :show-recent="recentDays > 0"
      :recent-days="recentDays"
      :allow-columns="data?.allowColumns || []"
      @close="detailItem = null"
      @preview="att => previewImg = att"
    />

    <Lightbox :image="previewImg" @close="previewImg = null" />
  </div>
</template>
