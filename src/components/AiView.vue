<script setup>
import { ref, onMounted, nextTick } from 'vue'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { Send, Square, Plus, CheckCircle2, Trash2, Wrench, Pencil, ImagePlus, Eraser, X } from 'lucide-vue-next'
import { api } from '../api.js'
import { askConfirm } from '../confirm.js'
import { COLUMN_TYPES, columnTypeLabel } from '../templateUtils.js'

const emit = defineEmits(['data-changed', 'notify'])

marked.setOptions({ breaks: true, gfm: true })

const WELCOME_MSG = {
  role: 'assistant',
  content: '你好！配置好任意 OpenAI 兼容的 AI API 源后，我可以直接调用后端工具：\n\n- 实时查询全屋总花费、装修公司合同/增项与家电清单\n- 你发给我**商品截图 / 报价单 / 尺寸图**，我也能识别型号、价格和尺寸参数\n- 需要修改价格或新增项目时，我会生成**可编辑确认表单**，你改完核对再入库\n\n试试问我：「帮我汇总一下现在总共多少钱，哪些公司外项目还没报价？」',
  images: [],
  toolsCalled: [],
  pendingActions: []
}

const configs = ref([])
const mcpTools = ref([])
const activeConfigId = ref(null)
const showConfigForm = ref(false)
const editingConfigId = ref(null)
const sending = ref(false)
let streamAbortController = null
const input = ref('')
const pendingImages = ref([])
const isChatDragging = ref(false)
const imgInput = ref(null)
const msgScrollRef = ref(null)
const messages = ref([WELCOME_MSG])

// 可编辑确认弹窗（点击提案卡片的「打开表单确认并入库」）
const confirmModalVisible = ref(false)
const confirmingActionRef = ref(null)
const confirmSaving = ref(false)
const confirmForm = ref({})
const confirmAttachImages = ref(true)
const confirmReplaceOldImages = ref(false)
const confirmImages = ref([])

// 视图模板 & 菜单一键确认弹窗（SAVE_TEMPLATE）
const tplModalVisible = ref(false)
const tplActionRef = ref(null)
const tplSaving = ref(false)
const tplForm = ref({ templateId: null, name: '', baseMode: 'TABLE', createMenu: false, menuName: '', menuIcon: 'Table2', viewType: 'TABLE', columns: [] })

const PRESETS = [
  { name: 'DeepSeek Flash', provider: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash' },
  { name: 'DeepSeek V4 Pro', provider: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-v4-pro' },
  { name: 'OpenAI', provider: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { name: '硅基流动 SiliconFlow', provider: '硅基流动 SiliconFlow', baseUrl: 'https://api.siliconflow.cn/v1', model: 'deepseek-ai/DeepSeek-V3' },
  { name: '通义千问 Qwen', provider: '通义千问 Qwen', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { name: '自定义', provider: '', baseUrl: '', model: '' }
]

const cfgForm = ref({
  providerName: 'DeepSeek',
  baseUrl: 'https://api.deepseek.com',
  apiKey: '',
  model: 'deepseek-flash',
  isActive: true
})

function renderMd(text) {
  if (!text) return ''
  const html = marked.parse(String(text))
  return DOMPurify.sanitize(html)
}

async function scrollToBottom() {
  await nextTick()
  if (msgScrollRef.value) {
    msgScrollRef.value.scrollTop = msgScrollRef.value.scrollHeight
  }
}

function applyPreset(preset) {
  cfgForm.value.providerName = preset.provider || preset.name
  if (preset.baseUrl) cfgForm.value.baseUrl = preset.baseUrl
  if (preset.model) cfgForm.value.model = preset.model
}

function openNewConfig() {
  editingConfigId.value = null
  cfgForm.value = {
    providerName: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    apiKey: '',
    model: 'deepseek-flash',
    isActive: true
  }
  showConfigForm.value = true
}

function editConfig(c) {
  editingConfigId.value = c.id
  cfgForm.value = {
    providerName: c.providerName,
    baseUrl: c.baseUrl,
    apiKey: '',
    model: c.model,
    isActive: c.isActive
  }
  showConfigForm.value = true
}

async function loadMeta() {
  try {
    const [cfgs, tools, hist] = await Promise.all([
      api.listAiConfigs(),
      api.listMcpTools(),
      api.listAiMessages()
    ])
    configs.value = cfgs
    const act = cfgs.find(c => c.isActive)
    activeConfigId.value = act ? act.id : (cfgs[0]?.id || null)
    mcpTools.value = tools
    if (hist && hist.length) {
      messages.value = hist.map(m => ({
        ...m,
        images: m.images || [],
        toolsCalled: m.toolsCalled || [],
        pendingActions: (m.pendingActions || []).map(a => ({ ...a, _state: a.status || 'pending' }))
      }))
    } else {
      messages.value = [WELCOME_MSG]
    }
    await scrollToBottom()
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function clearChat() {
  if (!(await askConfirm('确定清空全部 AI 对话记录吗？', { title: '清空会话', danger: true, confirmText: '清空' }))) return
  try {
    await api.clearAiMessages()
    messages.value = [WELCOME_MSG]
    emit('notify', '对话记录已清空', 'success')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function saveConfig() {
  if (!cfgForm.value.baseUrl.trim() || !cfgForm.value.model.trim()) {
    emit('notify', '请填写 Base URL 与模型名', 'error')
    return
  }
  if (!editingConfigId.value && !cfgForm.value.apiKey.trim()) {
    emit('notify', '新增配置时请填写 API Key', 'error')
    return
  }
  try {
    if (editingConfigId.value) {
      await api.updateAiConfig(editingConfigId.value, cfgForm.value)
      emit('notify', 'AI API 配置已更新', 'success')
    } else {
      await api.createAiConfig(cfgForm.value)
      emit('notify', 'AI API 配置已 AES-GCM 加密保存', 'success')
    }
    cfgForm.value.apiKey = ''
    editingConfigId.value = null
    showConfigForm.value = false
    await loadMeta()
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function activate(id) {
  try {
    await api.activateAiConfig(id)
    activeConfigId.value = id
    emit('notify', '已切换当前启用 AI 源', 'success')
    await loadMeta()
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function removeConfig(id) {
  if (!(await askConfirm('确定删除这个 AI API 配置吗？', { title: '删除 API 源', danger: true, confirmText: '删除' }))) return
  try {
    await api.deleteAiConfig(id)
    await loadMeta()
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

function readFilesAsDataUrls(files) {
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue
    if (file.size > 8 * 1024 * 1024) {
      emit('notify', `图片 ${file.name} 超过 8MB，请压缩后上传`, 'error')
      continue
    }
    const reader = new FileReader()
    reader.onload = () => {
      pendingImages.value.push(reader.result)
    }
    reader.readAsDataURL(file)
  }
}

function onPickImages(e) {
  readFilesAsDataUrls(Array.from(e.target.files || []))
  e.target.value = ''
}

function onPaste(e) {
  const items = Array.from(e.clipboardData?.items || [])
  const imageFiles = items.filter(i => i.type.startsWith('image/')).map(i => i.getAsFile()).filter(Boolean)
  if (imageFiles.length) {
    readFilesAsDataUrls(imageFiles)
  }
}

function stopStreaming() {
  if (streamAbortController) {
    streamAbortController.abort()
    streamAbortController = null
  }
}

async function send() {
  const text = input.value.trim() || (pendingImages.value.length ? '请帮我识别图里的设备型号、价格和尺寸参数，并弹出确认表单方便我入库。' : '')
  if (!text || sending.value) return
  if (!activeConfigId.value) {
    showConfigForm.value = true
    emit('notify', '请先添加一个 AI API 源并保存密钥', 'error')
    return
  }
  const imgs = [...pendingImages.value]
  const history = messages.value.slice(-8).map(m => ({ role: m.role, content: m.content }))
  messages.value.push({ role: 'user', content: text, images: imgs, toolsCalled: [], pendingActions: [] })
  const assistantIdx = messages.value.push({
    role: 'assistant',
    content: '',
    modelUsed: '',
    images: [],
    toolsCalled: [],
    pendingActions: [],
    _streaming: true,
    _status: '正在思考...'
  }) - 1
  const liveMsg = messages.value[assistantIdx]
  input.value = ''
  pendingImages.value = []
  sending.value = true
  streamAbortController = new AbortController()
  await scrollToBottom()
  try {
    await api.aiChatStream(
      { message: text, history, images: imgs, configId: activeConfigId.value },
      {
        onStatus: (st) => {
          liveMsg._status = st
          scrollToBottom()
        },
        onTool: (name) => {
          if (name) liveMsg.toolsCalled.push(name)
          scrollToBottom()
        },
        onDelta: (piece) => {
          if (!piece) return
          liveMsg._status = ''
          liveMsg.content += piece
          scrollToBottom()
        },
        onActions: (actions) => {
          liveMsg.pendingActions = (actions || []).map(a => ({ ...a, _state: a.status || 'pending' }))
          scrollToBottom()
        },
        onDone: (info) => {
          liveMsg._streaming = false
          liveMsg._status = ''
          if (info?.modelUsed) liveMsg.modelUsed = info.modelUsed
          if (!liveMsg.content && info?.reply) liveMsg.content = info.reply
          scrollToBottom()
        },
        onError: (errMsg) => {
          liveMsg._streaming = false
          liveMsg._status = ''
          liveMsg.content = (liveMsg.content ? liveMsg.content + '\n\n' : '') + '调用失败：' + errMsg
          scrollToBottom()
        }
      },
      streamAbortController.signal
    )
    liveMsg._streaming = false
    liveMsg._status = ''
  } catch (e) {
    liveMsg._streaming = false
    liveMsg._status = ''
    if (e?.name === 'AbortError') {
      liveMsg.content = (liveMsg.content ? liveMsg.content + '\n\n' : '') + '*（已手动停止生成）*'
    } else {
      liveMsg.content = '调用失败：' + e.message
    }
  } finally {
    streamAbortController = null
    sending.value = false
    await scrollToBottom()
  }
}

function onChatDrop(e) {
  isChatDragging.value = false
  const files = Array.from(e.dataTransfer?.files || [])
  if (files.length) {
    readFilesAsDataUrls(files)
  }
}

function findImagesForAction(action) {
  // 严格只使用当前这一轮提案自带的图片，绝不向历史消息回溯乱挂无关旧图
  return (action && Array.isArray(action.images) && action.images.length) ? action.images : []
}

function openConfirmForm(action) {
  if (action.type === 'SAVE_TEMPLATE') {
    tplActionRef.value = action
    const p = action.payload || {}
    tplForm.value = {
      templateId: p.templateId ?? null,
      name: p.name || '',
      baseMode: p.baseMode || 'TABLE',
      createMenu: Boolean(p.createMenu),
      menuName: p.menuName || p.name || '',
      menuIcon: p.menuIcon || (p.baseMode === 'CARD' ? 'Cpu' : 'Table2'),
      viewType: p.viewType || p.baseMode || 'TABLE',
      columns: (p.columns || []).map(c => ({
        key: c.key || '',
        label: c.label || '',
        type: c.type || 'text',
        unit: c.unit || '',
        required: Boolean(c.required),
        showInList: c.showInList !== false,
        optionsText: Array.isArray(c.options) ? c.options.join('，') : '',
        formula: c.formula || ''
      }))
    }
    tplModalVisible.value = true
    return
  }
  confirmingActionRef.value = action
  const p = action.payload || {}
  const imgs = findImagesForAction(action)
  confirmImages.value = imgs
  confirmAttachImages.value = imgs.length > 0
  confirmReplaceOldImages.value = false
  confirmForm.value = {
    itemId: p.itemId ?? null,
    itemGroup: p.itemGroup || 'EXT_COST',
    category: p.category || '公司外主材饰面',
    location: p.location || '全屋',
    name: p.name || '',
    model: p.model || '',
    quantity: p.quantity ?? 1,
    unit: p.unit || '项',
    unitPrice: p.unitPrice ?? '',
    paidAmount: p.paidAmount ?? '',
    status: p.status || (p.unitPrice != null ? '已选待下单' : '待报价'),
    vendorNote: p.vendorNote || '',
    bodySize: p.bodySize || '',
    cutoutSize: p.cutoutSize || '',
    powerWaterGas: p.powerWaterGas || '',
    plumbingPos: p.plumbingPos || '',
    remark: p.remark || ''
  }
  confirmModalVisible.value = true
}

async function submitConfirmForm() {
  if (!confirmForm.value.name.trim()) {
    emit('notify', '项目名称不能为空', 'error')
    return
  }
  confirmSaving.value = true
  try {
    const payload = {
      ...confirmForm.value,
      quantity: Number(confirmForm.value.quantity || 1),
      unitPrice: confirmForm.value.unitPrice === '' ? null : Number(confirmForm.value.unitPrice),
      paidAmount: confirmForm.value.paidAmount === '' ? null : Number(confirmForm.value.paidAmount)
    }
    const act = confirmingActionRef.value
    const imgsToSave = confirmAttachImages.value ? confirmImages.value : []
    const saved = await api.executeAiAction({
      actionId: act.actionId,
      type: act.type,
      title: act.title,
      description: act.description,
      payload,
      images: imgsToSave,
      replaceExistingImages: imgsToSave.length > 0 && confirmReplaceOldImages.value,
      status: 'done'
    })
    act.payload = saved?.id ? { ...payload, itemId: saved.id } : payload
    act._state = 'done'
    act.status = 'done'
    confirmModalVisible.value = false
    emit('notify', imgsToSave.length ? `已入库并保存 ${imgsToSave.length} 张参数图` : '已入库并重算总价', 'success')
    emit('data-changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    confirmSaving.value = false
  }
}

async function submitTplConfirm() {
  if (!tplForm.value.name.trim()) {
    emit('notify', '模板名称不能为空', 'error')
    return
  }
  const cols = tplForm.value.columns
    .filter(c => c.label && c.label.trim())
    .map((c, idx) => ({
      key: (c.key || `col_${idx + 1}`).trim(),
      label: c.label.trim(),
      type: c.type || 'text',
      unit: c.unit ? c.unit.trim() : null,
      required: Boolean(c.required),
      showInList: c.showInList !== false,
      options: c.type === 'select'
        ? String(c.optionsText || '').split(/[,，\n]/).map(s => s.trim()).filter(Boolean)
        : [],
      formula: c.type === 'formula' ? (c.formula || '').trim() : null
    }))
  tplSaving.value = true
  try {
    const act = tplActionRef.value
    const payload = {
      templateId: tplForm.value.templateId,
      name: tplForm.value.name.trim(),
      baseMode: tplForm.value.baseMode,
      columns: cols,
      createMenu: tplForm.value.createMenu,
      menuName: tplForm.value.menuName?.trim() || tplForm.value.name.trim(),
      menuIcon: tplForm.value.menuIcon,
      viewType: tplForm.value.viewType
    }
    const res = await api.executeAiAction({
      actionId: act.actionId,
      type: 'SAVE_TEMPLATE',
      title: act.title,
      description: act.description,
      payload,
      status: 'done'
    })
    act.payload = res?.template?.id ? { ...payload, templateId: res.template.id } : payload
    act._state = 'done'
    act.status = 'done'
    tplModalVisible.value = false
    emit('notify', res?.group ? '模板与左侧菜单已创建并绑定' : '视图模板已保存', 'success')
    emit('data-changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    tplSaving.value = false
  }
}

const ITEM_ACTION_TYPES = new Set(['CREATE_ITEM', 'UPDATE_PRICE'])
const EDITABLE_ACTION_TYPES = new Set(['CREATE_ITEM', 'UPDATE_PRICE', 'SAVE_TEMPLATE'])
function isItemAction(action) {
  return ITEM_ACTION_TYPES.has(action?.type)
}
function isEditableAction(action) {
  return EDITABLE_ACTION_TYPES.has(action?.type)
}

async function quickConfirmAction(action) {
  if (action._state !== 'pending') return
  action._state = 'saving'
  try {
    const imgsToSave = isItemAction(action) ? findImagesForAction(action) : []
    const saved = await api.executeAiAction({
      actionId: action.actionId,
      type: action.type,
      title: action.title,
      description: action.description,
      payload: action.payload,
      images: imgsToSave,
      replaceExistingImages: false,
      status: 'done'
    })
    if (saved?.id && isItemAction(action)) {
      action.payload = { ...(action.payload || {}), itemId: saved.id }
    }
    action._state = 'done'
    action.status = 'done'
    if (action.type === 'SAVE_TEMPLATE') {
      emit('notify', saved?.group ? '模板与菜单已一并创建' : '视图模板已保存', 'success')
    } else if (isItemAction(action)) {
      emit('notify', imgsToSave.length ? `已入库并附加 ${imgsToSave.length} 张图片` : '已入库并更新', 'success')
    } else {
      emit('notify', '已执行确认操作', 'success')
    }
    emit('data-changed')
  } catch (e) {
    action._state = 'pending'
    emit('notify', e.message, 'error')
  }
}

async function cancelAction(action) {
  action._state = 'cancelled'
  action.status = 'cancelled'
  try {
    await api.updateAiActionStatus(action.actionId, 'cancelled')
  } catch {}
}

function pendingCount(msg) {
  return (msg?.pendingActions || []).filter(a => a._state === 'pending').length
}

function actionStats(msg) {
  const list = msg?.pendingActions || []
  const total = list.length
  let done = 0
  let cancelled = 0
  let pending = 0
  for (const a of list) {
    if (a._state === 'done') done++
    else if (a._state === 'cancelled') cancelled++
    else pending++
  }
  const fail = msg?._batchFailCount || 0
  return { total, done, cancelled, pending, fail }
}

const batchBusy = ref(false)

async function confirmAllActions(msg) {
  const targets = (msg?.pendingActions || []).filter(a => a._state === 'pending')
  if (!targets.length || batchBusy.value) return
  batchBusy.value = true
  let okCount = 0
  let failCount = 0
  try {
    for (const act of targets) {
      act._state = 'saving'
      try {
        const imgsToSave = isItemAction(act) ? findImagesForAction(act) : []
        const saved = await api.executeAiAction({
          actionId: act.actionId,
          type: act.type,
          title: act.title,
          description: act.description,
          payload: act.payload,
          images: imgsToSave,
          replaceExistingImages: false,
          status: 'done'
        })
        if (saved?.id && isItemAction(act)) {
          act.payload = { ...(act.payload || {}), itemId: saved.id }
        }
        act._state = 'done'
        act.status = 'done'
        okCount++
      } catch {
        act._state = 'pending'
        failCount++
      }
    }
    msg._batchFailCount = failCount
    if (okCount > 0) {
      emit('data-changed')
    }
    const summary = `共 ${targets.length} 条，成功 ${okCount} 条，失败 ${failCount} 条`
    emit('notify', summary, failCount ? (okCount ? 'info' : 'error') : 'success')
    await scrollToBottom()
  } finally {
    batchBusy.value = false
  }
}

async function cancelAllActions(msg) {
  const targets = (msg?.pendingActions || []).filter(a => a._state === 'pending')
  for (const act of targets) {
    await cancelAction(act)
  }
  if (targets.length) {
    emit('notify', `已取消 ${targets.length} 项`, 'info')
  }
}

onMounted(loadMeta)
</script>

<template>
  <div class="page-fill">
    <div class="page-head">
      <div>
        <h1 class="page-title">AI 装修助手 & 自定义 API 源</h1>
        <p class="page-desc">会话自动存入 MySQL · 支持 Markdown 表格、发图识别参数、弹窗修改确认入库</p>
      </div>
      <div class="head-actions">
        <button class="btn" @click="clearChat"><Eraser :size="15" /> 清空会话</button>
        <button class="btn btn-primary" @click="showConfigForm ? (showConfigForm = false) : openNewConfig()">
          <Plus :size="15" /> {{ showConfigForm ? '收起配置' : '添加 API 源' }}
        </button>
      </div>
    </div>

    <div class="ai-layout">
      <div
        class="card chat-card"
        :class="{ 'drag-over': isChatDragging }"
        @dragover.prevent="isChatDragging = true"
        @dragleave.self="isChatDragging = false"
        @drop.prevent="onChatDrop"
      >
        <div ref="msgScrollRef" class="chat-messages">
          <div v-for="(m, idx) in messages" :key="m.id || idx" class="msg" :class="m.role">
            <div v-if="m.images && m.images.length" style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px">
              <img
                v-for="(src, i) in m.images"
                :key="i"
                :src="src"
                style="max-width:160px; max-height:140px; border-radius:6px; border:1px solid rgba(255,255,255,0.25); object-fit:cover"
              />
            </div>
            <div v-if="m.role === 'assistant'" class="md-body" v-html="renderMd(m.content)"></div>
            <div v-else>{{ m.content }}</div>
            <div v-if="m._streaming && m._status" class="small muted" style="margin-top:4px">{{ m._status }}</div>
            <span v-else-if="m._streaming" style="display:inline-block; width:7px; height:14px; background:var(--primary); opacity:0.65; vertical-align:middle; margin-left:2px; border-radius:2px"></span>

            <div v-if="m.toolsCalled && m.toolsCalled.length" style="display:flex; gap:4px; flex-wrap:wrap; margin-top:8px">
              <span v-for="t in m.toolsCalled" :key="t" class="badge badge-blue">
                <Wrench :size="10" style="margin-right:3px" /> {{ t }}
              </span>
            </div>

            <!-- 单条提案：保持简洁单卡片 -->
            <div v-if="(m.pendingActions || []).length === 1" class="action-card">
              <div class="action-card-title">{{ m.pendingActions[0].title }}</div>
              <div class="action-card-desc">{{ m.pendingActions[0].description }}</div>
              <div v-if="m.pendingActions[0].type === 'SAVE_TEMPLATE' && m.pendingActions[0].payload?.columns?.length" style="display:flex; gap:4px; flex-wrap:wrap; margin-bottom:8px">
                <span v-for="c in m.pendingActions[0].payload.columns" :key="c.key || c.label" class="badge badge-teal">
                  {{ c.label }} · {{ columnTypeLabel(c.type) }}{{ c.unit ? `(${c.unit})` : '' }}
                </span>
              </div>
              <div v-if="m.pendingActions[0]._state === 'pending'" style="display:flex; gap:8px; flex-wrap:wrap">
                <button v-if="isEditableAction(m.pendingActions[0])" class="btn btn-sm btn-primary" @click="openConfirmForm(m.pendingActions[0])">
                  <Pencil :size="12" /> 修改确认
                </button>
                <button class="btn btn-sm btn-success" @click="quickConfirmAction(m.pendingActions[0])">{{ m.pendingActions[0].type === 'SAVE_TEMPLATE' ? '确认创建' : (isItemAction(m.pendingActions[0]) ? '直接入库' : '确认执行') }}</button>
                <button class="btn btn-sm" @click="cancelAction(m.pendingActions[0])">取消</button>
              </div>
              <div v-else-if="m.pendingActions[0]._state === 'saving'" class="small muted">正在入库...</div>
              <div v-else-if="m.pendingActions[0]._state === 'done'" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap">
                <span class="small" style="color:var(--success); font-weight:600">
                  <CheckCircle2 :size="13" style="vertical-align:middle" /> 已完成
                </span>
                <button v-if="isEditableAction(m.pendingActions[0])" class="btn btn-sm" @click="openConfirmForm(m.pendingActions[0])">
                  <Pencil :size="12" /> 修改
                </button>
              </div>
              <div v-else class="small muted">已取消</div>
            </div>

            <!-- 多条提案（≥2）：合并成一个紧凑统一确认表格面板 -->
            <div
              v-else-if="(m.pendingActions || []).length >= 2"
              style="margin-top:10px; border:1px solid #cbd5e1; border-radius:10px; overflow:hidden; background:#fff"
            >
              <div style="overflow-x:auto">
                <table style="width:100%; font-size:12.5px; border-collapse:collapse">
                  <thead>
                    <tr style="background:#f8fafc">
                      <th style="position:static; padding:7px 10px">待确认变更（{{ m.pendingActions.length }} 项）</th>
                      <th style="position:static; padding:7px 10px">摘要</th>
                      <th style="position:static; padding:7px 10px; width:140px; text-align:right">状态 / 操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="act in m.pendingActions" :key="act.actionId">
                      <td style="padding:7px 10px; font-weight:600; color:#0f172a; vertical-align:middle">
                        {{ act.title }}
                      </td>
                      <td style="padding:7px 10px; color:#64748b; font-size:12px; vertical-align:middle; max-width:320px">
                        {{ act.description }}
                      </td>
                      <td style="padding:7px 10px; text-align:right; white-space:nowrap; vertical-align:middle">
                        <template v-if="act._state === 'pending'">
                          <button v-if="isEditableAction(act)" class="btn btn-sm btn-icon" title="修改确认" @click="openConfirmForm(act)"><Pencil :size="12" /></button>
                          <button class="btn btn-sm btn-icon btn-success" style="margin-left:4px" title="确认执行" @click="quickConfirmAction(act)"><CheckCircle2 :size="12" /></button>
                          <button class="btn btn-sm btn-icon" style="margin-left:4px" title="取消" @click="cancelAction(act)"><X :size="12" /></button>
                        </template>
                        <span v-else-if="act._state === 'saving'" class="small muted">执行中...</span>
                        <template v-else-if="act._state === 'done'">
                          <span class="badge badge-green">已完成</span>
                          <button v-if="isEditableAction(act)" class="btn btn-sm btn-icon" style="margin-left:5px" title="修改" @click="openConfirmForm(act)"><Pencil :size="12" /></button>
                        </template>
                        <span v-else class="badge badge-slate">已取消</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div
                style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; padding:8px 12px; background:#f8fafc; border-top:1px solid #e2e8f0"
              >
                <div class="small" style="display:flex; align-items:center; gap:10px; flex-wrap:wrap">
                  <span style="color:#475569">
                    共 <strong>{{ actionStats(m).total }}</strong> 条 · 成功 <strong style="color:var(--success)">{{ actionStats(m).done }}</strong> 条 · 失败 <strong :style="{ color: actionStats(m).fail ? 'var(--danger)' : '#64748b' }">{{ actionStats(m).fail }}</strong> 条
                    <template v-if="actionStats(m).cancelled"> · 取消 <strong>{{ actionStats(m).cancelled }}</strong> 条</template>
                  </span>
                  <span v-if="actionStats(m).pending >= 1" class="bold" style="color:var(--primary)">待确认 {{ actionStats(m).pending }} 条</span>
                </div>
                <div v-if="actionStats(m).pending >= 1" style="display:flex; gap:6px">
                  <button class="btn btn-sm btn-success" :disabled="batchBusy" @click="confirmAllActions(m)">
                    {{ batchBusy ? '入库中...' : '一键全部入库' }}
                  </button>
                  <button class="btn btn-sm" :disabled="batchBusy" @click="cancelAllActions(m)">全部取消</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div v-if="pendingImages.length" class="chat-img-preview">
          <div v-for="(src, i) in pendingImages" :key="i" class="chat-img-chip">
            <img :src="src" />
            <button @click="pendingImages.splice(i, 1)">×</button>
          </div>
        </div>

        <div class="chat-input-bar">
          <button class="btn btn-icon" title="上传或拍摄截图（支持粘贴 Ctrl+V）" @click="imgInput?.click()">
            <ImagePlus :size="18" />
          </button>
          <input ref="imgInput" type="file" accept="image/*" multiple style="display:none" @change="onPickImages" />
          <input
            v-model="input"
            placeholder="发消息或 Ctrl+V 粘贴商品截图／报价单，让 AI 识别并弹确认表单..."
            @keyup.enter="send"
            @paste="onPaste"
          />
          <button v-if="sending" type="button" class="btn btn-danger" @click="stopStreaming">
            <Square :size="14" /> 停止
          </button>
          <button v-else class="btn btn-primary" @click="send">
            <Send :size="15" /> 发送
          </button>
        </div>
      </div>

      <div class="ai-side-panel">
        <div v-if="showConfigForm" class="card card-pad">
          <div class="card-title">{{ editingConfigId ? '编辑 AI API 源' : '新增 AI API 源（密钥加密存储）' }}</div>
          <div class="chips" style="margin-bottom:10px">
            <button v-for="p in PRESETS" :key="p.name" class="chip" @click="applyPreset(p)">{{ p.name }}</button>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px">
            <div class="form-field"><label>名称</label><input v-model="cfgForm.providerName" /></div>
            <div class="form-field">
              <label>Base URL（OpenAI 兼容）</label>
              <input v-model="cfgForm.baseUrl" placeholder="https://api.deepseek.com" />
              <div class="small muted" style="font-size:11px; margin-top:2px">
                DeepSeek OpenAI 协议：<code>https://api.deepseek.com</code>（Anthropic 协议地址 <code>https://api.deepseek.com/anthropic</code> 暂不适用于当前通道）
              </div>
            </div>
            <div class="form-field">
              <label>模型名称</label>
              <input v-model="cfgForm.model" placeholder="deepseek-flash" />
              <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap; margin-top:3px">
                <span class="small muted" style="font-size:11px">DeepSeek 常用：</span>
                <button type="button" class="chip" style="padding:1px 8px; font-size:11px" :class="{ active: cfgForm.model === 'deepseek-flash' }" @click="cfgForm.model = 'deepseek-flash'">deepseek-flash</button>
                <button type="button" class="chip" style="padding:1px 8px; font-size:11px" :class="{ active: cfgForm.model === 'deepseek-v4-pro' }" @click="cfgForm.model = 'deepseek-v4-pro'">deepseek-v4-pro</button>
              </div>
            </div>
            <div class="form-field">
              <label>API Key{{ editingConfigId ? '（留空则保留原密钥）' : '（后端 AES-256-GCM 加密）' }}</label>
              <input v-model="cfgForm.apiKey" type="password" :placeholder="editingConfigId ? '不改密钥请留空' : 'sk-...'" />
            </div>
            <div style="display:flex; gap:8px">
              <button class="btn btn-primary" style="flex:1" @click="saveConfig">{{ editingConfigId ? '保存修改' : '加密保存并启用' }}</button>
              <button class="btn" @click="showConfigForm = false; editingConfigId = null">取消</button>
            </div>
          </div>
        </div>

        <div class="card card-pad">
          <div class="card-title">已保存的 API 源</div>
          <div v-if="!configs.length" class="small muted">尚未配置，点右上角「添加 API 源」即可接入。</div>
          <div v-else style="display:flex; flex-direction:column; gap:8px">
            <div
              v-for="c in configs"
              :key="c.id"
              style="border:1px solid var(--border); border-radius:8px; padding:10px; background:var(--surface-alt)"
            >
              <div style="display:flex; justify-content:space-between; align-items:center">
                <strong style="font-size:13px">{{ c.providerName }}</strong>
                <span v-if="c.isActive" class="badge badge-green">当前启用</span>
                <button v-else class="btn btn-sm" @click="activate(c.id)">启用</button>
              </div>
              <div class="small muted" style="margin-top:4px; word-break:break-all">{{ c.baseUrl }}</div>
              <div class="small muted">模型：{{ c.model }}</div>
              <div class="small muted">密钥：{{ c.apiKeyMask }}</div>
              <div style="display:flex; justify-content:flex-end; gap:6px; margin-top:6px">
                <button class="btn btn-sm" @click="editConfig(c)"><Pencil :size="12" /> 编辑</button>
                <button class="btn btn-sm btn-icon btn-danger" @click="removeConfig(c.id)"><Trash2 :size="12" /></button>
              </div>
            </div>
          </div>
        </div>

        <div class="card card-pad">
          <div class="card-title">已暴露工具（兼容 MCP 协议）</div>
          <div style="display:flex; flex-direction:column; gap:6px">
            <div v-for="t in mcpTools" :key="t.name" class="small">
              <div class="bold" style="color:var(--primary)">{{ t.name }}</div>
              <div class="muted">{{ t.description }}</div>
            </div>
          </div>
          <div class="small muted" style="margin-top:8px">外部客户端接口：<code>/api/mcp/tools</code></div>
        </div>
      </div>
    </div>

    <!-- AI 提案修改确认弹窗 -->
    <div v-if="confirmModalVisible" class="modal-mask" @click.self="confirmModalVisible = false">
      <div class="modal-box" style="max-width: 600px">
        <div class="modal-head">
          <h3>确认并修改 AI 建议（核对后入库）</h3>
          <button class="btn btn-sm btn-icon" @click="confirmModalVisible = false"><X :size="16" /></button>
        </div>
        <div class="modal-body">
          <div class="form-grid">
            <div class="form-field full"><label>项目名称 *</label><input v-model="confirmForm.name" /></div>
            <div class="form-field"><label>分组／分类</label><input v-model="confirmForm.category" /></div>
            <div class="form-field"><label>空间／阶段</label><input v-model="confirmForm.location" /></div>
            <div class="form-field"><label>数量 / 单位</label><div style="display:flex; gap:6px"><input v-model="confirmForm.quantity" type="number" step="0.01" style="flex:1" /><input v-model="confirmForm.unit" style="width:60px" /></div></div>
            <div class="form-field"><label>状态</label><input v-model="confirmForm.status" /></div>
            <div class="form-field"><label>预算／报价单价（元）</label><input v-model="confirmForm.unitPrice" type="number" step="0.01" /></div>
            <div class="form-field"><label>最终实付（元，选填）</label><input v-model="confirmForm.paidAmount" type="number" step="0.01" /></div>
            <div class="form-field"><label>型号／规格</label><input v-model="confirmForm.model" /></div>
            <div class="form-field"><label>渠道说明</label><input v-model="confirmForm.vendorNote" /></div>
            <div class="form-field"><label>机身尺寸（mm）</label><input v-model="confirmForm.bodySize" /></div>
            <div class="form-field"><label>开孔／预留净尺寸（mm）</label><input v-model="confirmForm.cutoutSize" /></div>
            <div class="form-field"><label>供电／水压／气源</label><input v-model="confirmForm.powerWaterGas" /></div>
            <div class="form-field"><label>给排水与接口位置</label><input v-model="confirmForm.plumbingPos" /></div>
            <div class="form-field full"><label>备注</label><textarea v-model="confirmForm.remark" rows="2" /></div>
            <div v-if="confirmImages.length" class="form-field full" style="background:var(--surface-alt); border:1px solid var(--border); border-radius:8px; padding:10px">
              <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:8px">
                <label style="display:flex; align-items:center; gap:5px; cursor:pointer; font-size:13px; color:var(--text)">
                  <input v-model="confirmAttachImages" type="checkbox" /> 同时将本次 {{ confirmImages.length }} 张图片存入 MinIO 并挂到该项目
                </label>
                <label v-if="confirmAttachImages && confirmForm.itemId" style="display:flex; align-items:center; gap:5px; cursor:pointer; font-size:12px; color:var(--danger)">
                  <input v-model="confirmReplaceOldImages" type="checkbox" /> 先清空该项目旧图片（替换旧图）
                </label>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap">
                <img v-for="(src, i) in confirmImages" :key="i" :src="src" style="width:64px; height:64px; object-fit:cover; border-radius:6px; border:1px solid var(--border)" />
              </div>
            </div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn" @click="confirmModalVisible = false">取消</button>
          <button class="btn btn-primary" :disabled="confirmSaving" @click="submitConfirmForm">
            {{ confirmSaving ? '正在入库...' : '确认保存入库' }}
          </button>
        </div>
      </div>
    </div>

    <!-- AI 视图模板 & 菜单确认弹窗 -->
    <div v-if="tplModalVisible" class="modal-mask" @click.self="tplModalVisible = false">
      <div class="modal-box" style="max-width: 680px">
        <div class="modal-head">
          <h3>确认视图模板提案</h3>
          <button class="btn btn-sm btn-icon" @click="tplModalVisible = false"><X :size="16" /></button>
        </div>
        <div class="modal-body" style="max-height: 68vh; overflow-y: auto">
          <div class="form-grid" style="margin-bottom:12px">
            <div class="form-field"><label>模板名称 *</label><input v-model="tplForm.name" /></div>
            <div class="form-field">
              <label>基础模式</label>
              <select v-model="tplForm.baseMode">
                <option value="TABLE">明细表格</option>
                <option value="CARD">卡片参数</option>
              </select>
            </div>
            <div class="form-field full" style="display:flex; flex-direction:row; align-items:center; gap:10px; flex-wrap:wrap; background:var(--surface-alt); padding:8px 10px; border-radius:8px; border:1px solid var(--border)">
              <label style="display:flex; align-items:center; gap:5px; cursor:pointer; font-size:13px; margin:0">
                <input v-model="tplForm.createMenu" type="checkbox" /> 同时在左侧新建并绑定菜单
              </label>
              <input v-if="tplForm.createMenu" v-model="tplForm.menuName" placeholder="菜单名称" style="flex:1; min-width:120px" />
              <select v-if="tplForm.createMenu" v-model="tplForm.viewType" style="width:110px">
                <option value="TABLE">表格视图</option>
                <option value="CARD">卡片视图</option>
              </select>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px">
            <span class="small bold">自定义列（{{ tplForm.columns.length }}）</span>
            <button type="button" class="btn btn-sm" @click="tplForm.columns.push({ key: `col_${tplForm.columns.length + 1}`, label: '', type: 'text', unit: '', required: false, showInList: true, optionsText: '' })">
              <Plus :size="12" /> 添加列
            </button>
          </div>
          <div style="display:flex; flex-direction:column; gap:6px">
            <div v-for="(c, i) in tplForm.columns" :key="i" style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; padding:6px 8px; border:1px solid var(--border); border-radius:7px; background:#fff">
              <input v-model="c.label" placeholder="列名" style="flex:1.2; min-width:95px; padding:4px 7px; border:1px solid var(--border-strong); border-radius:5px; font-size:12px" />
              <select v-model="c.type" style="width:105px; padding:4px 6px; border:1px solid var(--border-strong); border-radius:5px; font-size:12px">
                <option v-for="t in COLUMN_TYPES" :key="t.value" :value="t.value">{{ t.label }}</option>
              </select>
              <input v-model="c.unit" placeholder="单位" style="width:55px; padding:4px 6px; border:1px solid var(--border-strong); border-radius:5px; font-size:12px" />
              <input v-if="c.type === 'select'" v-model="c.optionsText" placeholder="选项逗号分隔" style="flex:1; min-width:120px; padding:4px 6px; border:1px solid var(--border-strong); border-radius:5px; font-size:12px" />
              <input v-if="c.type === 'formula'" v-model="c.formula" placeholder="公式如 {a} * {b}" style="flex:1; min-width:140px; padding:4px 6px; border:1px solid var(--border-strong); border-radius:5px; font-size:12px; font-family:monospace" />
              <label class="small" style="display:flex; align-items:center; gap:3px; cursor:pointer"><input v-model="c.showInList" type="checkbox" /> 展示</label>
              <button type="button" class="btn btn-sm btn-icon btn-danger" @click="tplForm.columns.splice(i, 1)"><Trash2 :size="12" /></button>
            </div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn" @click="tplModalVisible = false">取消</button>
          <button class="btn btn-primary" :disabled="tplSaving" @click="submitTplConfirm">
            {{ tplSaving ? '正在保存...' : '确认保存模板' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
