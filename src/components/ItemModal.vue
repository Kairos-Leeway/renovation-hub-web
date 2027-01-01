<script setup>
import { ref, computed, watch } from 'vue'
import { X, Upload, Plus, ChevronDown, ChevronRight, FileText, FileSpreadsheet, Paperclip, ExternalLink } from 'lucide-vue-next'
import { api, fileUrl } from '../api.js'
import { askConfirm } from '../confirm.js'
import { parseExtra, formatExtraValue, NATIVE_FIELD_KEYS } from '../templateUtils.js'

const props = defineProps({
  visible: Boolean,
  houseId: Number,
  item: Object,
  defaultGroup: { type: String, default: 'DEVICE' },
  groups: { type: Array, default: () => [] },
  categories: { type: Array, default: () => [] },
  templates: { type: Array, default: () => [] }
})
const emit = defineEmits(['close', 'saved', 'categories-changed', 'preview', 'notify'])

const LOCATIONS = ['厨房', '阳台', '卫生间', '楼梯下餐边柜', '客厅', '入户门', '顶楼阁楼', '顶楼屋面', '水电阶段', '泥瓦阶段', '木作油漆', '全屋', '待定／全屋']
const STATUSES = ['已签约', '已选待下单', '待报价', '待发生', '待询价', '已下单', '已到货', '已安装', '自购预算', '已结清']

const saving = ref(false)
const uploading = ref(false)
const uploadPct = ref(0)
const uploadTip = ref('')
const isDragging = ref(false)
const attachments = ref([])
const fileInput = ref(null)

function isImageAtt(att) {
  if (att?.contentType && att.contentType.startsWith('image/')) return true
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(att?.fileName || '')
}
function isExcelAtt(att) {
  return /\.(xlsx?|csv)$/i.test(att?.fileName || '')
}
function fmtSize(bytes) {
  const b = Number(bytes || 0)
  if (b < 1024) return b + ' B'
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB'
  return (b / (1024 * 1024)).toFixed(1) + ' MB'
}

// 渐进展开：默认只展示最核心的 5 项，填小五金几秒钟搞定
const showMoreInfo = ref(false)
const showSpecs = ref(false)
const showAttach = ref(false)

// 行内快速新建分组
const addingCat = ref(false)
const quickCatName = ref('')

const form = ref(emptyForm('DEVICE'))
const extraValues = ref({})

const activeGroupObj = computed(() => props.groups.find(g => g.code === form.value.itemGroup) || null)
const activeTemplate = computed(() => {
  const tid = activeGroupObj.value?.templateId
  if (!tid) return null
  return props.templates.find(t => t.id === tid) || null
})
const customCols = computed(() => activeTemplate.value?.columns || [])
const ungroupedCustomCols = computed(() => customCols.value.filter(c => !c.section || !String(c.section).trim()))
const groupedCustomSections = computed(() => {
  const map = new Map()
  for (const c of customCols.value) {
    const sec = c.section ? String(c.section).trim() : ''
    if (!sec) continue
    if (!map.has(sec)) map.set(sec, [])
    map.get(sec).push(c)
  }
  return Array.from(map.entries()).map(([name, cols]) => ({ name, cols }))
})
const openSections = ref({})
function toggleSection(name) {
  openSections.value[name] = !openSections.value[name]
}
const tplConfig = computed(() => ({
  showMoreInfo: activeTemplate.value?.config?.showMoreInfo === true,
  showSpecs: activeTemplate.value?.config?.showSpecs === true,
  showAttachments: activeTemplate.value?.config?.showAttachments !== false,
  showStatus: activeTemplate.value?.config?.showStatus === true && !customCols.value.some(c => c.key === 'status')
}))

const availableCategories = computed(() => {
  const list = props.categories.filter(c => c.itemGroup === form.value.itemGroup).map(c => c.name)
  if (form.value.category && !list.includes(form.value.category)) {
    list.push(form.value.category)
  }
  return list
})

function emptyForm(group) {
  const groupCats = props.categories.filter(c => c.itemGroup === group)
  return {
    id: null,
    itemGroup: group,
    category: groupCats[0]?.name || (group === 'DEVICE' ? '家电设备' : '公司外主材饰面'),
    location: group === 'DEVICE' ? '厨房' : '全屋',
    name: '',
    model: '',
    quantity: 1,
    unit: group === 'DEVICE' ? '台' : '项',
    unitPrice: '',
    paidAmount: '',
    status: group === 'DEVICE' ? '已选待下单' : '待报价',
    vendorNote: '',
    bodySize: '',
    cutoutSize: '',
    powerWaterGas: '',
    plumbingPos: '',
    sourceUrl: '',
    remark: '',
    sortOrder: 100
  }
}

watch(
  () => [props.visible, props.item, props.defaultGroup],
  () => {
    if (!props.visible) return
    addingCat.value = false
    quickCatName.value = ''
    if (props.item) {
      form.value = {
        id: props.item.id,
        itemGroup: props.item.itemGroup,
        category: props.item.category,
        location: props.item.location || '全屋',
        name: props.item.name || '',
        model: props.item.model || '',
        quantity: props.item.quantity ?? 1,
        unit: props.item.unit || '项',
        unitPrice: props.item.unitPrice ?? '',
        paidAmount: props.item.paidAmount ?? '',
        status: props.item.status || '待报价',
        vendorNote: props.item.vendorNote || '',
        bodySize: props.item.bodySize || '',
        cutoutSize: props.item.cutoutSize || '',
        powerWaterGas: props.item.powerWaterGas || '',
        plumbingPos: props.item.plumbingPos || '',
        sourceUrl: props.item.sourceUrl || '',
        remark: props.item.remark || '',
        sortOrder: props.item.sortOrder ?? 100
      }
      const ex = parseExtra(props.item.extraJson)
      for (const nk of NATIVE_FIELD_KEYS) {
        if (props.item[nk] !== undefined && props.item[nk] !== null && String(props.item[nk]).trim() !== '') {
          ex[nk] = props.item[nk]
        }
      }
      extraValues.value = ex
      attachments.value = [...(props.item.attachments || [])]
      showMoreInfo.value = Boolean(form.value.model || form.value.vendorNote || form.value.sourceUrl || form.value.remark)
      showSpecs.value = Boolean(form.value.bodySize || form.value.cutoutSize || form.value.powerWaterGas || form.value.plumbingPos)
      showAttach.value = attachments.value.length > 0
    } else {
      form.value = emptyForm(props.defaultGroup)
      extraValues.value = {}
      attachments.value = []
      showMoreInfo.value = false
      showSpecs.value = false
      showAttach.value = false
    }
  },
  { immediate: true }
)

function onGroupSwitch() {
  const list = props.categories.filter(c => c.itemGroup === form.value.itemGroup)
  if (list.length && !list.some(c => c.name === form.value.category)) {
    form.value.category = list[0].name
  }
}

async function createQuickCategory() {
  const name = quickCatName.value.trim()
  if (!name) return
  try {
    await api.createCategory({ houseId: props.houseId, itemGroup: form.value.itemGroup, name, sortOrder: 100 })
    form.value.category = name
    quickCatName.value = ''
    addingCat.value = false
    emit('notify', `已新建分组「${name}」`, 'success')
    emit('categories-changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function save() {
  if (!form.value.name.trim()) {
    emit('notify', '请填写项目名称', 'error')
    return
  }
  for (const col of customCols.value) {
    if (col.type === 'formula') continue
    if (col.required) {
      const v = extraValues.value[col.key]
      if (v === undefined || v === null || String(v).trim() === '') {
        emit('notify', `请填写自定义字段「${col.label}」`, 'error')
        return
      }
    }
  }
  saving.value = true
  try {
    const cleanExtra = {}
    const nativePatch = {}
    Object.entries(extraValues.value || {}).forEach(([k, v]) => {
      const val = v === undefined || v === null || String(v).trim() === '' ? null : v
      if (NATIVE_FIELD_KEYS.has(k)) {
        if (customCols.value.some(c => c.key === k)) {
          nativePatch[k] = val
        }
      } else if (val !== null) {
        cleanExtra[k] = val
      }
    })
    const payload = {
      ...form.value,
      ...nativePatch,
      houseId: props.houseId,
      quantity: Number(form.value.quantity || 1),
      unitPrice: form.value.unitPrice === '' ? null : Number(form.value.unitPrice),
      paidAmount: form.value.paidAmount === '' ? null : Number(form.value.paidAmount),
      extraJson: Object.keys(cleanExtra).length ? JSON.stringify(cleanExtra) : null
    }
    const saved = form.value.id
      ? await api.updateItem(form.value.id, payload)
      : await api.createItem(payload)
    form.value.id = saved.id
    emit('notify', '已保存并自动重算总价', 'success')
    emit('saved', saved)
    emit('close')
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    saving.value = false
  }
}

async function uploadFiles(files) {
  const validFiles = files.filter(f => f && f.size > 0)
  if (!validFiles.length) return
  if (!form.value.id) {
    if (!form.value.name.trim()) {
      emit('notify', '请先填写项目名称，系统会自动先保存再上传附件', 'error')
      return
    }
    try {
      const payload = {
        ...form.value,
        houseId: props.houseId,
        quantity: Number(form.value.quantity || 1),
        unitPrice: form.value.unitPrice === '' ? null : Number(form.value.unitPrice),
        paidAmount: form.value.paidAmount === '' ? null : Number(form.value.paidAmount)
      }
      const created = await api.createItem(payload)
      form.value.id = created.id
    } catch (err) {
      emit('notify', err.message, 'error')
      return
    }
  }
  uploading.value = true
  uploadPct.value = 0
  uploadTip.value = ''
  try {
    for (const file of validFiles) {
      const att = await api.uploadAttachmentSmart(
        form.value.id,
        file,
        file.name.replace(/\.[^.]+$/, ''),
        (pct, tip) => {
          uploadPct.value = pct
          uploadTip.value = tip
        }
      )
      attachments.value.push(att)
    }
    emit('notify', `已上传 ${validFiles.length} 个附件到 MinIO`, 'success')
    emit('saved')
  } catch (err) {
    emit('notify', err.message, 'error')
  } finally {
    uploading.value = false
    uploadTip.value = ''
  }
}

async function onFileChange(e) {
  const files = Array.from(e.target.files || [])
  e.target.value = ''
  await uploadFiles(files)
}

async function onDropFiles(e) {
  isDragging.value = false
  const files = Array.from(e.dataTransfer?.files || [])
  await uploadFiles(files)
}

async function removeAttachment(att) {
  if (!(await askConfirm(`确定删除图片「${att.fileName}」吗？`, { title: '删除图片', danger: true, confirmText: '删除' }))) return
  try {
    await api.deleteAttachment(att.id)
    attachments.value = attachments.value.filter(a => a.id !== att.id)
    emit('notify', '图片已删除', 'success')
    emit('saved')
  } catch (err) {
    emit('notify', err.message, 'error')
  }
}
</script>

<template>
  <div v-if="visible" class="modal-mask" @click.self="$emit('close')">
    <div class="modal-box" style="max-width: 600px">
      <div class="modal-head">
        <h3>{{ form.id ? '编辑项目' : '快速录入' }}</h3>
        <button class="btn btn-sm btn-icon" @click="$emit('close')"><X :size="16" /></button>
      </div>
      <div class="modal-body">
        <!-- 核心必填区：录入一个小五金只要 3 秒 -->
        <div class="form-grid">
          <div class="form-field full">
            <label>项目名称 *</label>
            <input v-model="form.name" placeholder="例如：潜水艇角阀 / 踢脚线 / 方太 V18 洗碗机" @keyup.enter="save" />
          </div>

          <div class="form-field">
            <label>归属菜单页签</label>
            <select v-model="form.itemGroup" @change="onGroupSwitch">
              <option v-for="g in groups" :key="g.code" :value="g.code">{{ g.name }}</option>
            </select>
          </div>

          <div class="form-field">
            <label style="display:flex; justify-content:space-between; align-items:center">
              <span>分组／分类</span>
              <button
                type="button"
                style="border:none; background:none; color:var(--primary); font-size:11px; cursor:pointer; padding:0; display:inline-flex; align-items:center; gap:2px; font-weight:600"
                @click="addingCat = !addingCat"
              >
                <Plus :size="12" /> {{ addingCat ? '取消' : '新建分组' }}
              </button>
            </label>
            <div v-if="addingCat" style="display:flex; gap:6px">
              <input v-model="quickCatName" placeholder="输入分组名如 小五金" style="flex:1; min-width:0" @keyup.enter="createQuickCategory" />
              <button type="button" class="btn btn-sm btn-primary" @click="createQuickCategory">添加</button>
            </div>
            <select v-else v-model="form.category">
              <option v-for="c in availableCategories" :key="c" :value="c">{{ c }}</option>
            </select>
          </div>

          <div class="form-field">
            <label>单价／报价（元）</label>
            <input v-model="form.unitPrice" type="number" step="0.01" placeholder="留空 = 待报价" />
          </div>

          <div class="form-field">
            <label style="display:flex; justify-content:space-between; align-items:center">
              <span>已付金额（分段付款可填）</span>
              <button
                v-if="form.paidAmount !== '' && form.paidAmount !== null"
                type="button"
                style="border:none; background:none; color:var(--danger); font-size:11px; cursor:pointer; padding:0; font-weight:600"
                @click="form.paidAmount = ''"
              >× 清空</button>
            </label>
            <input v-model="form.paidAmount" type="number" step="0.01" placeholder="未结清时不影响合同总价" />
          </div>

          <div class="form-field">
            <label>空间／阶段</label>
            <input v-model="form.location" list="loc-options" placeholder="厨房 / 阳台 / 全屋" />
            <datalist id="loc-options">
              <option v-for="l in LOCATIONS" :key="l" :value="l" />
            </datalist>
          </div>

          <div class="form-field">
            <label>{{ tplConfig.showStatus ? '数量 / 单位 / 状态' : '数量 / 单位' }}</label>
            <div style="display:flex; gap:6px">
              <input v-model="form.quantity" type="number" step="0.01" min="0.01" :style="tplConfig.showStatus ? 'width:68px' : 'flex:1'" />
              <input v-model="form.unit" placeholder="件" :style="tplConfig.showStatus ? 'width:52px' : 'width:80px'" />
              <select v-if="tplConfig.showStatus" v-model="form.status" style="flex:1; min-width:0">
                <option v-for="s in STATUSES" :key="s" :value="s">{{ s }}</option>
              </select>
            </div>
          </div>
        </div>

        <!-- 自定义模板字段（未分组直接展示 + 同名分组折叠成组合表单） -->
        <div v-if="ungroupedCustomCols.length" style="margin-top:14px; border:1px solid #bfdbfe; background:#eff6ff66; border-radius:9px; padding:12px">
          <div class="small bold" style="color:var(--primary); margin-bottom:8px">
            模板自定义字段 · {{ activeTemplate?.name }}
          </div>
          <div class="form-grid">
            <div v-for="col in ungroupedCustomCols" :key="col.key" class="form-field" :class="{ full: col.type === 'textarea' || col.type === 'url' }">
              <label>
                {{ col.label }}{{ col.unit ? `（${col.unit}）` : '' }}<span v-if="col.required && col.type !== 'formula'" style="color:var(--danger)"> *</span>
                <span v-if="col.type === 'formula'" class="badge badge-blue" style="margin-left:4px; font-size:10px">公式自动算</span>
                <span v-else-if="col.type === 'url'" class="badge badge-slate" style="margin-left:4px; font-size:10px">链接</span>
              </label>
              <input
                v-if="col.type === 'formula'"
                :value="formatExtraValue(col, null, form, extraValues)"
                readonly
                style="background:#f1f5f9; color:var(--primary); font-weight:600; cursor:default"
                :title="col.formula || ''"
              />
              <textarea v-else-if="col.type === 'textarea'" v-model="extraValues[col.key]" rows="2" />
              <select v-else-if="col.type === 'select'" v-model="extraValues[col.key]">
                <option value="">请选择</option>
                <option v-for="opt in (col.options || [])" :key="opt" :value="opt">{{ opt }}</option>
              </select>
              <input v-else-if="col.type === 'date'" v-model="extraValues[col.key]" type="date" />
              <input v-else-if="col.type === 'url'" v-model="extraValues[col.key]" type="url" placeholder="https://..." />
              <input v-else-if="col.type === 'number' || col.type === 'money'" v-model="extraValues[col.key]" type="number" step="0.01" :placeholder="col.type === 'money' ? '元' : (col.unit || '')" />
              <input v-else v-model="extraValues[col.key]" type="text" :placeholder="col.unit || ''" />
            </div>
          </div>
        </div>

        <!-- 自定义组合表单分组（如模板里定义的「尺寸与预留」组合） -->
        <div
          v-for="sec in groupedCustomSections"
          :key="sec.name"
          style="margin-top:10px; border:1px solid var(--border); border-radius:9px; overflow:hidden"
        >
          <button
            type="button"
            style="width:100%; display:flex; align-items:center; justify-content:space-between; padding:9px 12px; border:none; background:var(--surface-alt); cursor:pointer; font-family:inherit; font-size:13px; font-weight:600; color:var(--text)"
            @click="toggleSection(sec.name)"
          >
            <span>{{ sec.name }}（组合表单 · {{ sec.cols.length }} 项）</span>
            <component :is="openSections[sec.name] ? ChevronDown : ChevronRight" :size="16" class="muted" />
          </button>
          <div v-if="openSections[sec.name]" class="form-grid" style="padding:12px">
            <div v-for="col in sec.cols" :key="col.key" class="form-field" :class="{ full: col.type === 'textarea' || col.type === 'url' }">
              <label>
                {{ col.label }}{{ col.unit ? `（${col.unit}）` : '' }}<span v-if="col.required && col.type !== 'formula'" style="color:var(--danger)"> *</span>
                <span v-if="col.type === 'formula'" class="badge badge-blue" style="margin-left:4px; font-size:10px">公式自动算</span>
                <span v-else-if="col.type === 'url'" class="badge badge-slate" style="margin-left:4px; font-size:10px">链接</span>
              </label>
              <input
                v-if="col.type === 'formula'"
                :value="formatExtraValue(col, null, form, extraValues)"
                readonly
                style="background:#f1f5f9; color:var(--primary); font-weight:600; cursor:default"
                :title="col.formula || ''"
              />
              <textarea v-else-if="col.type === 'textarea'" v-model="extraValues[col.key]" rows="2" />
              <select v-else-if="col.type === 'select'" v-model="extraValues[col.key]">
                <option value="">请选择</option>
                <option v-for="opt in (col.options || [])" :key="opt" :value="opt">{{ opt }}</option>
              </select>
              <input v-else-if="col.type === 'date'" v-model="extraValues[col.key]" type="date" />
              <input v-else-if="col.type === 'url'" v-model="extraValues[col.key]" type="url" placeholder="https://..." />
              <input v-else-if="col.type === 'number' || col.type === 'money'" v-model="extraValues[col.key]" type="number" step="0.01" :placeholder="col.type === 'money' ? '元' : (col.unit || '')" />
              <input v-else v-model="extraValues[col.key]" type="text" :placeholder="col.unit || ''" />
            </div>
          </div>
        </div>

        <!-- 可折叠区 1：型号、渠道与备注 -->
        <div v-if="tplConfig.showMoreInfo" style="margin-top:14px; border:1px solid var(--border); border-radius:9px; overflow:hidden">
          <button
            type="button"
            style="width:100%; display:flex; align-items:center; justify-content:space-between; padding:9px 12px; border:none; background:var(--surface-alt); cursor:pointer; font-family:inherit; font-size:13px; font-weight:600; color:var(--text)"
            @click="showMoreInfo = !showMoreInfo"
          >
            <span>型号、渠道与备注（选填）</span>
            <component :is="showMoreInfo ? ChevronDown : ChevronRight" :size="16" class="muted" />
          </button>
          <div v-if="showMoreInfo" class="form-grid" style="padding:12px">
            <div class="form-field"><label>型号／规格</label><input v-model="form.model" placeholder="如 4分角阀 / 03-B-V18" /></div>
            <div class="form-field"><label>商家／渠道说明</label><input v-model="form.vendorNote" placeholder="淘宝 / 京东 / 线下门店" /></div>
            <div class="form-field full"><label>商品／官方链接</label><input v-model="form.sourceUrl" placeholder="https://..." /></div>
            <div class="form-field full"><label>备注</label><textarea v-model="form.remark" rows="2" placeholder="安装细节、注意事项等" /></div>
          </div>
        </div>

        <!-- 可折叠区 2：尺寸与水电安装参数 -->
        <div v-if="tplConfig.showSpecs" style="margin-top:10px; border:1px solid var(--border); border-radius:9px; overflow:hidden">
          <button
            type="button"
            style="width:100%; display:flex; align-items:center; justify-content:space-between; padding:9px 12px; border:none; background:var(--surface-alt); cursor:pointer; font-family:inherit; font-size:13px; font-weight:600; color:var(--text)"
            @click="showSpecs = !showSpecs"
          >
            <span>尺寸与水电安装参数（家电／定制选填）</span>
            <component :is="showSpecs ? ChevronDown : ChevronRight" :size="16" class="muted" />
          </button>
          <div v-if="showSpecs" class="form-grid" style="padding:12px">
            <div class="form-field"><label>机身尺寸（mm）</label><input v-model="form.bodySize" placeholder="宽 × 高 × 深" /></div>
            <div class="form-field"><label>开孔／预留净尺寸（mm）</label><input v-model="form.cutoutSize" placeholder="净宽 × 高 × 深" /></div>
            <div class="form-field"><label>供电／水压／气源</label><input v-model="form.powerWaterGas" placeholder="1850W 10A 三孔接地" /></div>
            <div class="form-field"><label>给排水与接口位置</label><input v-model="form.plumbingPos" placeholder="相邻柜角阀/三通" /></div>
          </div>
        </div>

        <!-- 可折叠区 3：附件（图片 / 电子合同 PDF / 报价 Excel / Word / CAD） -->
        <div v-if="tplConfig.showAttachments" style="margin-top:10px; border:1px solid var(--border); border-radius:9px; overflow:hidden">
          <button
            type="button"
            style="width:100%; display:flex; align-items:center; justify-content:space-between; padding:9px 12px; border:none; background:var(--surface-alt); cursor:pointer; font-family:inherit; font-size:13px; font-weight:600; color:var(--text)"
            @click="showAttach = !showAttach"
          >
            <span>附件：图片 / 电子合同 PDF / 报价 Excel 等（已传 {{ attachments.length }} 个）</span>
            <component :is="showAttach ? ChevronDown : ChevronRight" :size="16" class="muted" />
          </button>
          <div v-if="showAttach" style="padding:12px">
            <div
              class="upload-zone"
              :class="{ 'drag-over': isDragging }"
              @click="fileInput?.click()"
              @dragover.prevent="isDragging = true"
              @dragleave="isDragging = false"
              @drop.prevent="onDropFiles"
            >
              <Upload :size="16" style="vertical-align: middle; margin-right: 5px" />
              {{ uploading ? (uploadTip || '正在上传到 MinIO...') : (isDragging ? '松开鼠标即可上传附件' : '点击或拖入图片、PDF 合同、Excel 报价单、Word、CAD（>5MB 自动分片上传）') }}
              <input ref="fileInput" type="file" multiple style="display:none" @change="onFileChange" />
            </div>
            <div v-if="uploading" style="margin-top:8px">
              <div style="height:6px; border-radius:999px; background:#e2e8f0; overflow:hidden">
                <div :style="{ width: uploadPct + '%', height: '100%', background: 'linear-gradient(90deg, #2563eb, #0ea5e9)', transition: 'width 0.2s' }"></div>
              </div>
            </div>
            <div v-if="attachments.length" class="attach-list" style="margin-top:10px">
              <template v-for="att in attachments" :key="att.id">
                <div v-if="isImageAtt(att)" class="attach-card">
                  <img :src="fileUrl(att.url)" :alt="att.fileName" @click="$emit('preview', att)" />
                  <button class="attach-del" title="删除" @click.stop="removeAttachment(att)">×</button>
                  <div class="attach-cap">{{ att.caption || att.fileName }}</div>
                </div>
                <div v-else class="attach-card" style="display:flex; flex-direction:column; justify-content:space-between; padding:8px; background:#f8fafc; min-height:92px; cursor:pointer" @click="$emit('preview', att)">
                  <button class="attach-del" title="删除" @click.stop="removeAttachment(att)">×</button>
                  <div style="color:var(--text); display:flex; flex-direction:column; align-items:center; gap:4px; margin-top:4px">
                    <FileSpreadsheet v-if="isExcelAtt(att)" :size="26" style="color:#16a34a" />
                    <FileText v-else-if="/\.pdf$/i.test(att.fileName || '')" :size="26" style="color:#dc2626" />
                    <Paperclip v-else :size="24" style="color:#2563eb" />
                    <span class="small" style="word-break:break-all; text-align:center; line-height:1.25">{{ att.fileName }}</span>
                  </div>
                  <div style="display:flex; justify-content:space-between; align-items:center; font-size:10px; color:var(--text-muted); margin-top:4px">
                    <span>{{ fmtSize(att.fileSize) }}</span>
                    <a :href="fileUrl(att.url)" target="_blank" style="color:var(--primary); display:inline-flex; align-items:center; gap:2px; text-decoration:none" @click.stop>
                      打开 <ExternalLink :size="10" />
                    </a>
                  </div>
                </div>
              </template>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-foot">
        <button class="btn" @click="$emit('close')">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="save">
          {{ saving ? '保存中...' : '保存' }}
        </button>
      </div>
    </div>
  </div>
</template>
