<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { Lock, Image as ImageIcon, ExternalLink, Search, LayoutGrid, List, FileSpreadsheet, FileText, FileCode, Paperclip, Clock, X, FolderOpen, Eye, Download, Navigation, Link2, Check, Undo2, RefreshCw, BellRing, KeyRound, LogOut, User, Pin, ScrollText } from 'lucide-vue-next'
import { api, fmtMoney, fmtDiff, fileUrl, downloadUrl } from '../api.js'
import { getListColumns, getColRawValue, isNativeFieldKey, resolveCellHref, formatLinkLabel, formatExtraValue, statusBadgeClass, isRecentlyUpdated, sortRecentFirst, formatDateTime, formatRelativeTime, RECENT_DAYS } from '../templateUtils.js'
import Lightbox from './Lightbox.vue'
import ItemDetailModal from './ItemDetailModal.vue'
import ItemCollabBar from './ItemCollabBar.vue'
import AcceptRequestModal from './AcceptRequestModal.vue'
import StageStepper from './StageStepper.vue'

const props = defineProps({
  token: { type: String, required: true }
})

const loading = ref(true)
const errorMsg = ref('')
const data = ref(null)
const activeCode = ref('')
const AUTH_STORE_KEY = `reno_share_auth_${props.token}`
const VISITOR_STORE_KEY = `reno_share_visitor_${props.token}`
const GLOBAL_VISITOR_KEY = 'reno_share_visitor_global'
const CLIENT_ID_KEY = `reno_share_cid_${props.token}`
function readStore(key) {
  try { return localStorage.getItem(key) || '' } catch { return '' }
}
const shareClientId = (() => {
  try {
    let cid = sessionStorage.getItem(CLIENT_ID_KEY)
    if (!cid) {
      cid = 'c_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36)
      sessionStorage.setItem(CLIENT_ID_KEY, cid)
    }
    return cid
  } catch {
    return 'c_' + Math.random().toString(36).slice(2, 10)
  }
})()
const shareAuthToken = ref(readStore(AUTH_STORE_KEY))
const visitorName = ref(readStore(VISITOR_STORE_KEY) || readStore(GLOBAL_VISITOR_KEY))
const gateCode = ref('')
const gateName = ref(visitorName.value)
const gateError = ref('')
const gateLoading = ref(false)
const hadSavedToken = Boolean(shareAuthToken.value)
const isLocked = computed(() => Boolean(data.value?.locked))

function saveShareAuth(tokenVal, nameVal, clearGlobalName = false) {
  shareAuthToken.value = tokenVal || ''
  if (nameVal !== undefined) visitorName.value = (nameVal || '').trim()
  try {
    if (shareAuthToken.value) localStorage.setItem(AUTH_STORE_KEY, shareAuthToken.value)
    else localStorage.removeItem(AUTH_STORE_KEY)
    if (visitorName.value) {
      localStorage.setItem(VISITOR_STORE_KEY, visitorName.value)
      localStorage.setItem(GLOBAL_VISITOR_KEY, visitorName.value)
    } else if (clearGlobalName) {
      localStorage.removeItem(VISITOR_STORE_KEY)
    }
  } catch {}
}

async function submitShareAuth() {
  if (!gateCode.value.trim()) {
    gateError.value = '请输入访问授权码'
    return
  }
  gateLoading.value = true
  gateError.value = ''
  try {
    const res = await api.verifyPublicShareAuth(props.token, {
      accessCode: gateCode.value.trim(),
      visitorName: gateName.value.trim()
    })
    saveShareAuth(res.authToken || '', res.visitorName || gateName.value.trim())
    gateCode.value = ''
    await loadInitialShare()
  } catch (e) {
    gateError.value = e.message || '授权码校验失败'
  } finally {
    gateLoading.value = false
  }
}

function exitShareAuth() {
  clearInterval(pollTimer)
  pollTimer = null
  gateError.value = ''
  // 退出仅清除登录令牌，保留称呼方便下次免重填
  saveShareAuth('', visitorName.value)
  gateName.value = visitorName.value
  loadInitialShare()
}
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
const DOCS_TAB_CODE = '__DOCS__'
const docFilter = ref('全部')
const highlightItemId = ref(null)
let highlightTimer = null

const isDocsTab = computed(() => activeCode.value === DOCS_TAB_CODE && Boolean(data.value?.allowDocs))
const docs = computed(() => data.value?.docs || [])
const docDynamicTags = computed(() => {
  const set = new Set()
  for (const d of docs.value) {
    if (d.docType && String(d.docType).trim()) set.add(String(d.docType).trim())
  }
  return Array.from(set)
})
const docFilterOptions = computed(() => [
  '全部',
  '独立文档',
  '外部链接',
  '项目附件',
  ...docDynamicTags.value
])
const filteredDocs = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return docs.value.filter(d => {
    if (docFilter.value === '独立文档' && d.source !== 'DOC') return false
    if (docFilter.value === '外部链接' && d.source !== 'LINK') return false
    if (docFilter.value === '项目附件' && d.source !== 'ITEM_ATTACHMENT') return false
    if (!['全部', '独立文档', '外部链接', '项目附件'].includes(docFilter.value) && d.docType !== docFilter.value) return false
    if (kw) {
      return [d.fileName, d.note, d.docType, d.itemName, d.itemGroupName, d.url]
        .some(v => (v || '').toLowerCase().includes(kw))
    }
    return true
  })
})
const countDoc = computed(() => docs.value.filter(d => d.source === 'DOC').length)
const countLink = computed(() => docs.value.filter(d => d.source === 'LINK').length)
const countAtt = computed(() => docs.value.filter(d => d.source === 'ITEM_ATTACHMENT').length)

function isDocImage(doc) {
  if (doc.source === 'LINK') return false
  const ct = (doc.contentType || '').toLowerCase()
  const name = (doc.fileName || '').toLowerCase()
  return ct.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp|svg)$/.test(name)
}
function docKind(doc) {
  if (doc.source === 'LINK') return 'link'
  const name = (doc.fileName || '').toLowerCase()
  if (/\.(xlsx?|csv)$/.test(name)) return 'excel'
  if (/\.(dwg|dxf)$/.test(name)) return 'cad'
  if (name.endsWith('.pdf')) return 'pdf'
  return 'other'
}
function fmtSize(bytes) {
  const n = Number(bytes || 0)
  if (!n) return '—'
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / (1024 * 1024)).toFixed(2) + ' MB'
}
function openDocPreview(doc) {
  if (doc.source === 'LINK') {
    window.open(doc.url, '_blank', 'noopener,noreferrer')
    return
  }
  previewImg.value = {
    url: doc.url,
    fileName: doc.fileName,
    contentType: doc.contentType,
    fileSize: doc.fileSize,
    caption: doc.note || doc.fileName
  }
}
async function locateDocItem(doc) {
  if (!doc.itemGroup || !doc.itemId) return
  if (!groups.value.some(g => g.code === doc.itemGroup)) return
  keyword.value = ''
  resetAckFilters()
  activeCode.value = doc.itemGroup
  highlightItemId.value = null
  await nextTick()
  setTimeout(() => {
    highlightItemId.value = Number(doc.itemId)
    const el = document.querySelector(`[data-item-id="${doc.itemId}"]`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    clearTimeout(highlightTimer)
    highlightTimer = setTimeout(() => {
      highlightItemId.value = null
    }, 4000)
  }, 180)
}

function onRowClick(e, it) {
  if (e.target.closest('button, a, input, select, textarea, .col-resize-handle')) return
  detailItem.value = it
  // 点击卡片/行弹出详情弹窗时，自动标记为「已查看」（已验收锁定则不改动）
  if (it && !hasAckStatus(it, 'SEEN') && String(it.acceptState || '').toUpperCase() !== 'APPROVED') {
    ackItem(it, 'SEEN', true, true)
  }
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
const DEFAULT_ACK_STATUSES = [
  { key: 'SEEN', label: '已查看', color: 'slate' },
  { key: 'CONFIRMED', label: '已确认', color: 'blue' },
  { key: 'DONE', label: '已实施', color: 'teal' },
  { key: 'ACCEPTED', label: '已验收', color: 'green' }
]
const ackStatuses = computed(() =>
  data.value?.ackStatuses?.length ? data.value.ackStatuses : DEFAULT_ACK_STATUSES
)
const itemAck = (it) => (it ? (data.value?.itemAcks?.[String(it.id)] || null) : null)
const itemAckSet = (it) => {
  const set = new Set()
  if (!it) return set
  const cmap = it.collabStatuses || {}
  for (const k of Object.keys(cmap)) set.add(k)
  if (String(it.acceptState || '').toUpperCase() === 'APPROVED') set.add('ACCEPTED')
  return set
}
const hasAckStatus = (it, key) => itemAckSet(it).has(key)
const isItemAcked = (it) => itemAckSet(it).size > 0 || String(it?.acceptState || '').toUpperCase() === 'PENDING'
const isItemRecent = (it) => isRecentlyUpdated(it, recentDays.value) && !isItemAcked(it)

// 多状态筛选（missing = 未完成，has = 已完成，支持多选 AND 组合）
const ackFilterOnlyPending = ref(false)
const ackFilterMode = ref('missing') // 'missing' | 'has'
const ackFilterMissing = ref(new Set())
const ackFilterHas = ref(new Set())
const hasActiveAckFilter = computed(() =>
  ackFilterOnlyPending.value || ackFilterMissing.value.size > 0 || ackFilterHas.value.size > 0
)
function resetAckFilters() {
  ackFilterOnlyPending.value = false
  ackFilterMissing.value = new Set()
  ackFilterHas.value = new Set()
}
function isAckFilterChipActive(key) {
  return ackFilterMode.value === 'missing'
    ? ackFilterMissing.value.has(key)
    : ackFilterHas.value.has(key)
}
function toggleAckFilterChip(key) {
  ackFilterOnlyPending.value = false
  if (ackFilterMode.value === 'missing') {
    const next = new Set(ackFilterMissing.value)
    if (next.has(key)) next.delete(key)
    else {
      next.add(key)
      const other = new Set(ackFilterHas.value)
      other.delete(key)
      ackFilterHas.value = other
    }
    ackFilterMissing.value = next
  } else {
    const next = new Set(ackFilterHas.value)
    if (next.has(key)) next.delete(key)
    else {
      next.add(key)
      const other = new Set(ackFilterMissing.value)
      other.delete(key)
      ackFilterMissing.value = other
    }
    ackFilterHas.value = next
  }
}
function ackFilterLabel(st, mode = ackFilterMode.value) {
  const lbl = String(st?.label || '').trim()
  if (mode === 'has') return lbl
  if (lbl.startsWith('已') && lbl.length > 1) return '未' + lbl.slice(1)
  return '未·' + lbl
}
function ackFilterCount(st, mode = ackFilterMode.value) {
  return allActiveItems.value.reduce((acc, it) => {
    const has = hasAckStatus(it, st.key)
    return acc + ((mode === 'has' ? has : !has) ? 1 : 0)
  }, 0)
}
const activeAckFilterBadges = computed(() => {
  const list = []
  if (ackFilterOnlyPending.value) list.push({ id: 'pending', text: '待处理置顶', type: 'pending' })
  for (const st of ackStatuses.value) {
    if (ackFilterMissing.value.has(st.key)) list.push({ id: 'm-' + st.key, key: st.key, text: ackFilterLabel(st, 'missing'), type: 'missing' })
    if (ackFilterHas.value.has(st.key)) list.push({ id: 'h-' + st.key, key: st.key, text: ackFilterLabel(st, 'has'), type: 'has' })
  }
  return list
})
function removeAckFilterBadge(b) {
  if (b.type === 'pending') ackFilterOnlyPending.value = false
  else if (b.type === 'missing') {
    const next = new Set(ackFilterMissing.value); next.delete(b.key); ackFilterMissing.value = next
  } else {
    const next = new Set(ackFilterHas.value); next.delete(b.key); ackFilterHas.value = next
  }
}

const ackPendingKey = ref('')
const liveChanges = ref([])
const lastCheckedAt = ref(null)
const refreshing = ref(false)
const pollError = ref(false)
const shareToast = ref('')
let shareToastTimer = null
let lastVersion = ''
let pollTimer = null
let baseDocTitle = document.title
const POLL_INTERVAL_MS = 15_000

function showShareToast(msg) {
  shareToast.value = msg
  clearTimeout(shareToastTimer)
  shareToastTimer = setTimeout(() => { shareToast.value = '' }, 2600)
}

function syncItemCollabFromAck(itemId, res) {
  if (!data.value?.items) return
  const nextItems = data.value.items.map(x => {
    if (x.id !== itemId) return x
    return {
      ...x,
      collabStatuses: res?.statusTimes || {},
      acceptState: res?.acceptState ?? null,
      acceptNote: res?.acceptNote ?? null,
      acceptUpdatedAt: res?.acceptUpdatedAt ?? null,
      acceptUpdatedBy: res?.acceptUpdatedBy ?? null
    }
  })
  const nextAcks = { ...(data.value.itemAcks || {}) }
  if (!res || res.cleared) delete nextAcks[String(itemId)]
  else nextAcks[String(itemId)] = res
  data.value = { ...data.value, items: nextItems, itemAcks: nextAcks }
  if (detailItem.value?.id === itemId) {
    detailItem.value = nextItems.find(x => x.id === itemId) || detailItem.value
  }
}

async function ackItem(it, statusKey, checkedArg = undefined, silent = false) {
  if (!it?.id) return
  if (String(it.acceptState || '').toUpperCase() === 'APPROVED') {
    if (!silent) showShareToast('该事项已验收通过并锁定，无法再修改状态')
    return
  }
  const currentlyActive = hasAckStatus(it, statusKey)
  const checked = typeof checkedArg === 'boolean' ? checkedArg : !currentlyActive
  const opKey = `${it.id}:${statusKey}`
  if (ackPendingKey.value === opKey) return
  if (!silent) ackPendingKey.value = opKey
  const stDef = ackStatuses.value.find(s => s.key === statusKey)
  const stLabel = stDef?.label || statusKey
  try {
    const res = await api.ackPublicShareItem(props.token, {
      itemId: it.id,
      status: statusKey,
      checked,
      visitorName: visitorName.value
    }, shareAuthToken.value)
    syncItemCollabFromAck(it.id, res)
    if (!silent) {
      showShareToast(checked ? `已标记「${it.name}」为「${stLabel}」` : `已取消「${it.name}」的「${stLabel}」标记`)
    }
    if (checked) {
      liveChanges.value = liveChanges.value.filter(c => c.itemId !== it.id)
    }
    api.getPublicShareVersion(props.token, activeCode.value, shareAuthToken.value, visitorName.value).then(v => { if (v?.version) lastVersion = v.version }).catch(() => {})
  } catch (e) {
    if (!silent) showShareToast(e.message || '标记失败')
  } finally {
    if (!silent) ackPendingKey.value = ''
  }
}

const acceptModalItem = ref(null)
const shareViewers = ref({ totalOnline: 0, uniqueOnlineIps: 0, online: [] })
const viewersPopoverOpen = ref(false)
let viewersHideTimer = null
const auditOpen = ref(false)
const auditLogs = ref([])
const auditLoading = ref(false)

async function fetchPublicViewers() {
  if (!data.value || isLocked.value) return
  try {
    const res = await api.getPublicShareViewers(props.token, shareAuthToken.value)
    if (res) shareViewers.value = res
  } catch {}
}
function openViewersPopover() {
  clearTimeout(viewersHideTimer)
  viewersPopoverOpen.value = true
  fetchPublicViewers()
}
function scheduleHideViewersPopover() {
  clearTimeout(viewersHideTimer)
  viewersHideTimer = setTimeout(() => { viewersPopoverOpen.value = false }, 200)
}
async function openShareAudit() {
  auditOpen.value = true
  auditLoading.value = true
  try {
    auditLogs.value = (await api.getPublicShareAuditLogs(props.token, 80, shareAuthToken.value)) || []
  } catch {
    auditLogs.value = []
  } finally {
    auditLoading.value = false
  }
}
function auditActionLabel(action) {
  const m = {
    ITEM_CREATE: '新增项目',
    ITEM_UPDATE: '修改项目',
    ITEM_DELETE: '删除项目',
    ITEM_PIN: '置顶',
    ITEM_UNPIN: '取消置顶',
    COLLAB_UPDATE: '状态更新',
    ACK: '状态标记',
    UNACK: '清空标记',
    ACCEPT_REQUEST: '提交验收',
    ACCEPT_CANCEL: '撤回验收',
    ACCEPT_APPROVE: '验收通过',
    ACCEPT_REJECT: '驳回验收',
    ACCEPT_FILE_UPLOAD: '上传凭证',
    ACCEPT_FILE_EDIT: '修改凭证',
    ACCEPT_FILE_DELETE: '删除凭证',
    SHARE_AUTH: '授权进入',
    SHARE_AUTH_FAIL: '授权失败',
    DOC_DOWNLOAD: '下载文档'
  }
  return m[action] || action
}
function onAcceptFilesChanged(itemId, nextFiles) {
  if (!data.value?.items) return
  const nextItems = data.value.items.map(x => x.id === itemId ? { ...x, acceptFiles: nextFiles } : x)
  data.value = { ...data.value, items: nextItems }
  if (detailItem.value?.id === itemId) detailItem.value = nextItems.find(x => x.id === itemId) || detailItem.value
  if (acceptModalItem.value?.id === itemId) acceptModalItem.value = nextItems.find(x => x.id === itemId) || acceptModalItem.value
}
function onAcceptSubmitted(itemId, res, formObj, nextFiles) {
  syncItemCollabFromAck(itemId, res)
  if (!data.value?.items) return
  const nextItems = data.value.items.map(x => x.id === itemId ? { ...x, acceptForm: formObj, acceptFiles: nextFiles } : x)
  data.value = { ...data.value, items: nextItems }
  if (detailItem.value?.id === itemId) detailItem.value = nextItems.find(x => x.id === itemId) || detailItem.value
  api.getPublicShareVersion(props.token, activeCode.value, shareAuthToken.value, visitorName.value).then(v => { if (v?.version) lastVersion = v.version }).catch(() => {})
}
function formatViewerAgo(val) {
  if (!val) return ''
  const ms = Date.parse(String(val).replace(' ', 'T'))
  if (!Number.isFinite(ms)) return ''
  const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000))
  if (sec < 5) return '刚刚'
  if (sec < 60) return `${sec}秒前`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}分钟前`
  return `${Math.floor(min / 60)}小时前`
}

async function requestAcceptItem(it) {
  if (!it?.id || String(it.acceptState || '').toUpperCase() === 'APPROVED') return
  acceptModalItem.value = it
}

async function cancelAcceptItem(it) {
  if (!it?.id) return
  ackPendingKey.value = `${it.id}:ACCEPTED`
  try {
    const res = await api.ackPublicShareItem(props.token, {
      itemId: it.id,
      action: 'CANCEL_ACCEPT',
      status: 'ACCEPTED',
      checked: false,
      visitorName: visitorName.value
    }, shareAuthToken.value)
    syncItemCollabFromAck(it.id, res)
    showShareToast(`已撤回「${it.name}」的验收申请`)
    api.getPublicShareVersion(props.token, activeCode.value, shareAuthToken.value, visitorName.value).then(v => { if (v?.version) lastVersion = v.version }).catch(() => {})
  } catch (e) {
    showShareToast(e.message || '撤回失败')
  } finally {
    ackPendingKey.value = ''
  }
}

async function togglePinItem(it, pinned) {
  if (!it?.id) return
  try {
    const res = await api.pinPublicShareItem(props.token, {
      itemId: it.id,
      pinned,
      visitorName: visitorName.value
    }, shareAuthToken.value)
    if (data.value?.items) {
      const nextItems = data.value.items.map(x =>
        x.id === it.id ? { ...x, isPinned: Boolean(res?.isPinned), pinnedBy: res?.pinnedBy || null } : x
      )
      data.value = { ...data.value, items: nextItems }
      if (detailItem.value?.id === it.id) {
        detailItem.value = nextItems.find(x => x.id === it.id) || detailItem.value
      }
    }
    showShareToast(pinned ? `已置顶「${it.name}」` : `已取消置顶「${it.name}」`)
    api.getPublicShareVersion(props.token, activeCode.value, shareAuthToken.value, visitorName.value).then(v => { if (v?.version) lastVersion = v.version }).catch(() => {})
  } catch (e) {
    showShareToast(e.message || '置顶操作失败')
  }
}

async function unackItem(it) {
  if (!it?.id || ackPendingKey.value) return
  if (String(it.acceptState || '').toUpperCase() === 'APPROVED') {
    showShareToast('该事项已验收通过并锁定，无法清空状态')
    return
  }
  ackPendingKey.value = `${it.id}:CLEAR`
  try {
    await api.unackPublicShareItem(props.token, it.id, shareAuthToken.value, visitorName.value)
    syncItemCollabFromAck(it.id, { statusTimes: {}, acceptState: null, acceptNote: null, cleared: true })
    showShareToast(`已清空「${it.name}」的状态标记`)
    api.getPublicShareVersion(props.token, activeCode.value, shareAuthToken.value, visitorName.value).then(v => { if (v?.version) lastVersion = v.version }).catch(() => {})
  } catch (e) {
    showShareToast(e.message || '清空失败')
  } finally {
    ackPendingKey.value = ''
  }
}

function diffShareSnapshots(prev, next) {
  if (!prev || !next) return []
  const changes = []
  const groupName = (code) => (next.groups || prev.groups || []).find(g => g.code === code)?.name || ''
  const prevMap = new Map((prev.items || []).map(i => [i.id, i]))
  const nextMap = new Map((next.items || []).map(i => [i.id, i]))
  for (const [id, nIt] of nextMap) {
    const pIt = prevMap.get(id)
    if (!pIt) {
      changes.push({ key: `add-${id}`, type: 'add', itemId: id, itemGroup: nIt.itemGroup, text: `新增「${nIt.name}」`, groupName: groupName(nIt.itemGroup) })
    } else if (pIt.updatedAt !== nIt.updatedAt || JSON.stringify(pIt) !== JSON.stringify(nIt)) {
      changes.push({ key: `upd-${id}-${nIt.updatedAt || ''}`, type: 'update', itemId: id, itemGroup: nIt.itemGroup, text: `修改「${nIt.name}」`, groupName: groupName(nIt.itemGroup) })
    }
  }
  for (const [id, pIt] of prevMap) {
    if (!nextMap.has(id)) {
      changes.push({ key: `del-${id}`, type: 'delete', itemId: null, itemGroup: null, text: `移除「${pIt.name}」`, groupName: groupName(pIt.itemGroup) })
    }
  }
  if (prev.currentStage !== next.currentStage) {
    const stName = (next.stages || []).find(s => s.key === next.currentStage || s.name === next.currentStage)?.name || next.currentStage || '未开始'
    changes.push({ key: `stage-${next.currentStage}`, type: 'stage', itemId: null, itemGroup: null, text: `装修阶段变更为「${stName}」`, groupName: '进度' })
  }
  if ((prev.docs || []).length !== (next.docs || []).length) {
    changes.push({ key: `docs-${(next.docs || []).length}`, type: 'doc', itemId: null, itemGroup: DOCS_TAB_CODE, text: `文档与图纸有变动（现 ${(next.docs || []).length} 项）`, groupName: '文档与图纸' })
  }
  return changes.slice(0, 6)
}

async function silentReloadShare(triggerDiff = true) {
  if (refreshing.value) return
  refreshing.value = true
  try {
    const prev = data.value
    const res = await api.getPublicShare(props.token, activeCode.value, shareAuthToken.value, visitorName.value, shareClientId)
    if (res?.locked) {
      data.value = res
      clearInterval(pollTimer)
      pollTimer = null
      saveShareAuth('', visitorName.value)
      return
    }
    data.value = res
    lastVersion = res.version || ''
    lastCheckedAt.value = new Date()
    pollError.value = false
    if (res.houseName) {
      baseDocTitle = `${res.houseName} · 只读分享`
    }
    if (triggerDiff && prev) {
      const diffs = diffShareSnapshots(prev, res)
      if (diffs.length) {
        liveChanges.value = diffs
        showUpdateNotice.value = true
        if (document.hidden) {
          document.title = `(有新更新) ${baseDocTitle}`
        }
        showShareToast(`检测到 ${diffs.length} 处最新修改，已自动刷新`)
      }
    }
    // 保持当前选中详情弹窗与最新数据同步
    if (detailItem.value) {
      const updatedDetail = (res.items || []).find(i => i.id === detailItem.value.id)
      if (updatedDetail) detailItem.value = updatedDetail
    }
  } catch {
    pollError.value = true
  } finally {
    refreshing.value = false
  }
}

async function checkShareVersion() {
  if (document.hidden || !data.value || isLocked.value || refreshing.value) return
  try {
    const res = await api.getPublicShareVersion(props.token, activeCode.value, shareAuthToken.value, visitorName.value, shareClientId)
    lastCheckedAt.value = new Date()
    pollError.value = false
    if (res?.version && res.version !== lastVersion) {
      await silentReloadShare(true)
    }
    fetchPublicViewers()
  } catch (e) {
    if (String(e?.message || '').includes('授权码')) {
      saveShareAuth('', visitorName.value)
      loadInitialShare()
      return
    }
    pollError.value = true
  }
}

async function jumpToLiveChange(chg) {
  if (chg.itemGroup === DOCS_TAB_CODE) {
    activeCode.value = DOCS_TAB_CODE
    return
  }
  if (chg.itemGroup && chg.itemId) {
    await locateDocItem({ itemGroup: chg.itemGroup, itemId: chg.itemId })
  }
}

function handleVisibilityOrFocus() {
  if (!document.hidden) {
    document.title = baseDocTitle
    checkShareVersion()
  }
}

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
  const base = allActiveItems.value.filter(it => {
    if (kw && ![it.name, it.model, it.category, it.location, it.remark, it.bodySize, it.cutoutSize, it.powerWaterGas]
      .some(v => (v || '').toLowerCase().includes(kw))) return false
    if (ackFilterOnlyPending.value && !isItemRecent(it)) return false
    for (const k of ackFilterMissing.value) {
      if (hasAckStatus(it, k)) return false
    }
    for (const k of ackFilterHas.value) {
      if (!hasAckStatus(it, k)) return false
    }
    return true
  })
  return sortRecentFirst(base, recentDays.value, it => isItemRecent(it))
})

const pendingCountInGroup = computed(() => allActiveItems.value.filter(it => isItemRecent(it)).length)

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

async function loadInitialShare() {
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await api.getPublicShare(props.token, activeCode.value, shareAuthToken.value, visitorName.value, shareClientId)
    data.value = res
    if (res?.locked) {
      clearInterval(pollTimer)
      pollTimer = null
      const wasLoggedIn = Boolean(shareAuthToken.value)
      saveShareAuth('', visitorName.value)
      gateName.value = visitorName.value
      if (wasLoggedIn && !gateError.value) {
        gateError.value = '甲方已重置或更新授权码，请重新输入最新授权码'
      }
      if (res.houseName) {
        baseDocTitle = `${res.houseName} · 授权验证`
        document.title = baseDocTitle
      }
      return
    }
    lastVersion = res.version || ''
    lastCheckedAt.value = new Date()
    if (res.houseName) {
      baseDocTitle = `${res.houseName} · 只读分享`
      document.title = baseDocTitle
    }
    if (!activeCode.value) {
      if (res.groups?.length) activeCode.value = res.groups[0].code
      else if (res.allowDocs) activeCode.value = DOCS_TAB_CODE
    }
    clearInterval(pollTimer)
    fetchPublicViewers()
    pollTimer = setInterval(checkShareVersion, POLL_INTERVAL_MS)
  } catch (e) {
    errorMsg.value = e.message || '分享链接已失效'
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await loadInitialShare()
  document.addEventListener('visibilitychange', handleVisibilityOrFocus)
  window.addEventListener('focus', handleVisibilityOrFocus)
})

onUnmounted(() => {
  clearInterval(pollTimer)
  clearTimeout(highlightTimer)
  clearTimeout(shareToastTimer)
  document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
  window.removeEventListener('focus', handleVisibilityOrFocus)
  document.title = baseDocTitle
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
      <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap">
        <span v-if="!loading && !errorMsg && !isLocked && visitorName" class="badge" style="background:rgba(255,255,255,0.12); color:#f8fafc; gap:4px; padding:3px 9px">
          <User :size="11" /> {{ visitorName }}
        </span>
        <span v-if="!loading && !errorMsg && !isLocked" class="live-sync-pill" :class="{ 'is-error': pollError }" :title="pollError ? '暂时无法检测更新' : '每 15 秒自动检测最新改动'">
          <span class="live-dot" />
          <span>{{ pollError ? '连接重连中' : '实时同步' }}</span>
        </span>
        <template v-if="!loading && !errorMsg && !isLocked">
          <button
            type="button"
            class="dock-icon-btn"
            title="操作日志（本分享可见范围）"
            @click="openShareAudit"
          >
            <ScrollText :size="15" />
          </button>
          <div
            style="position:relative"
            @mouseenter="openViewersPopover"
            @mouseleave="scheduleHideViewersPopover"
          >
            <button
              type="button"
              class="dock-icon-btn dock-share-btn"
              :class="{ 'has-viewers': shareViewers.totalOnline > 0 }"
              style="color:#7dd3fc"
              :title="`当前 ${shareViewers.totalOnline || 0} 个终端在线查看`"
              @click="viewersPopoverOpen = !viewersPopoverOpen; if (viewersPopoverOpen) fetchPublicViewers()"
            >
              <Eye :size="15" />
              <span v-if="shareViewers.totalOnline > 0" class="dock-viewer-badge num">{{ shareViewers.totalOnline }}</span>
            </button>
            <div
              v-if="viewersPopoverOpen"
              class="dock-popover"
              style="right:0; width:290px; padding:12px"
              @mouseenter="openViewersPopover"
              @mouseleave="scheduleHideViewersPopover"
            >
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px">
                <span style="display:inline-flex; align-items:center; gap:6px; font-size:12.5px; font-weight:700; color:#fff">
                  <Eye :size="14" style="color:#4ade80" />
                  <span>实时查看人员</span>
                </span>
                <span class="small num" :style="{ color: shareViewers.totalOnline > 0 ? '#4ade80' : '#94a3b8', fontWeight: 600 }">
                  {{ shareViewers.totalOnline || 0 }} 人在线
                </span>
              </div>
              <div v-if="!(shareViewers.online || []).length" class="small" style="color:#94a3b8; padding:8px 4px; text-align:center">
                当前暂无其他在线查看者
              </div>
              <div v-else style="display:flex; flex-direction:column; gap:6px; max-height:200px; overflow-y:auto">
                <div v-for="v in shareViewers.online" :key="v.id" class="viewer-pop-row">
                  <span class="viewer-dot" />
                  <div style="flex:1; min-width:0">
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap">
                      <strong style="color:#f8fafc; font-size:12px">{{ v.visitorName || '未命名访客' }}</strong>
                      <span style="color:#94a3b8; font-size:11px">{{ v.device }}</span>
                    </div>
                    <div style="color:#cbd5e1; font-size:11px; margin-top:2px; display:flex; justify-content:space-between; gap:6px">
                      <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap">
                        <template v-if="v.activeTabName">正在看「{{ v.activeTabName }}」</template>
                        <template v-else>在线浏览中</template>
                      </span>
                      <span class="num" style="color:#4ade80; flex-shrink:0">{{ formatViewerAgo(v.lastSeenAt) }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <button
            type="button"
            class="dock-icon-btn"
            :disabled="refreshing"
            title="立即刷新数据"
            @click="silentReloadShare(true)"
          >
            <RefreshCw :size="14" :class="{ 'spin-icon': refreshing }" />
          </button>
          <button
            v-if="data?.hasAccessCode"
            type="button"
            class="dock-icon-btn"
            style="color:#fca5a5"
            title="退出当前授权会话"
            @click="exitShareAuth"
          >
            <LogOut :size="14" />
          </button>
        </template>
        <div v-if="data?.expiresAt" style="font-size:11.5px; color:#94a3b8; background:rgba(255,255,255,0.08); padding:3px 9px; border-radius:6px">
          有效期至 {{ String(data.expiresAt).slice(0, 10) }}
        </div>
      </div>
    </header>

    <div v-if="loading" style="padding:80px; text-align:center; color:var(--text-muted)">正在加载分享内容...</div>

    <div v-else-if="errorMsg" style="max-width:460px; margin:80px auto; padding:28px; background:#fff; border-radius:14px; border:1px solid var(--border); text-align:center; box-shadow:var(--shadow)">
      <div style="font-size:16px; font-weight:700; margin-bottom:8px">无法访问该分享</div>
      <div class="small muted">{{ errorMsg }}</div>
    </div>

    <!-- 授权码验证门禁（未通过时不暴露任何数据与甲方页面） -->
    <div v-else-if="isLocked" class="share-gate-wrap">
      <form class="share-gate-card" @submit.prevent="submitShareAuth">
        <div class="share-gate-icon"><KeyRound :size="24" /></div>
        <h2 style="margin:0 0 4px; font-size:19px; color:#0f172a">{{ data?.houseName || '装修清单' }}</h2>
        <div v-if="data?.title" class="small muted" style="margin-bottom:14px">{{ data.title }} · 只读协作视图</div>
        <div style="display:flex; flex-direction:column; gap:10px; text-align:left">
          <div class="form-field">
            <label>你的称呼 / 单位（选填，用于记录确认与操作日志）</label>
            <input v-model="gateName" placeholder="如：张工 / 李设计师 / 家人" maxlength="40" />
          </div>
          <div class="form-field">
            <label>访问授权码 *</label>
            <input v-model="gateCode" type="password" placeholder="请输入甲方提供的授权码" autofocus autocomplete="off" style="font-family:monospace; letter-spacing:0.12em" />
          </div>
          <div v-if="gateError" class="small" style="color:#dc2626; font-weight:600">{{ gateError }}</div>
          <button type="submit" class="btn btn-primary" style="width:100%; margin-top:4px; padding:10px" :disabled="gateLoading">
            {{ gateLoading ? '验证中...' : '验证并进入只读页面' }}
          </button>
        </div>
        <div class="small muted" style="margin-top:14px; font-size:11px; line-height:1.5">
          登录状态长期记住，仅在甲方重置授权码后需重新验证<br />
          仅可查看授权范围内的内容与标记施工进度，无甲方后台权限
        </div>
      </form>
    </div>

    <main v-else style="width:100%; max-width:100%; margin:0; padding:12px 18px 16px; flex:1; min-height:0; display:flex; flex-direction:column; overflow:hidden">
      <!-- 实时轮询检测到新改动时的即时通知条 -->
      <div v-if="liveChanges.length" class="live-diff-banner">
        <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0">
          <BellRing :size="15" style="color:#0284c7; flex-shrink:0" />
          <strong>刚刚有新改动</strong>
          <button
            v-for="chg in liveChanges"
            :key="chg.key"
            type="button"
            class="live-diff-chip"
            :disabled="!chg.itemGroup"
            @click="jumpToLiveChange(chg)"
          >
            <span v-if="chg.groupName" style="opacity:0.75">{{ chg.groupName }} · </span>{{ chg.text }}
          </button>
        </div>
        <button
          type="button"
          class="btn btn-sm btn-icon"
          aria-label="知道了"
          style="background:#fff; border:1px solid rgba(2,132,199,0.22); color:#0369a1"
          @click="liveChanges = []"
        >
          <X :size="14" />
        </button>
      </div>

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

      <!-- 装修进度时间轴（与甲方统一视觉，完整体现各阶段备注） -->
      <StageStepper
        v-if="data?.stages?.length"
        :stages="data.stages"
        :current-stage="data.currentStage || ''"
        :readonly="true"
      />

      <!-- 菜单标签 + 搜索 + 视图切换 -->
      <div style="flex-shrink:0; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:10px">
        <div class="chips">
          <button
            v-for="g in groups"
            :key="g.code"
            class="chip"
            :class="{ active: !isDocsTab && activeGroup?.code === g.code }"
            style="padding:5px 12px; font-size:13px; display:inline-flex; align-items:center"
            @click="activeCode = g.code"
          >
            <span>{{ g.name }}</span>
            <span style="opacity:0.75; margin-left:3px; font-size:11.5px">({{ groupCountMap[g.code] || 0 }})</span>
            <span v-if="groupRecentMap[g.code]" class="tab-update-badge" :title="`近 ${recentDays} 天有 ${groupRecentMap[g.code]} 项更新`">
              {{ groupRecentMap[g.code] }}
            </span>
          </button>
          <button
            v-if="data?.allowDocs"
            class="chip"
            :class="{ active: isDocsTab }"
            style="padding:5px 12px; font-size:13px; display:inline-flex; align-items:center; gap:4px"
            @click="activeCode = DOCS_TAB_CODE"
          >
            <FolderOpen :size="14" />
            <span>文档与图纸</span>
            <span style="opacity:0.75; font-size:11.5px">({{ docs.length }})</span>
          </button>
        </div>

        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap">
          <div class="search-box" style="min-width:200px; max-width:240px">
            <Search :size="14" class="search-icon" />
            <input v-model="keyword" :placeholder="isDocsTab ? '搜索文件名 / 标签 / 项目...' : '搜索名称 / 型号 / 位置...'" style="padding:6px 10px 6px 32px; font-size:12.5px" />
          </div>
          <button class="btn btn-sm" :class="{ 'btn-primary': viewMode === 'table' }" @click="setViewMode('table')">
            <List :size="13" /> 表格
          </button>
          <button class="btn btn-sm" :class="{ 'btn-primary': viewMode === 'card' }" @click="setViewMode('card')">
            <LayoutGrid :size="13" /> 卡片
          </button>
        </div>
      </div>

      <!-- 文档与图纸视图（只读：预览 / 定位 / 下载） -->
      <template v-if="isDocsTab">
        <div class="card" style="flex-shrink:0; padding:9px 16px; margin-bottom:10px; display:flex; align-items:center; flex-wrap:wrap; gap:18px; font-size:13px">
          <div>
            <span class="small muted">当前菜单：</span>
            <strong style="color:var(--primary)">文档与图纸</strong>
          </div>
          <div>
            <span class="small muted">数量：</span>
            <strong class="num">{{ filteredDocs.length }} 项</strong>
          </div>
          <div class="small muted">{{ countDoc }} 份文档 · {{ countLink }} 个链接 · {{ countAtt }} 份项目附件</div>
        </div>

        <div class="chips" style="margin-bottom:4px; flex-shrink:0">
          <button
            v-for="t in docFilterOptions"
            :key="t"
            class="chip"
            :class="{ active: docFilter === t }"
            @click="docFilter = t"
          >{{ t }}</button>
        </div>

        <div v-if="viewMode === 'card'" class="scroll-region">
          <Transition name="chip-swap" mode="out-in">
          <div :key="docFilter">
            <div v-if="!filteredDocs.length" class="card card-pad td-center muted" style="padding:40px">
              当前分类暂无文件或链接
            </div>
            <div v-else class="device-grid">
              <div v-for="doc in filteredDocs" :key="doc.key || (doc.source + '-' + doc.id)" class="device-card">
                <div style="display:flex; gap:10px; align-items:flex-start">
                  <div
                    v-if="isDocImage(doc)"
                    style="width:72px; height:72px; border-radius:8px; overflow:hidden; border:1px solid var(--border); flex-shrink:0; cursor:pointer"
                    @click="openDocPreview(doc)"
                  >
                    <img :src="fileUrl(doc.url)" :alt="doc.fileName" style="width:100%; height:100%; object-fit:cover; display:block" />
                  </div>
                  <div
                    v-else
                    style="width:50px; height:50px; border-radius:10px; background:var(--primary-soft); color:var(--primary); display:flex; align-items:center; justify-content:center; flex-shrink:0; cursor:pointer"
                    @click="openDocPreview(doc)"
                  >
                    <Link2 v-if="doc.source === 'LINK'" :size="22" style="color:#7c3aed" />
                    <FileSpreadsheet v-else-if="docKind(doc) === 'excel'" :size="24" style="color:#16a34a" />
                    <FileCode v-else-if="docKind(doc) === 'cad'" :size="24" style="color:#7c3aed" />
                    <FileText v-else-if="docKind(doc) === 'pdf'" :size="24" style="color:#dc2626" />
                    <FileText v-else :size="24" />
                  </div>

                  <div style="flex:1; min-width:0">
                    <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap">
                      <span class="badge badge-blue">{{ doc.docType }}</span>
                      <span v-if="doc.source === 'LINK'" class="badge" style="background:#f3e8ff; color:#7c3aed">外链</span>
                      <span v-else-if="doc.source === 'ITEM_ATTACHMENT'" class="badge badge-teal">项目附件</span>
                      <span v-else class="badge badge-slate">独立文档</span>
                      <span v-if="doc.source !== 'LINK'" class="small muted">{{ fmtSize(doc.fileSize) }}</span>
                    </div>

                    <div class="bold" style="word-break:break-all; margin-top:4px; line-height:1.35; cursor:pointer" @click="openDocPreview(doc)">{{ doc.fileName }}</div>
                    <div v-if="doc.source === 'LINK'" class="small muted" style="word-break:break-all; margin-top:2px">{{ doc.url }}</div>
                    <div v-else-if="doc.source === 'ITEM_ATTACHMENT'" class="small" style="margin-top:3px; color:var(--primary)">
                      关联：{{ doc.itemGroupName }} · {{ doc.itemName }}
                    </div>
                    <div v-if="doc.note && doc.note !== doc.fileName" class="small muted" style="margin-top:2px">{{ doc.note }}</div>
                  </div>
                </div>

                <div class="device-card-foot">
                  <div style="display:flex; gap:6px; flex-wrap:wrap">
                    <a v-if="doc.source === 'LINK'" :href="doc.url" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary" style="text-decoration:none">
                      <ExternalLink :size="13" /> 打开链接
                    </a>
                    <template v-else>
                      <button class="btn btn-sm" @click="openDocPreview(doc)">
                        <Eye :size="13" /> 预览
                      </button>
                      <a :href="downloadUrl(doc.url)" :download="doc.fileName" class="btn btn-sm" style="text-decoration:none">
                        <Download :size="13" /> 下载
                      </a>
                      <button
                        v-if="doc.source === 'ITEM_ATTACHMENT'"
                        class="btn btn-sm btn-primary"
                        @click="locateDocItem(doc)"
                      >
                        <Navigation :size="12" /> 定位
                      </button>
                    </template>
                  </div>
                </div>
              </div>
            </div>
          </div>
          </Transition>
        </div>

        <div v-else class="card table-card-fill">
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style="width:120px">标签</th>
                  <th style="min-width:240px">名称 / 链接地址</th>
                  <th style="width:96px">来源</th>
                  <th style="width:180px">关联项目 / 备注</th>
                  <th class="td-right" style="width:90px">大小</th>
                  <th class="td-right" style="width:210px">操作</th>
                </tr>
              </thead>
              <Transition name="chip-swap" mode="out-in">
              <tbody :key="docFilter">
                <tr v-for="doc in filteredDocs" :key="doc.key || (doc.source + '-' + doc.id)">
                  <td style="white-space:nowrap"><span class="badge badge-blue">{{ doc.docType }}</span></td>
                  <td>
                    <div style="display:flex; align-items:center; gap:7px">
                      <Link2 v-if="doc.source === 'LINK'" :size="15" style="color:#7c3aed; flex-shrink:0" />
                      <FileSpreadsheet v-else-if="docKind(doc) === 'excel'" :size="15" style="color:#16a34a; flex-shrink:0" />
                      <FileCode v-else-if="docKind(doc) === 'cad'" :size="15" style="color:#7c3aed; flex-shrink:0" />
                      <FileText v-else-if="docKind(doc) === 'pdf'" :size="15" style="color:#dc2626; flex-shrink:0" />
                      <FileText v-else :size="15" style="color:#64748b; flex-shrink:0" />
                      <div style="min-width:0">
                        <a v-if="doc.source === 'LINK'" :href="doc.url" target="_blank" rel="noopener noreferrer" class="bold" style="color:#6d28d9; text-decoration:none; word-break:break-all">{{ doc.fileName }}</a>
                        <span v-else class="bold" style="cursor:pointer; word-break:break-all" @click="openDocPreview(doc)">{{ doc.fileName }}</span>
                        <div v-if="doc.source === 'LINK'" class="small muted" style="word-break:break-all">{{ doc.url }}</div>
                      </div>
                    </div>
                  </td>
                  <td style="white-space:nowrap">
                    <span v-if="doc.source === 'LINK'" class="badge" style="background:#f3e8ff; color:#7c3aed">外链</span>
                    <span v-else-if="doc.source === 'ITEM_ATTACHMENT'" class="badge badge-teal">项目附件</span>
                    <span v-else class="badge badge-slate">独立文档</span>
                  </td>
                  <td class="small">
                    <div v-if="doc.source === 'ITEM_ATTACHMENT'" style="color:var(--primary)">{{ doc.itemGroupName }} · {{ doc.itemName }}</div>
                    <div v-if="doc.note && doc.note !== doc.fileName" class="muted">{{ doc.note }}</div>
                    <span v-if="doc.source !== 'ITEM_ATTACHMENT' && (!doc.note || doc.note === doc.fileName)" class="muted">—</span>
                  </td>
                  <td class="td-right num small muted" style="white-space:nowrap">{{ doc.source === 'LINK' ? '—' : fmtSize(doc.fileSize) }}</td>
                  <td class="td-right" style="white-space:nowrap">
                    <div style="display:inline-flex; gap:5px; align-items:center">
                      <a v-if="doc.source === 'LINK'" :href="doc.url" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary" style="text-decoration:none"><ExternalLink :size="12" /> 打开</a>
                      <template v-else>
                        <button class="btn btn-sm" @click="openDocPreview(doc)"><Eye :size="12" /> 预览</button>
                        <a :href="downloadUrl(doc.url)" :download="doc.fileName" class="btn btn-sm" style="text-decoration:none"><Download :size="12" /> 下载</a>
                        <button v-if="doc.source === 'ITEM_ATTACHMENT'" class="btn btn-sm btn-primary" @click="locateDocItem(doc)"><Navigation :size="12" /> 定位</button>
                      </template>
                    </div>
                  </td>
                </tr>
                <tr v-if="!filteredDocs.length">
                  <td colspan="6" class="td-center muted" style="padding:36px">当前分类暂无文件或链接</td>
                </tr>
              </tbody>
              </Transition>
            </table>
          </div>
        </div>
      </template>

      <template v-else>
      <!-- 当前菜单汇总条 -->
      <div class="card" style="flex-shrink:0; padding:9px 16px; margin-bottom:4px; display:flex; align-items:center; flex-wrap:wrap; gap:18px; font-size:13px">
        <div>
          <span class="small muted">当前菜单：</span>
          <strong style="color:var(--primary)">{{ activeGroup?.name }}</strong>
        </div>
        <div>
          <span class="small muted">数量：</span>
          <strong class="num">{{ summaryStats.count }}<span v-if="hasActiveAckFilter || keyword.trim()" class="muted" style="font-weight:400"> / {{ allActiveItems.length }}</span> 项</strong>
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
          <span class="recent-dot" /> 近{{ recentDays }}天待确认 {{ recentCount }} 项
        </div>
      </div>

      <!-- 施工与确认状态筛选栏（支持按「未 / 已」组合筛选） -->
      <div v-if="ackStatuses.length" class="ack-filter-bar">
        <button type="button" class="chip" :class="{ active: !hasActiveAckFilter }" style="padding:3px 10px; font-size:12px" @click="resetAckFilters">
          全部 ({{ allActiveItems.length }})
        </button>
        <button
          v-if="recentDays > 0"
          type="button"
          class="chip"
          :class="{ active: ackFilterOnlyPending }"
          style="padding:3px 10px; font-size:12px"
          @click="ackFilterOnlyPending = !ackFilterOnlyPending"
        >
          待处理置顶 ({{ pendingCountInGroup }})
        </button>
        <div class="ack-mode-seg" role="tablist" aria-label="状态筛选模式">
          <button type="button" :class="{ active: ackFilterMode === 'missing' }" @click="ackFilterMode = 'missing'">未完成</button>
          <button type="button" :class="{ active: ackFilterMode === 'has' }" @click="ackFilterMode = 'has'">已完成</button>
        </div>
        <button
          v-for="st in ackStatuses"
          :key="st.key"
          type="button"
          class="ack-tag-btn"
          :class="['ack-c-' + (st.color || 'blue'), { 'is-active': isAckFilterChipActive(st.key) }]"
          @click="toggleAckFilterChip(st.key)"
        >
          {{ ackFilterLabel(st) }} ({{ ackFilterCount(st) }})
        </button>
        <template v-if="activeAckFilterBadges.length">
          <span class="small muted" style="margin-left:4px">已选：</span>
          <button
            v-for="b in activeAckFilterBadges"
            :key="b.id"
            type="button"
            class="badge badge-blue"
            style="border:none; cursor:pointer; gap:3px"
            title="点击移除该条件"
            @click="removeAckFilterBadge(b)"
          >{{ b.text }} ×</button>
        </template>
      </div>

      <!-- 卡片视图（内部滚动，统一留足 hover 空间避免阴影被裁切） -->
      <div v-if="viewMode === 'card'" class="scroll-region">
        <div v-if="!activeItems.length" class="card card-pad td-center muted" style="padding:40px">
          当前筛选条件下暂无匹配项目
          <div v-if="hasActiveAckFilter" style="margin-top:10px">
            <button type="button" class="btn btn-sm" @click="resetAckFilters">重置状态筛选</button>
          </div>
        </div>
        <div v-else class="device-grid" style="grid-template-columns:repeat(auto-fill, minmax(340px, 1fr)); gap:14px">
        <div v-for="it in activeItems" :key="it.id" :data-item-id="it.id" class="device-card row-clickable" :class="{ 'card-pinned': it.isPinned, 'card-accept-pending': it.acceptState === 'PENDING', 'card-accept-approved': it.acceptState === 'APPROVED', 'card-recent': !it.isPinned && it.acceptState !== 'PENDING' && it.acceptState !== 'APPROVED' && isItemRecent(it), 'locate-highlight': highlightItemId === it.id }" style="padding:18px; gap:12px" @click="onRowClick($event, it)">
          <div class="device-card-head">
            <div style="min-width:0; flex:1">
              <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:4px">
                <span v-if="it.isPinned" class="pin-badge"><Pin :size="10" /> 已置顶<template v-if="it.pinnedBy"> · {{ it.pinnedBy }}</template></span>
                <span v-if="isItemRecent(it)" class="recent-badge"><span class="recent-dot" /> {{ `近${recentDays}天更新` }}</span>
                <span v-if="canSee('location') && it.location" class="badge badge-blue">{{ it.location }}</span>
                <span v-if="canSee('category') && it.category" class="badge badge-slate">{{ it.category }}</span>
                <span v-if="showCardStatus && it.status" :class="statusBadgeClass(it.status)">{{ it.status }}</span>
                <button
                  type="button"
                  class="pin-btn"
                  :class="{ 'is-pinned': it.isPinned }"
                  style="margin-left:auto"
                  :title="it.isPinned ? '取消置顶' : '手动置顶此项'"
                  @click.stop="togglePinItem(it, !it.isPinned)"
                >
                  <Pin :size="11" /> {{ it.isPinned ? '取消置顶' : '置顶' }}
                </button>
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

          <div v-if="ackStatuses.length" class="ack-bar" :class="{ 'is-acked': isItemAcked(it) }" @click.stop>
            <ItemCollabBar
              :item="it"
              mode="share"
              :ack-statuses="ackStatuses"
              :pending-key="ackPendingKey"
              @toggle="(item, k, chk) => ackItem(item, k, chk)"
              @clear="item => unackItem(item)"
              @request-accept="item => requestAcceptItem(item)"
              @cancel-accept="item => cancelAcceptItem(item)"
            />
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
              <tr v-for="(it, idx) in activeItems" :key="it.id" :data-item-id="it.id" class="row-clickable" :class="{ 'row-pinned': it.isPinned, 'row-accept-pending': it.acceptState === 'PENDING', 'row-accept-approved': it.acceptState === 'APPROVED', 'row-recent': !it.isPinned && isItemRecent(it), 'locate-highlight': highlightItemId === it.id }" :style="!it.isPinned && !isItemRecent(it) && idx % 2 === 1 ? 'background:#fafcff' : ''" @click="onRowClick($event, it)">
                <td v-if="canSee('category')" style="white-space:nowrap"><span class="badge badge-slate">{{ it.category }}</span></td>
                <td v-if="canSee('location')" class="muted" style="white-space:nowrap">{{ it.location }}</td>
                <td style="min-width:210px; max-width:300px; line-height:1.45">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap">
                    <span v-if="it.isPinned" class="pin-badge" style="padding:1px 6px; font-size:10px"><Pin :size="9" /> 置顶</span>
                    <span style="font-weight:600; color:#0f172a">{{ it.name }}</span>
                    <span v-if="isItemRecent(it)" class="recent-badge"><span class="recent-dot" /> {{ `近${recentDays}天` }}</span>
                    <button type="button" class="pin-btn" :class="{ 'is-pinned': it.isPinned }" style="padding:1px 6px; font-size:10px" @click.stop="togglePinItem(it, !it.isPinned)">
                      <Pin :size="9" /> {{ it.isPinned ? '取消' : '置顶' }}
                    </button>
                  </div>
                  <div v-if="it.updatedAt" class="meta-updated" :class="{ 'is-recent': isItemRecent(it) }" :title="'最近修改：' + formatDateTime(it.updatedAt)">
                    <Clock :size="11" /> {{ formatRelativeTime(it.updatedAt) }}
                  </div>
                  <div v-if="ackStatuses.length" style="margin-top:4px" @click.stop>
                    <ItemCollabBar
                      :item="it"
                      mode="share"
                      :compact="true"
                      :ack-statuses="ackStatuses"
                      :pending-key="ackPendingKey"
                      @toggle="(item, k, chk) => ackItem(item, k, chk)"
                      @clear="item => unackItem(item)"
                      @request-accept="item => requestAcceptItem(item)"
                      @cancel-accept="item => cancelAcceptItem(item)"
                    />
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
      </template>
    </main>

    <ItemDetailModal
      :visible="Boolean(detailItem)"
      :item="detailItem"
      :template="activeTemplate"
      :readonly="true"
      :show-recent="recentDays > 0"
      :recent-days="recentDays"
      :allow-columns="data?.allowColumns || []"
      :allow-ack="ackStatuses.length > 0"
      collab-mode="share"
      :ack-statuses="ackStatuses"
      :ack-info="itemAck(detailItem)"
      :pending-key="ackPendingKey"
      @close="detailItem = null"
      @preview="att => previewImg = att"
      @ack="(it, st, chk) => ackItem(it, st, chk)"
      @unack="it => unackItem(it)"
      @pin="(it, p) => togglePinItem(it, p)"
      @request-accept="it => requestAcceptItem(it)"
      @cancel-accept="it => cancelAcceptItem(it)"
    />

    <AcceptRequestModal
      :visible="Boolean(acceptModalItem)"
      :item="acceptModalItem"
      :token="token"
      :auth-token="shareAuthToken"
      :visitor-name="visitorName"
      @close="acceptModalItem = null"
      @submitted="onAcceptSubmitted"
      @files-changed="onAcceptFilesChanged"
      @preview="f => previewImg = f"
      @toast="msg => showShareToast(msg)"
    />

    <!-- 分享范围操作日志弹窗（不暴露甲方后台） -->
    <Teleport to="body">
      <div v-if="auditOpen" class="modal-mask" style="z-index: 1040" @click.self="auditOpen = false">
        <div class="modal-box" style="max-width:680px; width:94%">
          <div class="modal-head">
            <h3 style="margin:0; font-size:16px">操作日志（本分享可见范围）</h3>
            <div style="display:flex; gap:6px; align-items:center">
              <button type="button" class="btn btn-sm" :disabled="auditLoading" @click="openShareAudit"><RefreshCw :size="12" :class="{ 'spin-icon': auditLoading }" /> 刷新</button>
              <button type="button" class="btn btn-sm btn-icon" @click="auditOpen = false"><X :size="16" /></button>
            </div>
          </div>
          <div class="modal-body" style="max-height:66vh; overflow-y:auto; display:flex; flex-direction:column; gap:7px">
            <div v-if="auditLoading" class="small muted" style="text-align:center; padding:24px">正在加载操作日志...</div>
            <div v-else-if="!auditLogs.length" class="small muted" style="text-align:center; padding:24px">暂无操作记录</div>
            <div v-for="lg in auditLogs" :key="lg.id" class="audit-row">
              <div style="min-width:0; flex:1">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap">
                  <span class="badge" :class="lg.actorType === 'OWNER' ? 'badge-blue' : 'badge-teal'" style="font-size:10px">{{ lg.actorType === 'OWNER' ? '甲方' : '分享方' }}</span>
                  <strong class="small">{{ lg.actorName }}</strong>
                  <span class="badge badge-slate" style="font-size:10px">{{ auditActionLabel(lg.action) }}</span>
                  <span v-if="lg.targetName" class="small" style="color:var(--primary)">{{ lg.targetName }}</span>
                </div>
                <div v-if="lg.detail" class="small muted" style="margin-top:2px">{{ lg.detail }}</div>
              </div>
              <span class="small muted num" style="flex-shrink:0; font-size:11px">{{ formatDateTime(lg.createdAt) }}</span>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <Lightbox :image="previewImg" @close="previewImg = null" />
    <div v-if="shareToast" class="toast success" style="z-index:1300; top:auto; right:auto; bottom:24px; left:50%; transform:translateX(-50%)">{{ shareToast }}</div>
  </div>
</template>
