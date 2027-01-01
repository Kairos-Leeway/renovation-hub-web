<script setup>
import { ref, computed, watch } from 'vue'
import { X, Plus, Trash2, Copy, Share2, Lock, Eye, EyeOff, CheckCircle2, ArrowUp, ArrowDown, RotateCcw, Activity, KeyRound, ScrollText } from 'lucide-vue-next'
import { api } from '../api.js'
import { askConfirm } from '../confirm.js'

const CORE_COLUMNS = [
  { key: 'category', label: '分组/分类', group: '基础' },
  { key: 'location', label: '位置/阶段', group: '基础' },
  { key: 'model', label: '型号/规格', group: '基础' },
  { key: 'status', label: '状态', group: '基础' },
  { key: 'unitPrice', label: '预算单价', group: '价格' },
  { key: 'paidAmount', label: '已付金额', group: '价格' },
  { key: 'effectiveTotal', label: '计入总价', group: '价格' },
  { key: 'diffAmount', label: '差额/待付', group: '价格' },
  { key: 'vendorNote', label: '商家/渠道', group: '其他' },
  { key: 'bodySize', label: '机身尺寸', group: '参数' },
  { key: 'cutoutSize', label: '开孔预留', group: '参数' },
  { key: 'powerWaterGas', label: '水电气源', group: '参数' },
  { key: 'plumbingPos', label: '给排水接口', group: '参数' },
  { key: 'sourceUrl', label: '官方链接', group: '其他' },
  { key: 'remark', label: '备注', group: '其他' },
  { key: 'attachments', label: '参数图/附件', group: '参数' }
]

const DOCS_GROUP_CODE = 'DOCS'
const BUILTIN_DOCS_MENU = { code: DOCS_GROUP_CODE, name: '文档与图纸' }

const props = defineProps({
  visible: Boolean,
  houseId: Number,
  groups: { type: Array, default: () => [] },
  templates: { type: Array, default: () => [] }
})
const emit = defineEmits(['close', 'notify', 'open-audit'])

const shares = ref([])
const loading = ref(false)
const showForm = ref(false)
const editingId = ref(null)
const saving = ref(false)
const expandedAckId = ref(null)
const acksMap = ref({})
const acksLoadingId = ref(null)
const expandedViewersId = ref(null)
const viewersByLink = ref({})
const viewersDetailMap = ref({})
const viewersLoadingId = ref(null)

async function loadViewersSummary() {
  if (!props.houseId) return
  try {
    const res = await api.getHouseShareViewers(props.houseId)
    viewersByLink.value = res?.byLink || {}
  } catch {}
}

async function toggleViewers(s) {
  if (expandedViewersId.value === s.id) {
    expandedViewersId.value = null
    return
  }
  expandedViewersId.value = s.id
  expandedAckId.value = null
  viewersLoadingId.value = s.id
  try {
    viewersDetailMap.value = { ...viewersDetailMap.value, [s.id]: await api.getShareViewers(s.id) }
    await loadViewersSummary()
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    viewersLoadingId.value = null
  }
}

async function toggleAcks(s) {
  if (expandedAckId.value === s.id) {
    expandedAckId.value = null
    return
  }
  expandedAckId.value = s.id
  expandedViewersId.value = null
  acksLoadingId.value = s.id
  try {
    acksMap.value = { ...acksMap.value, [s.id]: await api.listShareAcks(s.id) }
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    acksLoadingId.value = null
  }
}

const formTitle = ref('')
const formExpireDays = ref(0)
const formRecentDays = ref(7)
const formAccessCode = ref('')
const formGroups = ref([])
function randomAccessCode() {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
  let out = ''
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)]
  formAccessCode.value = out
}
const formColumns = ref([])
const formAckStatuses = ref([])
const newAckLabel = ref('')
const newAckColor = ref('blue')
const DEFAULT_ACK_STATUSES = [
  { key: 'SEEN', label: '已查看', color: 'slate' },
  { key: 'CONFIRMED', label: '已确认', color: 'blue' },
  { key: 'DONE', label: '已实施', color: 'teal' },
  { key: 'ACCEPTED', label: '已验收', color: 'green' }
]
const ACK_COLOR_OPTIONS = [
  { value: 'slate', label: '灰' },
  { value: 'blue', label: '蓝' },
  { value: 'teal', label: '青' },
  { value: 'green', label: '绿' },
  { value: 'amber', label: '橙' },
  { value: 'purple', label: '紫' },
  { value: 'rose', label: '玫' }
]
function cloneDefaultAckStatuses() {
  return DEFAULT_ACK_STATUSES.map(s => ({ ...s }))
}
function addAckStatus() {
  const label = newAckLabel.value.trim()
  if (!label) return
  const key = 'ST_' + Math.random().toString(36).slice(2, 7).toUpperCase()
  formAckStatuses.value.push({ key, label: label.slice(0, 16), color: newAckColor.value })
  newAckLabel.value = ''
}
function moveAckStatus(idx, delta) {
  const target = idx + delta
  if (target < 0 || target >= formAckStatuses.value.length) return
  const arr = [...formAckStatuses.value]
  const [item] = arr.splice(idx, 1)
  arr.splice(target, 0, item)
  formAckStatuses.value = arr
}
function removeAckStatus(idx) {
  formAckStatuses.value.splice(idx, 1)
}
const RECENT_PRESETS = [
  { value: 0, label: '关闭' },
  { value: 1, label: '1 天' },
  { value: 3, label: '3 天' },
  { value: 7, label: '7 天' },
  { value: 14, label: '14 天' },
  { value: 30, label: '30 天' }
]

const customColumns = computed(() => {
  const seen = new Set()
  const list = []
  for (const t of props.templates) {
    for (const c of (t.columns || [])) {
      if (c && c.key && !seen.has(c.key)) {
        seen.add(c.key)
        list.push({ key: c.key, label: `${c.label}（${t.name}）` })
      }
    }
  }
  return list
})

const allColKeys = computed(() => [
  ...CORE_COLUMNS.map(c => c.key),
  ...customColumns.value.map(c => c.key)
])

async function loadShares() {
  if (!props.houseId) return
  loading.value = true
  try {
    const [list] = await Promise.all([api.listShares(props.houseId), loadViewersSummary()])
    shares.value = list
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    loading.value = false
  }
}

watch(() => props.visible, (val) => {
  if (val) {
    showForm.value = false
    editingId.value = null
    loadShares()
  }
})

function startCreate() {
  editingId.value = null
  formTitle.value = ''
  formExpireDays.value = 30
  formRecentDays.value = 7
  formAccessCode.value = ''
  randomAccessCode()
  formGroups.value = [...props.groups.map(g => g.code), DOCS_GROUP_CODE]
  formColumns.value = [...allColKeys.value]
  formAckStatuses.value = cloneDefaultAckStatuses()
  newAckLabel.value = ''
  showForm.value = true
}

function startEdit(s) {
  editingId.value = s.id
  formTitle.value = s.title
  formExpireDays.value = 0
  formRecentDays.value = s.recentDays ?? 7
  formAccessCode.value = s.accessCode || ''
  formGroups.value = s.allowGroups?.length
    ? [...s.allowGroups]
    : [...props.groups.map(g => g.code), DOCS_GROUP_CODE]
  formColumns.value = s.allowColumns?.length ? [...s.allowColumns] : [...allColKeys.value]
  formAckStatuses.value = s.ackStatuses?.length
    ? s.ackStatuses.map(a => ({ ...a }))
    : cloneDefaultAckStatuses()
  newAckLabel.value = ''
  showForm.value = true
}

function hasDocsPerm(s) {
  return !s.allowGroups?.length || s.allowGroups.includes(DOCS_GROUP_CODE)
}

function presetDesignerNoPrice() {
  formColumns.value = ['category', 'location', 'model', 'status', 'bodySize', 'cutoutSize', 'powerWaterGas', 'plumbingPos', 'attachments', 'remark']
}

function selectAllCols() {
  formColumns.value = [...allColKeys.value]
}

async function save() {
  if (!formTitle.value.trim()) {
    emit('notify', '请填写分享标题', 'error')
    return
  }
  if (!formGroups.value.length) {
    emit('notify', '请至少勾选一个允许查看的菜单', 'error')
    return
  }
  saving.value = true
  try {
    const payload = {
      houseId: props.houseId,
      title: formTitle.value.trim(),
      allowGroups: formGroups.value,
      allowColumns: formColumns.value,
      expireDays: Number(formExpireDays.value || 0),
      recentDays: Math.min(90, Math.max(0, Number(formRecentDays.value ?? 7))),
      accessCode: formAccessCode.value.trim(),
      ackStatuses: formAckStatuses.value.filter(s => s.label && s.label.trim()),
      enabled: true
    }
    if (editingId.value) {
      await api.updateShare(editingId.value, payload)
      emit('notify', '分享权限已更新', 'success')
    } else {
      await api.createShare(payload)
      emit('notify', '只读分享链接已生成', 'success')
    }
    showForm.value = false
    editingId.value = null
    await loadShares()
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    saving.value = false
  }
}

async function toggleEnabled(s) {
  try {
    await api.updateShare(s.id, {
      houseId: props.houseId,
      title: s.title,
      allowGroups: s.allowGroups,
      allowColumns: s.allowColumns,
      enabled: !s.enabled
    })
    emit('notify', s.enabled ? '已停用该分享链接' : '已重新启用分享链接', 'success')
    await loadShares()
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function removeShare(s) {
  if (!(await askConfirm(`确定删除分享链接「${s.title}」吗？删除后对方将无法访问。`, { title: '删除分享链接', danger: true, confirmText: '删除' }))) return
  try {
    await api.deleteShare(s.id)
    emit('notify', '分享链接已删除', 'success')
    await loadShares()
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

function shareUrl(token) {
  return `${window.location.origin}/?share=${encodeURIComponent(token)}`
}

async function copyLink(s) {
  const url = shareUrl(s.token)
  const text = s.accessCode
    ? `${s.title}\n查看链接：${url}\n访问授权码：${s.accessCode}\n（进入后填写你的称呼和授权码即可只读查看，操作会自动记录）`
    : url
  try {
    await navigator.clipboard.writeText(text)
    emit('notify', s.accessCode ? '已复制链接与授权码' : '已复制只读分享链接', 'success')
  } catch {
    emit('notify', '链接：' + url, 'info')
  }
}
</script>

<template>
  <div v-if="visible" class="modal-mask" @click.self="$emit('close')">
    <div class="modal-box" style="max-width: 720px">
      <div class="modal-head">
        <h3 style="display:flex; align-items:center; gap:6px">
          <Share2 :size="18" /> 只读分享与列级权限
        </h3>
        <button class="btn btn-sm btn-icon" @click="$emit('close')"><X :size="16" /></button>
      </div>

      <div class="modal-body" style="max-height: 70vh; overflow-y: auto">
        <p class="small muted" style="margin:0 0 12px">
          生成的链接对方<strong>无需登录、仅可查看（不可修改）</strong>；未勾选的列会在<strong>后端接口层直接剔除</strong>，确保价格、备注等隐私数据绝不泄露。
        </p>

        <!-- 新建/编辑表单 -->
        <div v-if="showForm" style="background:var(--surface-alt); border:1px solid var(--border); border-radius:10px; padding:12px; margin-bottom:14px">
          <div class="form-grid" style="margin-bottom:10px">
            <div class="form-field">
              <label>分享标题 *</label>
              <input v-model="formTitle" placeholder="如：给装修公司设计师看" />
            </div>
            <div class="form-field">
              <label>有效期</label>
              <select v-model="formExpireDays">
                <option :value="0">永久有效（可随时停用）</option>
                <option :value="7">7 天</option>
                <option :value="30">30 天</option>
                <option :value="90">90 天</option>
              </select>
            </div>
            <div class="form-field full">
              <label>访问授权码（留空 = 免授权码；填写后对方需输入授权码与称呼才能查看）</label>
              <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap">
                <input v-model="formAccessCode" placeholder="如：8866 或点右侧随机生成" style="width:210px; font-family:monospace; letter-spacing:0.08em" />
                <button type="button" class="btn btn-sm" @click="randomAccessCode"><KeyRound :size="12" /> 随机生成</button>
                <button v-if="formAccessCode" type="button" class="btn btn-sm" @click="formAccessCode = ''">清空（免码）</button>
              </div>
            </div>
            <div class="form-field full">
              <label>最近更新提醒范围（0 = 关闭高亮与提醒）</label>
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap">
                <button
                  v-for="p in RECENT_PRESETS"
                  :key="p.value"
                  type="button"
                  class="chip"
                  :class="{ active: Number(formRecentDays) === p.value }"
                  style="padding:3px 10px; font-size:12px"
                  @click="formRecentDays = p.value"
                >{{ p.label }}</button>
                <span style="display:inline-flex; align-items:center; gap:4px; margin-left:4px" class="small muted">
                  自定义
                  <input v-model.number="formRecentDays" type="number" min="0" max="90" style="width:62px; padding:4px 7px; font-size:12.5px" />
                  天
                </span>
              </div>
            </div>
          </div>

          <div style="margin-bottom:10px">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; margin-bottom:6px">
              <span class="small bold">确认 / 施工状态标签（可自定义，累计保留不覆盖）</span>
              <button type="button" class="btn btn-sm" style="padding:2px 8px; font-size:11.5px" @click="formAckStatuses = cloneDefaultAckStatuses()">
                <RotateCcw :size="11" /> 恢复默认 4 状态
              </button>
            </div>
            <div style="background:#fff; border:1px solid var(--border); border-radius:8px; padding:8px; display:flex; flex-direction:column; gap:6px">
              <div v-for="(st, idx) in formAckStatuses" :key="st.key" style="display:flex; align-items:center; gap:6px; flex-wrap:wrap">
                <span class="num small muted" style="width:18px; text-align:center">{{ idx + 1 }}</span>
                <input v-model="st.label" placeholder="状态名称" style="width:120px; padding:4px 8px; border:1px solid var(--border-strong); border-radius:6px; font-size:12.5px" />
                <select v-model="st.color" style="padding:4px 6px; border:1px solid var(--border-strong); border-radius:6px; font-size:12px">
                  <option v-for="c in ACK_COLOR_OPTIONS" :key="c.value" :value="c.value">{{ c.label }}色</option>
                </select>
                <span class="ack-tag-btn is-active" :class="'ack-c-' + (st.color || 'blue')" style="cursor:default">✓ {{ st.label || '预览' }}</span>
                <div style="margin-left:auto; display:flex; gap:3px">
                  <button type="button" class="btn btn-sm btn-icon" style="padding:3px" :disabled="idx === 0" @click="moveAckStatus(idx, -1)"><ArrowUp :size="12" /></button>
                  <button type="button" class="btn btn-sm btn-icon" style="padding:3px" :disabled="idx === formAckStatuses.length - 1" @click="moveAckStatus(idx, 1)"><ArrowDown :size="12" /></button>
                  <button type="button" class="btn btn-sm btn-icon btn-danger" style="padding:3px" @click="removeAckStatus(idx)"><Trash2 :size="12" /></button>
                </div>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; padding-top:4px; border-top:1px dashed var(--border)">
                <input v-model="newAckLabel" placeholder="新增状态，如：已复尺 / 需返工" style="flex:1; min-width:150px; padding:4px 8px; border:1px solid var(--border-strong); border-radius:6px; font-size:12.5px" @keyup.enter="addAckStatus" />
                <select v-model="newAckColor" style="padding:4px 6px; border:1px solid var(--border-strong); border-radius:6px; font-size:12px">
                  <option v-for="c in ACK_COLOR_OPTIONS" :key="c.value" :value="c.value">{{ c.label }}色</option>
                </select>
                <button type="button" class="btn btn-sm btn-primary" @click="addAckStatus"><Plus :size="12" /> 添加</button>
              </div>
            </div>
          </div>

          <div style="margin-bottom:10px">
            <div class="small bold" style="margin-bottom:5px">允许查看的菜单</div>
            <div style="display:flex; gap:10px; flex-wrap:wrap">
              <label v-for="g in groups" :key="g.code" class="small" style="display:flex; align-items:center; gap:4px; cursor:pointer">
                <input v-model="formGroups" type="checkbox" :value="g.code" /> {{ g.name }}
              </label>
              <label class="small" style="display:flex; align-items:center; gap:4px; cursor:pointer">
                <input v-model="formGroups" type="checkbox" :value="BUILTIN_DOCS_MENU.code" />
                <span>{{ BUILTIN_DOCS_MENU.name }}</span>
                <span class="badge badge-blue" style="font-size:10px; padding:1px 5px">内置</span>
              </label>
            </div>
          </div>

          <div>
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; margin-bottom:6px">
              <span class="small bold">允许查看的列（{{ formColumns.length }} / {{ allColKeys.length }}）</span>
              <div style="display:flex; gap:6px">
                <button type="button" class="btn btn-sm" @click="presetDesignerNoPrice">
                  <Lock :size="12" /> 仅尺寸参数（隐藏价格）
                </button>
                <button type="button" class="btn btn-sm" @click="selectAllCols">全选</button>
              </div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(128px, 1fr)); gap:6px; background:#fff; border:1px solid var(--border); border-radius:8px; padding:10px">
              <label v-for="c in CORE_COLUMNS" :key="c.key" class="small" style="display:flex; align-items:center; gap:4px; cursor:pointer">
                <input v-model="formColumns" type="checkbox" :value="c.key" />
                <span :style="c.group === '价格' ? 'color:#b45309; font-weight:600' : ''">{{ c.label }}</span>
              </label>
              <label v-for="c in customColumns" :key="c.key" class="small" style="display:flex; align-items:center; gap:4px; cursor:pointer">
                <input v-model="formColumns" type="checkbox" :value="c.key" />
                <span style="color:var(--primary)">{{ c.label }}</span>
              </label>
            </div>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:12px">
            <button type="button" class="btn btn-sm" @click="showForm = false">取消</button>
            <button type="button" class="btn btn-sm btn-primary" :disabled="saving" @click="save">
              {{ saving ? '保存中...' : (editingId ? '保存权限' : '生成只读链接') }}
            </button>
          </div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; gap:8px; flex-wrap:wrap">
          <span class="small muted">共 {{ shares.length }} 条分享链接</span>
          <div style="display:flex; gap:6px">
            <button class="btn btn-sm" @click="$emit('open-audit', null)">
              <ScrollText :size="13" /> 全员操作日志
            </button>
            <button v-if="!showForm" class="btn btn-sm btn-primary" @click="startCreate">
              <Plus :size="14" /> 新建分享链接
            </button>
          </div>
        </div>

        <div v-if="loading" class="small muted" style="padding:20px; text-align:center">加载中...</div>
        <div v-else-if="!shares.length" class="small muted" style="text-align:center; padding:26px; border:1px dashed var(--border-strong); border-radius:8px">
          还没有创建分享链接。点右上角「新建分享链接」即可把指定菜单和列只读分享给设计师或家人。
        </div>
        <div v-else style="display:flex; flex-direction:column; gap:8px">
          <div v-for="s in shares" :key="s.id" style="border:1px solid var(--border); border-radius:9px; padding:10px 12px; background:#fff">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap">
              <strong style="font-size:14px">{{ s.title }}</strong>
              <span class="badge" :class="s.enabled ? 'badge-green' : 'badge-slate'">{{ s.enabled ? '启用中' : '已停用' }}</span>
              <span v-if="s.accessCode" class="badge badge-blue" style="display:inline-flex; align-items:center; gap:3px; font-family:monospace">
                <Lock :size="10" /> 授权码 {{ s.accessCode }}
              </span>
              <span v-else class="badge badge-slate">免授权码</span>
              <span v-if="(viewersByLink[String(s.id)]?.onlineCount || 0) > 0" class="badge badge-green" style="display:inline-flex; align-items:center; gap:4px">
                <span class="viewer-dot" style="width:6px; height:6px" /> 在线 {{ viewersByLink[String(s.id)].onlineCount }}
              </span>
              <span class="small muted">
                菜单：{{ s.allowGroups?.length ? s.allowGroups.length + ' 个' : '全部' }}（{{ hasDocsPerm(s) ? '含文档' : '不含文档' }}） ·
                列：{{ s.allowColumns?.length ? s.allowColumns.length + ' 列' : '全部' }} ·
                <span v-if="(s.recentDays ?? 7) > 0">更新提醒：近 {{ s.recentDays ?? 7 }} 天</span>
                <span v-else>更新提醒：关闭</span>
                <template v-if="s.expiresAt"> · 有效期至 {{ String(s.expiresAt).slice(0, 10) }}</template>
              </span>
              <div style="margin-left:auto; display:flex; gap:6px; flex-wrap:wrap">
                <button class="btn btn-sm" :class="{ 'btn-primary': expandedViewersId === s.id }" @click="toggleViewers(s)">
                  <Activity :size="12" /> 访问日志<span v-if="viewersByLink[String(s.id)]?.totalVisitors"> ({{ viewersByLink[String(s.id)].totalVisitors }})</span>
                </button>
                <button class="btn btn-sm" :class="{ 'btn-primary': expandedAckId === s.id }" @click="toggleAcks(s)">
                  <CheckCircle2 :size="12" /> 确认记录
                </button>
                <button class="btn btn-sm" @click="$emit('open-audit', s)">
                  <ScrollText :size="12" /> 操作日志
                </button>
                <button class="btn btn-sm btn-primary" @click="copyLink(s)"><Copy :size="12" /> {{ s.accessCode ? '复制链接+码' : '复制链接' }}</button>
                <button class="btn btn-sm" @click="startEdit(s)">改权限</button>
                <button class="btn btn-sm btn-icon" :title="s.enabled ? '停用' : '启用'" @click="toggleEnabled(s)">
                  <component :is="s.enabled ? EyeOff : Eye" :size="13" />
                </button>
                <button class="btn btn-sm btn-icon btn-danger" @click="removeShare(s)"><Trash2 :size="13" /></button>
              </div>
            </div>
            <div class="small muted" style="margin-top:6px; word-break:break-all; font-family:monospace">
              {{ shareUrl(s.token) }}
            </div>
            <div v-if="expandedViewersId === s.id" class="share-acks-panel">
              <div v-if="viewersLoadingId === s.id" class="small muted">正在加载访问日志...</div>
              <div v-else-if="!(viewersDetailMap[s.id]?.recent || []).length" class="small muted">暂无访问记录。</div>
              <div v-else style="display:flex; flex-direction:column; gap:6px">
                <div class="small bold" style="color:var(--primary)">
                  当前在线 {{ viewersDetailMap[s.id].onlineCount || 0 }} 个终端 · 累计访客记录 {{ viewersDetailMap[s.id].recent.length }} 条
                </div>
                <div v-for="v in viewersDetailMap[s.id].recent" :key="v.id" class="share-ack-row">
                  <span v-if="v.online" class="badge badge-green" style="display:inline-flex; align-items:center; gap:4px; font-size:10.5px">
                    <span class="viewer-dot" style="width:5.5px; height:5.5px" /> 在线
                  </span>
                  <span v-else class="badge badge-slate" style="font-size:10.5px">离线</span>
                  <strong class="num small" style="color:#0f172a">{{ v.visitorName ? `${v.visitorName}（${v.ip}）` : v.ip }}</strong>
                  <span class="small muted">{{ v.device }}</span>
                  <span v-if="v.activeTabName" class="badge badge-blue" style="font-size:10px">{{ v.activeTabName }}</span>
                  <span class="small muted num" style="margin-left:auto">
                    访问 {{ v.viewCount }} 次 · 最近 {{ String(v.lastSeenAt || '').replace('T', ' ').slice(5, 19) }}
                  </span>
                </div>
              </div>
            </div>
            <div v-if="expandedAckId === s.id" class="share-acks-panel">
              <div v-if="acksLoadingId === s.id" class="small muted">正在加载确认记录...</div>
              <div v-else-if="!(acksMap[s.id] || []).length" class="small muted">对方暂未标记任何「已查看 / 已确认 / 已实施」。</div>
              <div v-else style="display:flex; flex-direction:column; gap:6px">
                <div v-for="a in acksMap[s.id]" :key="a.itemId" class="share-ack-row">
                  <span class="small bold" style="color:#0f172a">{{ a.itemGroupName }} · {{ a.itemName }}</span>
                  <div style="display:flex; gap:4px; flex-wrap:wrap; align-items:center">
                    <span
                      v-for="d in (a.details?.length ? a.details : [{ key: a.status, label: a.label, color: 'blue', time: a.ackedAt }])"
                      :key="d.key"
                      class="ack-tag-btn is-active is-xs"
                      :class="'ack-c-' + (d.color || 'blue')"
                      :title="d.time ? '标记时间：' + String(d.time).replace('T', ' ').slice(0, 16) : ''"
                      style="cursor:default"
                    >✓ {{ d.label }}</span>
                  </div>
                  <span v-if="a.isStale" class="badge badge-amber" style="font-size:10px">此后又有新修改</span>
                  <span class="small muted num" style="margin-left:auto">{{ String(a.ackedAt || '').replace('T', ' ').slice(0, 16) }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-foot">
        <button class="btn btn-primary" @click="$emit('close')">完成</button>
      </div>
    </div>
  </div>
</template>
