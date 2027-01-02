<script setup>
import { ref, computed, defineAsyncComponent, onMounted, onUnmounted, nextTick } from 'vue'
import { LayoutDashboard, Sparkles, FileText, X, Settings2, Home, FolderOpen, KeyRound, LogOut, Ticket, LayoutTemplate, Share2, ChevronDown, Check, Menu, Milestone, Eye, ScrollText } from 'lucide-vue-next'
import { resolveMenuIcon } from './menuIcons.js'
import { api, fmtMoney, getToken, setToken, setOnUnauthorized } from './api.js'
import { parseExtra, evalColumnFormula } from './templateUtils.js'
import { cloneDefaultStages, parseStages, resolveCurrentStageIndex } from './stages.js'
import AuthView from './components/AuthView.vue'
import PublicShareView from './components/PublicShareView.vue'
import DashboardView from './components/DashboardView.vue'
import ExtCostView from './components/ExtCostView.vue'
import DeviceView from './components/DeviceView.vue'
import DocView from './components/DocView.vue'
const AiView = defineAsyncComponent(() => import('./components/AiView.vue'))
const ReportView = defineAsyncComponent(() => import('./components/ReportView.vue'))
import ItemModal from './components/ItemModal.vue'
import CategoryModal from './components/CategoryModal.vue'
import GroupModal from './components/GroupModal.vue'
import TemplateModal from './components/TemplateModal.vue'
import ShareModal from './components/ShareModal.vue'
import HouseModal from './components/HouseModal.vue'
import StageModal from './components/StageModal.vue'
import AuditLogModal from './components/AuditLogModal.vue'
import SpendPill from './components/SpendPill.vue'
import ThemePicker from './components/ThemePicker.vue'
import { THEMES, getSavedTheme, applyTheme } from './themes.js'
import InviteModal from './components/InviteModal.vue'
import Lightbox from './components/Lightbox.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import { askConfirm } from './confirm.js'

const shareToken = ref(new URLSearchParams(window.location.search).get('share') || '')
const currentUser = ref(null)
const authReady = ref(false)

const activeTab = ref('dash')
const highlightItemId = ref(null)
let highlightTimer = null
const houses = ref([])
const activeHouseId = ref(Number(localStorage.getItem('reno_active_house_id')) || null)
const summary = ref(null)
const groups = ref([])
const templates = ref([])
const categories = ref([])
const allItems = ref([])
const changeLogs = ref([])
const loading = ref(false)

const modalVisible = ref(false)
const editingItem = ref(null)
const modalDefaultGroup = ref('DEVICE')
const catModalVisible = ref(false)
const catDefaultGroup = ref('DEVICE')
const groupModalVisible = ref(false)
const templateModalVisible = ref(false)
const shareModalVisible = ref(false)
const houseModalVisible = ref(false)
const stageModalVisible = ref(false)
const auditModalVisible = ref(false)
const auditShareLink = ref(null)
const activeThemeId = ref(getSavedTheme())
function pickMobileTheme(id) {
  activeThemeId.value = applyTheme(id)
}
function openAuditLog(shareLink = null) {
  auditShareLink.value = shareLink
  auditModalVisible.value = true
}
const houseMenuOpen = ref(false)
const spendPopoverOpen = ref(false)
const viewersPopoverOpen = ref(false)
const shareViewers = ref({ totalOnline: 0, uniqueOnlineIps: 0, online: [], byLink: {} })
let viewersHideTimer = null
let viewersPollTimer = null

function openViewersPopover() {
  clearTimeout(viewersHideTimer)
  viewersPopoverOpen.value = true
  houseMenuOpen.value = false
  spendPopoverOpen.value = false
  userMenuOpen.value = false
  fetchShareViewers()
}
function scheduleHideViewersPopover() {
  clearTimeout(viewersHideTimer)
  viewersHideTimer = setTimeout(() => {
    viewersPopoverOpen.value = false
  }, 200)
}
async function fetchShareViewers() {
  if (!currentUser.value || !activeHouseId.value || shareToken.value) return
  try {
    const res = await api.getHouseShareViewers(activeHouseId.value)
    if (res) shareViewers.value = res
  } catch {}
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
const userMenuOpen = ref(false)
const mobileMenuOpen = ref(false)
const mobileSpendOpen = ref(false)
let spendHideTimer = null

function openSpendPopover() {
  clearTimeout(spendHideTimer)
  spendPopoverOpen.value = true
  houseMenuOpen.value = false
  userMenuOpen.value = false
}

function scheduleHideSpendPopover() {
  clearTimeout(spendHideTimer)
  spendHideTimer = setTimeout(() => {
    spendPopoverOpen.value = false
  }, 180)
}
const inviteModalVisible = ref(false)
const pwdModalVisible = ref(false)
const pwdForm = ref({ oldPassword: '', newPassword: '' })
const previewImg = ref(null)

const logModalVisible = ref(false)
const logForm = ref({ scope: '', oldPlan: '', oldPrice: '', newPlan: '', newPrice: '', note: '' })

const toast = ref({ show: false, text: '', type: 'info' })
let toastTimer = null

const isAdmin = computed(() => currentUser.value?.role === 'ADMIN')
const currentHouse = computed(() => houses.value.find(h => h.id === activeHouseId.value) || houses.value[0] || null)
const currentHouseName = computed(() => currentHouse.value?.name || '我的装修项目')
const houseStages = computed(() => parseStages(currentHouse.value?.stagesJson))
const currentStageKey = computed(() => currentHouse.value?.currentStage || '')
const currentStageIdx = computed(() => resolveCurrentStageIndex(houseStages.value, currentStageKey.value))
const currentStageName = computed(() => currentStageIdx.value >= 0 ? houseStages.value[currentStageIdx.value].name : '')

function onStagesSaved(updatedHouse) {
  if (!updatedHouse?.id) return
  const idx = houses.value.findIndex(h => h.id === updatedHouse.id)
  if (idx >= 0) {
    houses.value[idx] = { ...houses.value[idx], stagesJson: updatedHouse.stagesJson, currentStage: updatedHouse.currentStage }
  }
}

async function handleSelectStage(stage) {
  if (!currentHouse.value?.id || !stage?.key) return
  try {
    const updated = await api.updateHouseStages(currentHouse.value.id, {
      stages: houseStages.value,
      currentStage: stage.key
    })
    onStagesSaved(updated)
    notify(`已切换当前装修阶段为「${stage.name}」`, 'success')
  } catch (e) {
    notify(e.message, 'error')
  }
}

async function handleApplyDefaultStages() {
  if (!currentHouse.value?.id) return
  try {
    const defaults = cloneDefaultStages()
    const updated = await api.updateHouseStages(currentHouse.value.id, {
      stages: defaults,
      currentStage: defaults[0].key
    })
    onStagesSaved(updated)
    notify('已导入默认 10 阶段模板，点击任意步骤即可切换', 'success')
  } catch (e) {
    notify(e.message, 'error')
  }
}

const pendingAcceptByGroup = computed(() => {
  const map = {}
  for (const it of allItems.value) {
    if (String(it.acceptState || '').toUpperCase() === 'PENDING') {
      map[it.itemGroup] = (map[it.itemGroup] || 0) + 1
    }
  }
  return map
})

const navItems = computed(() => {
  const dynamic = groups.value.map(g => ({
    id: 'grp:' + g.code,
    code: g.code,
    label: g.name.slice(0, 4),
    full: g.name,
    viewType: g.viewType || 'TABLE',
    pendingCount: pendingAcceptByGroup.value[g.code] || 0,
    icon: resolveMenuIcon(g.icon, g.viewType)
  }))
  return [
    { id: 'dash', label: '总览', full: '预算总览', pendingCount: 0, icon: LayoutDashboard },
    ...dynamic,
    { id: 'docs', label: '文档', full: '文档与图纸', pendingCount: 0, icon: FolderOpen },
    { id: 'ai', label: 'AI 助手', full: 'AI 助手', pendingCount: 0, icon: Sparkles },
    { id: 'report', label: 'PDF', full: '变更与 PDF', pendingCount: 0, icon: FileText }
  ]
})

const activeGroup = computed(() => {
  if (!activeTab.value.startsWith('grp:')) return null
  const code = activeTab.value.slice(4)
  return groups.value.find(g => g.code === code) || null
})

const activeGroupTemplate = computed(() => {
  const tid = activeGroup.value?.templateId
  if (!tid) return null
  return templates.value.find(t => t.id === tid) || null
})

const SECTION_COLORS = ['#38bdf8', '#4ade80', '#fbbf24', '#c084fc', '#fb7185', '#2dd4bf']

function itemTotalForGroup(item, tpl) {
  const settlementCols = (tpl?.columns || []).filter(c => c.isSettlement && (c.type === 'money' || c.type === 'formula'))
  if (settlementCols.length) {
    let sum = 0
    let hasVal = false
    const ex = parseExtra(item.extraJson)
    for (const col of settlementCols) {
      const val = col.type === 'formula' ? evalColumnFormula(col, item) : Number(ex[col.key])
      if (val !== null && val !== undefined && Number.isFinite(val)) {
        sum += val
        hasVal = true
      }
    }
    if (hasVal) return sum
  }
  return Number(item.effectiveTotal || 0)
}

const groupSpendStats = computed(() => {
  return groups.value.map((g, idx) => {
    const tpl = g.templateId ? templates.value.find(t => t.id === g.templateId) : null
    const list = allItems.value.filter(i => i.itemGroup === g.code)
    let total = 0
    let paid = 0
    let remaining = 0
    for (const it of list) {
      const t = itemTotalForGroup(it, tpl)
      const p = Number(it.paidAmount || 0)
      total += t
      paid += p
      remaining += Math.max(t - p, 0)
    }
    const pct = total > 0 ? Math.min(100, (paid / total) * 100) : 0
    const hasSettlement = (tpl?.columns || []).some(c => c.isSettlement && (c.type === 'money' || c.type === 'formula'))
    return {
      code: g.code,
      name: g.name,
      total,
      paid,
      remaining,
      pct,
      hasSettlement,
      color: SECTION_COLORS[idx % SECTION_COLORS.length]
    }
  })
})

const overallTotal = computed(() => groupSpendStats.value.reduce((s, g) => s + g.total, 0))
const overallPaid = computed(() => groupSpendStats.value.reduce((s, g) => s + g.paid, 0))
const remainingAmount = computed(() => groupSpendStats.value.reduce((s, g) => s + g.remaining, 0))
const paidPct = computed(() => {
  if (overallTotal.value <= 0) return 0
  return Math.min(100, (overallPaid.value / overallTotal.value) * 100)
})

const activeGroupItems = computed(() => {
  if (!activeGroup.value) return []
  return allItems.value.filter(i => i.itemGroup === activeGroup.value.code)
})

const extItems = computed(() => {
  const devCodes = new Set(
    groups.value
      .filter(g => g.code === 'DEVICE' || g.code === 'HARDWARE' || g.viewType === 'CARD')
      .map(g => g.code)
  )
  return allItems.value.filter(i => !devCodes.has(i.itemGroup))
})
const deviceItems = computed(() => {
  const devCodes = new Set(
    groups.value
      .filter(g => g.code === 'DEVICE' || g.code === 'HARDWARE' || g.viewType === 'CARD')
      .map(g => g.code)
  )
  return allItems.value.filter(i => devCodes.has(i.itemGroup))
})

function notify(text, type = 'info') {
  toast.value = { show: true, text, type }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value.show = false }, 3200)
}

setOnUnauthorized(() => {
  currentUser.value = null
})

async function onAuthenticated(user) {
  currentUser.value = user
  activeHouseId.value = null
  activeTab.value = 'dash'
  await refreshAll()
}

async function logout() {
  try { await api.logout() } catch {}
  setToken('')
  currentUser.value = null
}

async function submitChangePwd() {
  try {
    await api.changePassword(pwdForm.value)
    pwdModalVisible.value = false
    pwdForm.value = { oldPassword: '', newPassword: '' }
    notify('密码已修改', 'success')
  } catch (e) {
    notify(e.message, 'error')
  }
}

async function loadHouses(selectId = null) {
  const list = await api.listHouses()
  houses.value = list
  if (selectId && list.some(h => h.id === selectId)) {
    activeHouseId.value = selectId
  } else if (!activeHouseId.value || !list.some(h => h.id === activeHouseId.value)) {
    activeHouseId.value = list[0]?.id || null
  }
  if (activeHouseId.value) {
    localStorage.setItem('reno_active_house_id', String(activeHouseId.value))
  }
}

async function refreshAll(selectHouseId = null) {
  if (!currentUser.value) return
  loading.value = true
  try {
    await loadHouses(selectHouseId)
    const hid = activeHouseId.value
    const [sum, grps, tpls, cats, items, logs] = await Promise.all([
      api.getSummary(hid),
      api.listGroups(hid),
      api.listTemplates(hid),
      api.listCategories(hid),
      api.listItems({ houseId: hid }),
      api.listChangeLogs(hid)
    ])
    summary.value = sum
    groups.value = grps
    templates.value = tpls
    categories.value = cats
    allItems.value = items
    changeLogs.value = logs
    fetchShareViewers()
    if (activeTab.value.startsWith('grp:') && !grps.some(g => g.code === activeTab.value.slice(4))) {
      activeTab.value = 'dash'
    }
  } catch (e) {
    if (currentUser.value) notify('加载数据失败：' + e.message, 'error')
  } finally {
    loading.value = false
  }
}

async function switchHouse(id) {
  activeHouseId.value = Number(id)
  localStorage.setItem('reno_active_house_id', String(activeHouseId.value))
  activeTab.value = 'dash'
  await refreshAll(activeHouseId.value)
}

function handleGoto(tab) {
  if (tab === 'ext') {
    const firstTable = groups.value.find(g => g.viewType !== 'CARD')
    if (firstTable) activeTab.value = 'grp:' + firstTable.code
  } else if (tab === 'device') {
    const firstCard = groups.value.find(g => g.viewType === 'CARD')
    if (firstCard) activeTab.value = 'grp:' + firstCard.code
  } else {
    activeTab.value = tab
  }
}

function openAdd(group) {
  editingItem.value = null
  modalDefaultGroup.value = group
  modalVisible.value = true
}

function openEdit(item) {
  editingItem.value = item
  modalDefaultGroup.value = item.itemGroup
  modalVisible.value = true
}

async function handleLocateItem({ itemGroup, itemId }) {
  if (itemGroup) {
    activeTab.value = 'grp:' + itemGroup
  }
  highlightItemId.value = null
  await nextTick()
  setTimeout(() => {
    highlightItemId.value = Number(itemId)
    const el = document.querySelector(`[data-item-id="${itemId}"]`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    clearTimeout(highlightTimer)
    highlightTimer = setTimeout(() => {
      highlightItemId.value = null
    }, 4000)
  }, 150)
}

function openManageCats(group) {
  catDefaultGroup.value = group
  catModalVisible.value = true
}

async function handleQuickPrice(item, field, value) {
  const prev = item[field] ?? null
  if (prev === value || (prev !== null && value !== null && Number(prev) === Number(value))) return
  try {
    const payload = {
      houseId: activeHouseId.value,
      itemGroup: item.itemGroup,
      category: item.category,
      location: item.location,
      name: item.name,
      model: item.model,
      quantity: Number(item.quantity || 1),
      unit: item.unit,
      unitPrice: field === 'unitPrice' ? value : item.unitPrice,
      paidAmount: field === 'paidAmount' ? value : item.paidAmount,
      status: item.status,
      vendorNote: item.vendorNote,
      bodySize: item.bodySize,
      cutoutSize: item.cutoutSize,
      powerWaterGas: item.powerWaterGas,
      plumbingPos: item.plumbingPos,
      sourceUrl: item.sourceUrl,
      remark: item.remark,
      extraJson: item.extraJson ?? null,
      sortOrder: item.sortOrder
    }
    await api.updateItem(item.id, payload)
    notify(value === null ? `已清空「${item.name}」的${field === 'paidAmount' ? '已付金额' : '单价'}` : `已更新「${item.name}」金额并重算总价`, 'success')
    await refreshAll()
  } catch (e) {
    notify(e.message, 'error')
  }
}

function replaceItemLocal(updated) {
  if (!updated?.id) return
  allItems.value = allItems.value.map(x => (x.id === updated.id ? updated : x))
}

async function handleOwnerCollab(item, statusKey, checked, silent = false) {
  if (!item?.id) return
  try {
    const updated = await api.toggleItemCollab(item.id, { status: statusKey, checked })
    replaceItemLocal(updated)
    if (!silent) {
      const labelMap = { SEEN: '已查看', CONFIRMED: '已确认', DONE: '已实施' }
      notify(checked ? `已同步「${item.name}」为「${labelMap[statusKey] || statusKey}」` : `已取消「${item.name}」的「${labelMap[statusKey] || statusKey}」`, 'success')
    }
  } catch (e) {
    if (!silent) notify(e.message, 'error')
  }
}

async function handleOwnerClearCollab(item) {
  if (!item?.id) return
  try {
    const updated = await api.clearItemCollab(item.id)
    replaceItemLocal(updated)
    notify(`已清空「${item.name}」的协作状态标记`, 'success')
  } catch (e) {
    notify(e.message, 'error')
  }
}

async function handleOwnerApproveAccept(item) {
  if (!item?.id) return
  const ok = await askConfirm(
    `确定将「${item.name}」标记为【验收通过】吗？通过后将锁定状态，任何人都无法再修改状态。`,
    { title: '确认验收通过', confirmText: '通过并锁定' }
  )
  if (!ok) return
  try {
    const updated = await api.decideItemAcceptance(item.id, { action: 'APPROVE', note: '甲方确认验收通过' })
    replaceItemLocal(updated)
    notify(`「${item.name}」已验收通过并锁定`, 'success')
  } catch (e) {
    notify(e.message, 'error')
  }
}

async function handleOwnerRejectAccept(item) {
  if (!item?.id) return
  const reason = window.prompt(`填写「${item.name}」验收不通过的原因（选填）：`, '')
  if (reason === null) return
  try {
    const updated = await api.decideItemAcceptance(item.id, { action: 'REJECT', note: reason.trim() })
    replaceItemLocal(updated)
    notify(`已驳回「${item.name}」验收申请`, 'success')
  } catch (e) {
    notify(e.message, 'error')
  }
}

async function handleOwnerTogglePin(item, pinned) {
  if (!item?.id) return
  try {
    const updated = await api.setItemPin(item.id, Boolean(pinned))
    replaceItemLocal(updated)
    notify(pinned ? `已置顶「${item.name}」` : `已取消置顶「${item.name}」`, 'success')
  } catch (e) {
    notify(e.message, 'error')
  }
}

async function handleDelete(item) {
  if (!(await askConfirm(`确定删除「${item.name}」吗？相关图片也会一并移除。`, { title: '删除项目', danger: true, confirmText: '删除' }))) return
  try {
    await api.deleteItem(item.id)
    notify('已删除', 'success')
    await refreshAll()
  } catch (e) {
    notify(e.message, 'error')
  }
}

async function saveLog() {
  if (!logForm.value.scope.trim()) {
    notify('请填写空间／品类', 'error')
    return
  }
  try {
    await api.createChangeLog({
      houseId: activeHouseId.value,
      ...logForm.value,
      oldPrice: logForm.value.oldPrice === '' ? null : Number(logForm.value.oldPrice),
      newPrice: logForm.value.newPrice === '' ? null : Number(logForm.value.newPrice)
    })
    logModalVisible.value = false
    logForm.value = { scope: '', oldPlan: '', oldPrice: '', newPlan: '', newPrice: '', note: '' }
    notify('已记录变更', 'success')
    await refreshAll()
  } catch (e) {
    notify(e.message, 'error')
  }
}

async function deleteLog(id) {
  if (!(await askConfirm('确定删除这条变更记录？', { title: '删除记录', danger: true, confirmText: '删除' }))) return
  try {
    await api.deleteChangeLog(id)
    await refreshAll()
  } catch (e) {
    notify(e.message, 'error')
  }
}

onMounted(async () => {
  if (shareToken.value) {
    authReady.value = true
    return
  }
  if (getToken()) {
    try {
      currentUser.value = await api.me()
      await refreshAll()
    } catch {
      setToken('')
      currentUser.value = null
    }
  }
  authReady.value = true
  viewersPollTimer = setInterval(() => {
    if (!document.hidden && currentUser.value && !shareToken.value) {
      fetchShareViewers()
      if (activeHouseId.value) {
        api.listItems({ houseId: activeHouseId.value }).then(list => {
          if (Array.isArray(list)) allItems.value = list
        }).catch(() => {})
      }
    }
  }, 15_000)
})

onUnmounted(() => {
  clearInterval(viewersPollTimer)
  clearTimeout(viewersHideTimer)
  clearTimeout(spendHideTimer)
})
</script>

<template>
  <PublicShareView v-if="shareToken" :token="shareToken" />

  <div v-else-if="!authReady" style="min-height:100vh; display:flex; align-items:center; justify-content:center; color:var(--text-muted)">
    加载中...
  </div>

  <AuthView v-else-if="!currentUser" @authenticated="onAuthenticated" />

  <div v-else class="app-shell top-nav-shell">
    <!-- Desktop Floating Top Dock -->
    <header class="top-dock-wrap no-print">
      <div class="top-dock">
        <!-- Left: House Switcher -->
        <div style="position:relative; flex-shrink:0">
          <button
            type="button"
            class="dock-house-btn"
            :title="currentHouseName"
            @click="houseMenuOpen = !houseMenuOpen; spendPopoverOpen = false; userMenuOpen = false"
          >
            <Home :size="15" style="color:#2563eb; flex-shrink:0" />
            <span class="dock-house-name">{{ currentHouseName }}</span>
            <ChevronDown :size="13" style="color:#64748b; flex-shrink:0; transition:transform 0.15s" :style="{ transform: houseMenuOpen ? 'rotate(180deg)' : 'none' }" />
          </button>

          <div v-if="houseMenuOpen" class="dock-popover" style="left:0; width:250px">
            <button
              v-for="h in houses"
              :key="h.id"
              type="button"
              class="dock-pop-item"
              :class="{ active: h.id === activeHouseId }"
              @click="houseMenuOpen = false; switchHouse(h.id)"
            >
              <span style="word-break:break-word">{{ h.name }}</span>
              <Check v-if="h.id === activeHouseId" :size="13" style="color:#2563eb; flex-shrink:0" />
            </button>
            <div class="dock-pop-divider"></div>
            <button
              type="button"
              class="dock-pop-item"
              style="color:#b45309"
              @click="houseMenuOpen = false; stageModalVisible = true"
            >
              <span>装修阶段配置</span>
              <span v-if="currentStageName" class="small" style="opacity:0.85">{{ currentStageName }}</span>
            </button>
            <button
              type="button"
              class="dock-pop-item"
              style="color:#2563eb"
              @click="houseMenuOpen = false; houseModalVisible = true"
            >
              + 管理／新增房产
            </button>
          </div>
        </div>

        <!-- Center: Segmented Navigation Pill Dock -->
        <nav class="dock-nav">
          <button
            v-for="item in navItems"
            :key="item.id"
            class="dock-nav-btn"
            :class="{ active: activeTab === item.id }"
            style="position:relative"
            @click="activeTab = item.id; houseMenuOpen = false; spendPopoverOpen = false; userMenuOpen = false"
          >
            <component :is="item.icon" :size="15" />
            <span>{{ item.full }}</span>
            <span v-if="item.pendingCount > 0" class="dock-pending-badge num" :title="`${item.pendingCount} 项待验收审批`">{{ item.pendingCount }}</span>
          </button>
        </nav>

        <!-- Right: Live Progress Pill (hover to view & enter details) + Utility Icons -->
        <div class="dock-right">
          <div
            style="position:relative"
            @mouseenter="openSpendPopover"
            @mouseleave="scheduleHideSpendPopover"
          >
            <SpendPill
              :paid="overallPaid"
              :total="overallTotal"
              :remaining="remainingAmount"
              :pct="paidPct"
              @click="spendPopoverOpen ? (spendPopoverOpen = false) : openSpendPopover()"
            />

            <div
              v-if="spendPopoverOpen"
              class="dock-popover"
              style="right:0; width:292px; padding:12px"
              @mouseenter="openSpendPopover"
              @mouseleave="scheduleHideSpendPopover"
            >
              <div class="spend-card-label">
                <span>实际已付 / 总预算</span>
                <span class="spend-card-pct num">{{ paidPct.toFixed(1) }}%</span>
              </div>
              <div class="sidebar-foot-val num" style="color:#047857">¥ {{ fmtMoney(overallPaid) }}</div>
              <div class="spend-bar">
                <div class="spend-bar-fill" :style="{ width: `${paidPct}%` }"></div>
              </div>
              <div class="spend-rows">
                <div class="spend-row">
                  <span style="color:#475569"><span class="spend-dot" style="background:#94a3b8"></span>总计</span>
                  <span style="color:#182230; font-weight:600">¥ {{ fmtMoney(overallTotal) }}</span>
                </div>
                <div class="spend-row">
                  <span><span class="spend-dot" style="background:#d97706"></span>待付</span>
                  <span style="color:#b45309; font-weight:600">¥ {{ fmtMoney(remainingAmount) }}</span>
                </div>
              </div>
              <div v-if="groupSpendStats.length" class="spend-groups" style="max-height:220px">
                <div v-for="gs in groupSpendStats" :key="gs.code" class="spend-grp-item">
                  <div class="spend-grp-head">
                    <span class="spend-grp-name">{{ gs.name }}<span v-if="gs.hasSettlement" style="color:#fbbf24; margin-left:3px">*</span></span>
                    <span class="num" :style="{ color: gs.color, fontWeight: 600 }">{{ gs.pct.toFixed(0) }}%</span>
                  </div>
                  <div class="spend-grp-bar">
                    <div class="spend-grp-fill" :style="{ width: `${gs.pct}%`, background: gs.color }"></div>
                  </div>
                  <div class="spend-grp-meta num">
                    <span>已付 ¥{{ fmtMoney(gs.paid) }}</span>
                    <span>剩 ¥{{ fmtMoney(gs.remaining) }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <ThemePicker />
          <button class="dock-icon-btn" title="全员操作日志" @click="openAuditLog(null)"><ScrollText :size="15" /></button>
          <button
            class="dock-icon-btn"
            style="color:#d97706"
            :title="currentStageName ? `当前阶段：${currentStageName}（${currentStageIdx + 1}/${houseStages.length}）· 点击配置` : '配置装修阶段'"
            @click="stageModalVisible = true"
          ><Milestone :size="15" /></button>
          <button class="dock-icon-btn" title="管理菜单与顺序" @click="groupModalVisible = true"><Settings2 :size="15" /></button>
          <button class="dock-icon-btn" title="管理视图模板" @click="templateModalVisible = true"><LayoutTemplate :size="15" /></button>
          <div
            style="position:relative"
            @mouseenter="openViewersPopover"
            @mouseleave="scheduleHideViewersPopover"
          >
            <button
              class="dock-icon-btn dock-share-btn"
              :class="{ 'has-viewers': shareViewers.totalOnline > 0 }"
              style="color:#2563eb"
              :title="shareViewers.totalOnline > 0 ? `当前 ${shareViewers.totalOnline} 人在线查看` : '只读分享与在线查看'"
              @click="viewersPopoverOpen = false; shareModalVisible = true"
            >
              <Share2 :size="15" />
              <span v-if="shareViewers.totalOnline > 0" class="dock-viewer-badge num">{{ shareViewers.totalOnline }}</span>
            </button>

            <div
              v-if="viewersPopoverOpen"
              class="dock-popover"
              style="right:0; width:310px; padding:12px"
              @mouseenter="openViewersPopover"
              @mouseleave="scheduleHideViewersPopover"
            >
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px">
                <span style="display:inline-flex; align-items:center; gap:6px; font-size:12.5px; font-weight:700; color:#182230">
                  <Eye :size="14" style="color:#059669" />
                  <span>实时查看分享页</span>
                </span>
                <span class="small num" :style="{ color: shareViewers.totalOnline > 0 ? '#059669' : '#64748b', fontWeight: 600 }">
                  {{ shareViewers.totalOnline || 0 }} 人在线
                </span>
              </div>

              <div v-if="!(shareViewers.online || []).length" class="small" style="color:#64748b; padding:10px 4px; text-align:center">
                当前暂无在线查看者
              </div>
              <div v-else style="display:flex; flex-direction:column; gap:6px; max-height:220px; overflow-y:auto">
                <div v-for="v in shareViewers.online" :key="v.id" class="viewer-pop-row">
                  <span class="viewer-dot" />
                  <div style="flex:1; min-width:0">
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap">
                      <strong style="color:#182230; font-size:12px">{{ v.visitorName || '未命名访客' }}</strong>
                      <span style="color:#64748b; font-size:11px">{{ v.device }}</span>
                    </div>
                    <div style="color:#475569; font-size:11px; margin-top:2px; display:flex; justify-content:space-between; gap:6px">
                      <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap">
                        {{ v.shareTitle }}<template v-if="v.activeTabName"> · 正在看「{{ v.activeTabName }}」</template>
                      </span>
                      <span class="num" style="color:#059669; flex-shrink:0">{{ formatViewerAgo(v.lastSeenAt) }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div class="dock-pop-divider" style="margin-top:8px"></div>
              <button
                type="button"
                class="dock-pop-item"
                style="color:#2563eb; justify-content:center; font-weight:600"
                @click="viewersPopoverOpen = false; shareModalVisible = true"
              >
                管理分享与查看全部访问日志 →
              </button>
            </div>
          </div>

          <div style="position:relative">
            <button
              type="button"
              class="dock-user-btn"
              :title="currentUser.displayName || currentUser.username"
              @click="userMenuOpen = !userMenuOpen; houseMenuOpen = false; spendPopoverOpen = false"
            >
              {{ (currentUser.displayName || currentUser.username || 'U').slice(0, 1).toUpperCase() }}
            </button>
            <div v-if="userMenuOpen" class="dock-popover" style="right:0; width:170px">
              <div style="padding:6px 10px; font-size:12px; color:#64748b; border-bottom:1px solid rgba(15,23,42,0.08); margin-bottom:4px">
                {{ currentUser.displayName || currentUser.username }}
              </div>
              <button v-if="isAdmin" class="dock-pop-item" @click="userMenuOpen = false; inviteModalVisible = true">
                <span style="display:flex; align-items:center; gap:6px"><Ticket :size="13" /> 邀请码管理</span>
              </button>
              <button class="dock-pop-item" @click="userMenuOpen = false; pwdModalVisible = true">
                <span style="display:flex; align-items:center; gap:6px"><KeyRound :size="13" /> 修改密码</span>
              </button>
              <button class="dock-pop-item" style="color:#dc2626" @click="userMenuOpen = false; logout()">
                <span style="display:flex; align-items:center; gap:6px"><LogOut :size="13" /> 退出登录</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>

    <!-- Mobile Top Header -->
    <header class="mobile-header">
      <div style="display:flex; align-items:center; gap:6px; min-width:0; flex:1">
        <select
          :value="activeHouseId"
          style="background:rgba(255,255,255,0.16); color:#fff; border:none; border-radius:7px; padding:5px 8px; font-size:13px; font-weight:700; font-family:inherit; max-width:140px; overflow:hidden; text-overflow:ellipsis"
          @change="switchHouse($event.target.value)"
        >
          <option v-for="h in houses" :key="h.id" :value="h.id" style="color:#1e293b">{{ h.name }}</option>
        </select>
        <button
          type="button"
          title="管理/新增房产"
          style="background:rgba(255,255,255,0.14); border:none; color:#fff; border-radius:7px; padding:5px 7px; display:inline-flex; align-items:center; cursor:pointer; flex-shrink:0"
          @click="houseModalVisible = true"
        >
          <Home :size="15" />
        </button>
      </div>
      <div style="display:flex; align-items:center; gap:6px; flex-shrink:0">
        <button
          type="button"
          class="num"
          style="background:rgba(56,189,248,0.22); border:1px solid rgba(125,211,252,0.35); color:#fff; border-radius:8px; padding:4px 9px; font-size:12px; font-weight:700; cursor:pointer; line-height:1.25; text-align:right"
          @click="mobileSpendOpen = true"
        >
          <div>¥ {{ fmtMoney(overallTotal) }}</div>
          <div style="font-size:10px; opacity:0.85; font-weight:500">已付 {{ Math.round(paidPct) }}% ▾</div>
        </button>
        <button
          type="button"
          title="更多功能"
          style="background:rgba(255,255,255,0.14); border:none; color:#fff; border-radius:7px; padding:6px 7px; display:inline-flex; align-items:center; cursor:pointer"
          @click="mobileMenuOpen = true"
        >
          <Menu :size="18" />
        </button>
      </div>
    </header>

    <!-- Main Content -->
    <main class="main-area" @click="houseMenuOpen = false; spendPopoverOpen = false; userMenuOpen = false">
      <Transition name="page-fade" mode="out-in">
      <div :key="activeTab" style="display:flex; flex-direction:column; flex:1; min-height:0">
      <DashboardView
        v-if="activeTab === 'dash'"
        :house-name="currentHouseName"
        :summary="summary"
        :groups="groups"
        :items="allItems"
        :stages="houseStages"
        :current-stage="currentStageKey"
        @goto="handleGoto"
        @configure-stages="stageModalVisible = true"
        @select-stage="handleSelectStage"
        @apply-default-stages="handleApplyDefaultStages"
      />
      <template v-else-if="activeGroup">
        <DeviceView
          v-if="activeGroup.viewType === 'CARD'"
          :key="activeHouseId + '-' + activeGroup.code"
          :group-code="activeGroup.code"
          :group-name="activeGroup.name"
          :items="activeGroupItems"
          :categories="categories"
          :template="activeGroupTemplate"
          :highlight-id="highlightItemId"
          @add="openAdd"
          @edit="openEdit"
          @delete="handleDelete"
          @manage-cats="openManageCats"
          @quick-price="handleQuickPrice"
          @preview="img => previewImg = img"
          @collab="handleOwnerCollab"
          @clear-collab="handleOwnerClearCollab"
          @approve-accept="handleOwnerApproveAccept"
          @reject-accept="handleOwnerRejectAccept"
          @pin="handleOwnerTogglePin"
        />
        <ExtCostView
          v-else
          :key="activeHouseId + '-' + activeGroup.code"
          :group-code="activeGroup.code"
          :group-name="activeGroup.name"
          :items="activeGroupItems"
          :categories="categories"
          :template="activeGroupTemplate"
          :highlight-id="highlightItemId"
          @add="openAdd"
          @edit="openEdit"
          @delete="handleDelete"
          @manage-cats="openManageCats"
          @quick-price="handleQuickPrice"
          @preview="img => previewImg = img"
          @collab="handleOwnerCollab"
          @clear-collab="handleOwnerClearCollab"
          @approve-accept="handleOwnerApproveAccept"
          @reject-accept="handleOwnerRejectAccept"
          @pin="handleOwnerTogglePin"
        />
      </template>
      <DocView
        v-else-if="activeTab === 'docs'"
        :house-id="activeHouseId"
        :house-name="currentHouseName"
        @notify="notify"
        @preview="img => previewImg = img"
        @ai-analyzed="activeTab = 'ai'"
        @locate-item="handleLocateItem"
        @items-changed="() => refreshAll()"
      />
      <AiView v-else-if="activeTab === 'ai'" @data-changed="() => refreshAll()" @notify="notify" />
      <ReportView
        v-else-if="activeTab === 'report'"
        :house-name="currentHouseName"
        :summary="summary"
        :ext-items="extItems"
        :device-items="deviceItems"
        :change-logs="changeLogs"
        @add-log="logModalVisible = true"
        @delete-log="deleteLog"
      />
      </div>
      </Transition>
    </main>

    <!-- Mobile Bottom Tab Bar -->
    <nav class="bottom-nav" style="grid-template-columns: repeat(5, 1fr)">
      <button
        v-for="item in navItems.slice(0, 4)"
        :key="item.id"
        class="bottom-btn"
        :class="{ active: activeTab === item.id }"
        @click="activeTab = item.id"
      >
        <span class="bottom-btn-icon">
          <component :is="item.icon" :size="19" />
          <span v-if="item.pendingCount > 0" class="mobile-bottom-badge num">{{ item.pendingCount }}</span>
        </span>
        <span>{{ item.label }}</span>
      </button>
      <button
        class="bottom-btn"
        :class="{ active: mobileMenuOpen || navItems.slice(4).some(i => i.id === activeTab) }"
        @click="mobileMenuOpen = true"
      >
        <span class="bottom-btn-icon">
          <Menu :size="19" />
          <span v-if="navItems.slice(4).some(i => i.pendingCount > 0)" class="mobile-bottom-dot" />
        </span>
        <span>更多</span>
      </button>
    </nav>

    <!-- Mobile Spend Summary Sheet -->
    <div v-if="mobileSpendOpen" class="modal-mask" @click.self="mobileSpendOpen = false">
      <div class="modal-box" style="max-width: 420px; width:92%">
        <div class="modal-head">
          <h3>花费与付款进度</h3>
          <button class="btn btn-sm btn-icon" @click="mobileSpendOpen = false"><X :size="16" /></button>
        </div>
        <div class="modal-body" style="display:flex; flex-direction:column; gap:12px">
          <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; text-align:center">
            <div style="background:#f8fafc; border-radius:8px; padding:10px 6px">
              <div class="small muted">总花费</div>
              <div class="num bold" style="font-size:14px; color:var(--primary); margin-top:2px">¥ {{ fmtMoney(overallTotal) }}</div>
            </div>
            <div style="background:#ecfdf5; border-radius:8px; padding:10px 6px">
              <div class="small" style="color:#059669">已付</div>
              <div class="num bold" style="font-size:14px; color:#059669; margin-top:2px">¥ {{ fmtMoney(overallPaid) }}</div>
            </div>
            <div style="background:#fffbeb; border-radius:8px; padding:10px 6px">
              <div class="small" style="color:#d97706">待付</div>
              <div class="num bold" style="font-size:14px; color:#d97706; margin-top:2px">¥ {{ fmtMoney(remainingAmount) }}</div>
            </div>
          </div>
          <div>
            <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px">
              <span class="muted">总体付款进度</span>
              <span class="num bold">{{ paidPct.toFixed(1) }}%</span>
            </div>
            <div class="bar-track"><div class="bar-fill" :style="{ width: Math.min(100, paidPct) + '%' }"></div></div>
          </div>
          <div v-if="groupSpendStats.length" style="display:flex; flex-direction:column; gap:10px; border-top:1px solid var(--border); padding-top:10px">
            <div v-for="ms in groupSpendStats" :key="ms.code">
              <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:3px">
                <strong>{{ ms.name }}</strong>
                <span class="num small muted">已付 {{ fmtMoney(ms.paid) }} / 剩 {{ fmtMoney(ms.remaining) }}</span>
              </div>
              <div class="bar-track" style="height:6px">
                <div class="bar-fill" :style="{ width: Math.min(100, ms.pct) + '%', background: ms.color }"></div>
              </div>
            </div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-primary" style="width:100%" @click="mobileSpendOpen = false">关闭</button>
        </div>
      </div>
    </div>

    <!-- Mobile More Menu Sheet -->
    <div v-if="mobileMenuOpen" class="modal-mask" @click.self="mobileMenuOpen = false">
      <div class="modal-box" style="max-width: 420px; width:92%">
        <div class="modal-head">
          <h3>全部页面与功能</h3>
          <button class="btn btn-sm btn-icon" @click="mobileMenuOpen = false"><X :size="16" /></button>
        </div>
        <div class="modal-body" style="display:flex; flex-direction:column; gap:14px; max-height:72vh; overflow-y:auto">
          <div>
            <div class="small muted" style="margin-bottom:6px">页面导航</div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px">
              <button
                v-for="item in navItems"
                :key="item.id"
                class="btn"
                :class="{ 'btn-primary': activeTab === item.id }"
                style="justify-content:flex-start"
                @click="activeTab = item.id; mobileMenuOpen = false"
              >
                <component :is="item.icon" :size="15" />
                <span style="flex:1; text-align:left; overflow:hidden; text-overflow:ellipsis; white-space:nowrap">{{ item.label }}</span>
                <span v-if="item.pendingCount > 0" class="dock-pending-badge num">{{ item.pendingCount }}</span>
              </button>
            </div>
          </div>
          <div style="border-top:1px solid var(--border); padding-top:12px">
            <div class="small muted" style="margin-bottom:6px">配置与协作</div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px">
              <button class="btn" style="justify-content:flex-start" @click="mobileMenuOpen = false; houseModalVisible = true"><Home :size="15" /> 管理房产</button>
              <button class="btn" style="justify-content:flex-start" @click="mobileMenuOpen = false; stageModalVisible = true"><Milestone :size="15" /> 装修阶段</button>
              <button class="btn" style="justify-content:flex-start" @click="mobileMenuOpen = false; groupModalVisible = true"><Settings2 :size="15" /> 管理菜单</button>
              <button class="btn" style="justify-content:flex-start" @click="mobileMenuOpen = false; templateModalVisible = true"><LayoutTemplate :size="15" /> 视图模板</button>
              <button class="btn" style="justify-content:flex-start" @click="mobileMenuOpen = false; shareModalVisible = true"><Share2 :size="15" /> 分享链接</button>
              <button class="btn" style="justify-content:flex-start" @click="mobileMenuOpen = false; openAuditLog()"><ScrollText :size="15" /> 操作日志</button>
              <button v-if="isAdmin" class="btn" style="justify-content:flex-start" @click="mobileMenuOpen = false; inviteModalVisible = true"><Ticket :size="15" /> 邀请码管理</button>
              <button class="btn" style="justify-content:flex-start" @click="mobileMenuOpen = false; pwdModalVisible = true"><KeyRound :size="15" /> 修改密码</button>
            </div>
          </div>
          <div style="border-top:1px solid var(--border); padding-top:12px">
            <div class="small muted" style="margin-bottom:6px">界面主题</div>
            <div class="mobile-theme-grid">
              <button
                v-for="t in THEMES"
                :key="t.id"
                type="button"
                class="btn btn-sm mobile-theme-btn"
                :class="{ 'is-active': activeThemeId === t.id }"
                @click="pickMobileTheme(t.id)"
              >
                <span class="theme-swatch-group">
                  <span v-for="c in t.swatches" :key="c" class="theme-swatch-dot" :style="{ background: c }" />
                </span>
                <span>{{ t.name }}</span>
              </button>
            </div>
          </div>
          <button class="btn btn-danger" style="width:100%" @click="mobileMenuOpen = false; logout()">
            <LogOut :size="15" /> 退出登录（{{ currentUser.displayName || currentUser.username }}）
          </button>
        </div>
      </div>
    </div>

    <!-- Modals -->
    <ItemModal
      :visible="modalVisible"
      :house-id="activeHouseId"
      :item="editingItem"
      :default-group="modalDefaultGroup"
      :groups="groups"
      :categories="categories"
      :templates="templates"
      @close="modalVisible = false"
      @saved="() => refreshAll()"
      @categories-changed="() => refreshAll()"
      @preview="img => previewImg = img"
      @notify="notify"
    />
    <HouseModal
      :visible="houseModalVisible"
      :houses="houses"
      :active-house-id="activeHouseId"
      @close="houseModalVisible = false"
      @select="switchHouse"
      @changed="id => refreshAll(id)"
      @notify="notify"
    />
    <GroupModal
      :visible="groupModalVisible"
      :house-id="activeHouseId"
      :groups="groups"
      :templates="templates"
      @close="groupModalVisible = false"
      @manage-templates="templateModalVisible = true"
      @changed="() => refreshAll()"
      @notify="notify"
    />
    <TemplateModal
      :visible="templateModalVisible"
      :house-id="activeHouseId"
      :templates="templates"
      @close="templateModalVisible = false"
      @changed="() => refreshAll()"
      @notify="notify"
    />
    <ShareModal
      :visible="shareModalVisible"
      :house-id="activeHouseId"
      :groups="groups"
      :templates="templates"
      @close="shareModalVisible = false"
      @open-audit="s => openAuditLog(s)"
      @notify="notify"
    />
    <AuditLogModal
      :visible="auditModalVisible"
      :house-id="activeHouseId"
      :share-link-id="auditShareLink?.id || null"
      :share-title="auditShareLink?.title || ''"
      @close="auditModalVisible = false"
      @notify="notify"
    />
    <CategoryModal
      :visible="catModalVisible"
      :house-id="activeHouseId"
      :groups="groups"
      :categories="categories"
      :default-group="catDefaultGroup"
      @close="catModalVisible = false"
      @changed="() => refreshAll()"
      @notify="notify"
    />
    <StageModal
      :visible="stageModalVisible"
      :house="currentHouse"
      @close="stageModalVisible = false"
      @saved="onStagesSaved"
      @notify="notify"
    />
    <InviteModal :visible="inviteModalVisible" @close="inviteModalVisible = false" @notify="notify" />

    <!-- Change Password Modal -->
    <div v-if="pwdModalVisible" class="modal-mask" @click.self="pwdModalVisible = false">
      <div class="modal-box" style="max-width:380px">
        <div class="modal-head">
          <h3>修改登录密码</h3>
          <button class="btn btn-sm btn-icon" @click="pwdModalVisible = false"><X :size="16" /></button>
        </div>
        <div class="modal-body" style="display:flex; flex-direction:column; gap:10px">
          <div class="form-field"><label>原密码</label><input v-model="pwdForm.oldPassword" type="password" /></div>
          <div class="form-field"><label>新密码（至少 6 位）</label><input v-model="pwdForm.newPassword" type="password" /></div>
        </div>
        <div class="modal-foot">
          <button class="btn" @click="pwdModalVisible = false">取消</button>
          <button class="btn btn-primary" @click="submitChangePwd">保存</button>
        </div>
      </div>
    </div>

    <!-- Manual Change Log Modal -->
    <div v-if="logModalVisible" class="modal-mask" @click.self="logModalVisible = false">
      <div class="modal-box" style="max-width:480px">
        <div class="modal-head">
          <h3>新增变更记录</h3>
          <button class="btn btn-sm btn-icon" @click="logModalVisible = false"><X :size="16" /></button>
        </div>
        <div class="modal-body">
          <div class="form-grid">
            <div class="form-field full"><label>空间／品类 *</label><input v-model="logForm.scope" placeholder="如：厨房／洗碗机" /></div>
            <div class="form-field"><label>原方案</label><input v-model="logForm.oldPlan" /></div>
            <div class="form-field"><label>原价（元）</label><input v-model="logForm.oldPrice" type="number" /></div>
            <div class="form-field"><label>新方案</label><input v-model="logForm.newPlan" /></div>
            <div class="form-field"><label>现价（元）</label><input v-model="logForm.newPrice" type="number" /></div>
            <div class="form-field full"><label>备注</label><textarea v-model="logForm.note" rows="2" /></div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn" @click="logModalVisible = false">取消</button>
          <button class="btn btn-primary" @click="saveLog">保存</button>
        </div>
      </div>
    </div>

    <Lightbox :image="previewImg" @close="previewImg = null" />
    <ConfirmDialog />
    <div v-if="toast.show" class="toast" :class="toast.type">{{ toast.text }}</div>
  </div>
</template>
