<script setup>
import { ref, computed, watch } from 'vue'
import { X, Upload, FileSpreadsheet, FileText, Image as ImageIcon, Paperclip, Trash2, Pencil, Check, Send, Download, Calendar } from 'lucide-vue-next'
import { api, fileUrl, downloadUrl } from '../api.js'
import { formatCnDate, todayLocalDateStr } from '../templateUtils.js'

const ALLOWED_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt']
const ACCEPT_ATTR = ALLOWED_EXTS.map(e => '.' + e).join(',')

const props = defineProps({
  visible: Boolean,
  item: { type: Object, default: null },
  token: { type: String, required: true },
  authToken: { type: String, default: '' },
  visitorName: { type: String, default: '' }
})

const emit = defineEmits(['close', 'submitted', 'files-changed', 'preview', 'toast'])

const form = ref({
  workDate: '',
  contractor: '',
  phone: '',
  quantityNote: '',
  warranty: '',
  note: ''
})
const files = ref([])
const uploading = ref(false)
const submitting = ref(false)
const uploadError = ref('')
const editingFileId = ref(null)
const editName = ref('')
const editCaption = ref('')
const dateInputRef = ref(null)

function openDatePicker() {
  if (isLocked.value) return
  const el = dateInputRef.value
  if (!el) return
  if (typeof el.showPicker === 'function') {
    try { el.showPicker(); return } catch {}
  }
  el.click()
}

function setToday() {
  if (isLocked.value) return
  form.value.workDate = todayLocalDateStr()
}

const isLocked = computed(() => String(props.item?.acceptState || '').toUpperCase() === 'APPROVED')

watch(() => [props.visible, props.item?.id], () => {
  if (!props.visible || !props.item) return
  const src = props.item.acceptForm || {}
  form.value = {
    workDate: src.workDate || todayLocalDateStr(),
    contractor: src.contractor || props.visitorName || '',
    phone: src.phone || '',
    quantityNote: src.quantityNote || '',
    warranty: src.warranty || '',
    note: src.note || props.item.acceptNote || ''
  }
  files.value = Array.isArray(props.item.acceptFiles) ? [...props.item.acceptFiles] : []
  uploadError.value = ''
  editingFileId.value = null
})

function isImage(f) {
  const ct = (f.contentType || '').toLowerCase()
  const name = (f.fileName || '').toLowerCase()
  return ct.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp)$/.test(name)
}
function fmtSize(bytes) {
  const n = Number(bytes || 0)
  if (!n) return '—'
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / (1024 * 1024)).toFixed(2) + ' MB'
}
function fileExt(name) {
  const i = String(name || '').lastIndexOf('.')
  return i >= 0 ? name.slice(i + 1).toLowerCase() : ''
}

async function onPickFiles(e) {
  const picked = Array.from(e.target.files || [])
  e.target.value = ''
  if (!picked.length || !props.item?.id) return
  uploadError.value = ''
  if (picked.length > 12) {
    uploadError.value = '单次最多批量上传 12 个文件'
    return
  }
  for (const f of picked) {
    const ext = fileExt(f.name)
    if (!ALLOWED_EXTS.includes(ext)) {
      uploadError.value = `不支持的文件类型「.${ext || '无后缀'}」，仅允许常见图片（jpg/png/webp/gif/bmp）与文档（pdf/doc/docx/xls/xlsx/csv/txt）`
      return
    }
    if (f.size > 20 * 1024 * 1024) {
      uploadError.value = `文件「${f.name}」超过 20MB 限制`
      return
    }
  }
  uploading.value = true
  try {
    const saved = await api.uploadPublicAcceptFiles(props.token, props.item.id, picked, '', props.visitorName, props.authToken)
    files.value = [...files.value, ...(saved || [])]
    emit('files-changed', props.item.id, files.value)
    emit('toast', `已上传 ${saved.length} 份验收文件`)
  } catch (err) {
    uploadError.value = err.message || '上传失败'
  } finally {
    uploading.value = false
  }
}

function startEdit(f) {
  editingFileId.value = f.id
  editName.value = f.fileName || ''
  editCaption.value = f.caption || ''
}

async function saveEdit(f) {
  if (!editName.value.trim()) return
  try {
    const updated = await api.updatePublicAcceptFile(props.token, f.id, {
      fileName: editName.value.trim(),
      caption: editCaption.value.trim(),
      visitorName: props.visitorName
    }, props.authToken)
    files.value = files.value.map(x => (x.id === f.id ? updated : x))
    editingFileId.value = null
    emit('files-changed', props.item.id, files.value)
    emit('toast', '已更新文件信息')
  } catch (err) {
    uploadError.value = err.message || '修改失败'
  }
}

async function removeFile(f) {
  if (!window.confirm(`确定删除验收文件「${f.fileName}」吗？`)) return
  try {
    await api.deletePublicAcceptFile(props.token, f.id, props.visitorName, props.authToken)
    files.value = files.value.filter(x => x.id !== f.id)
    emit('files-changed', props.item.id, files.value)
    emit('toast', '已删除验收文件')
  } catch (err) {
    uploadError.value = err.message || '删除失败'
  }
}

async function submitRequest() {
  if (!props.item?.id || isLocked.value) return
  submitting.value = true
  uploadError.value = ''
  try {
    const res = await api.ackPublicShareItem(props.token, {
      itemId: props.item.id,
      action: 'REQUEST_ACCEPT',
      status: 'ACCEPTED',
      checked: true,
      note: (form.value.note || '').trim(),
      acceptForm: { ...form.value },
      visitorName: props.visitorName
    }, props.authToken)
    emit('submitted', props.item.id, res, { ...form.value }, files.value)
    emit('toast', `已提交「${props.item.name}」验收申请，等待甲方审核`)
    emit('close')
  } catch (err) {
    uploadError.value = err.message || '提交验收申请失败'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="visible && item" class="modal-mask" style="z-index: 1050" @click.self="$emit('close')">
      <div class="modal-box" style="max-width:680px; width:94%">
        <div class="modal-head">
          <div style="min-width:0; flex:1">
            <h3 style="margin:0; font-size:16px">提交验收申请 · 固定单据与照片</h3>
            <div class="small muted" style="margin-top:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap">{{ item.name }}</div>
          </div>
          <button type="button" class="btn btn-sm btn-icon" @click="$emit('close')"><X :size="16" /></button>
        </div>

        <div class="modal-body" style="display:flex; flex-direction:column; gap:14px; max-height:70vh; overflow-y:auto">
          <!-- 固定单据表格 -->
          <div class="detail-section">
            <div class="detail-section-title">验收交底单据（固定表格）</div>
            <div class="form-grid" style="grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px">
              <div class="form-field">
                <label>完工日期</label>
                <div style="display:flex; gap:6px; align-items:center; position:relative">
                  <button
                    type="button"
                    class="cn-date-trigger"
                    :disabled="isLocked"
                    @click="openDatePicker"
                  >
                    <Calendar :size="14" style="color:var(--primary); flex-shrink:0" />
                    <span class="num">{{ form.workDate ? formatCnDate(form.workDate) : '请选择日期' }}</span>
                  </button>
                  <button
                    v-if="!isLocked"
                    type="button"
                    class="btn btn-sm"
                    style="flex-shrink:0; padding:6px 9px"
                    @click="setToday"
                  >今天</button>
                  <input
                    ref="dateInputRef"
                    v-model="form.workDate"
                    type="date"
                    lang="zh-CN"
                    tabindex="-1"
                    style="position:absolute; opacity:0; pointer-events:none; width:1px; height:1px; left:0; bottom:0"
                  />
                </div>
              </div>
              <div class="form-field">
                <label>施工负责人 / 班组</label>
                <input v-model="form.contractor" placeholder="如：张工 / 泥瓦班组" :disabled="isLocked" />
              </div>
              <div class="form-field">
                <label>联系电话</label>
                <input v-model="form.phone" placeholder="选填，方便甲方复核联系" :disabled="isLocked" />
              </div>
              <div class="form-field">
                <label>实际工程量 / 数量</label>
                <input v-model="form.quantityNote" placeholder="如：实测 42.5 ㎡ / 共 1 套" :disabled="isLocked" />
              </div>
              <div class="form-field full">
                <label>质保承诺</label>
                <input v-model="form.warranty" placeholder="如：防水质保 5 年 / 整机质保 3 年" :disabled="isLocked" />
              </div>
              <div class="form-field full">
                <label>验收说明 / 自检备注</label>
                <textarea v-model="form.note" rows="2" placeholder="填写闭水测试、通电试机、尺寸复核等自检结果" :disabled="isLocked" />
              </div>
            </div>
          </div>

          <!-- 批量上传验收照片 / 常见单据 -->
          <div class="detail-section">
            <div class="detail-section-title" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px">
              <span>验收照片与单据文件（{{ files.length }}）</span>
              <span class="small muted" style="font-weight:400">仅支持常见图片 / PDF / Word / Excel / CSV / TXT，单文件 ≤ 20MB</span>
            </div>

            <label v-if="!isLocked" class="accept-drop-btn" :class="{ 'is-busy': uploading }">
              <Upload :size="16" />
              <span>{{ uploading ? '正在批量上传...' : '点击批量选择验收照片或单据（可一次多选，最多 12 份）' }}</span>
              <input type="file" multiple :accept="ACCEPT_ATTR" style="display:none" :disabled="uploading" @change="onPickFiles" />
            </label>

            <div v-if="uploadError" class="small" style="color:#dc2626; font-weight:600; margin-top:6px">{{ uploadError }}</div>

            <div v-if="files.length" style="display:flex; flex-direction:column; gap:8px; margin-top:10px">
              <div v-for="f in files" :key="f.id" class="accept-file-row">
                <div
                  v-if="isImage(f)"
                  style="width:48px; height:48px; border-radius:7px; overflow:hidden; border:1px solid var(--border); flex-shrink:0; cursor:pointer"
                  @click="$emit('preview', f)"
                >
                  <img :src="fileUrl(f.url)" :alt="f.fileName" loading="lazy" decoding="async" style="width:100%; height:100%; object-fit:cover; display:block" />
                </div>
                <div
                  v-else
                  style="width:42px; height:42px; border-radius:8px; background:var(--primary-soft); display:flex; align-items:center; justify-content:center; flex-shrink:0; cursor:pointer"
                  @click="$emit('preview', f)"
                >
                  <FileSpreadsheet v-if="/\.(xlsx?|csv)$/i.test(f.fileName)" :size="18" style="color:#16a34a" />
                  <FileText v-else-if="/\.pdf$/i.test(f.fileName)" :size="18" style="color:#dc2626" />
                  <ImageIcon v-else-if="isImage(f)" :size="18" style="color:#0284c7" />
                  <Paperclip v-else :size="18" style="color:#64748b" />
                </div>

                <div v-if="editingFileId === f.id" style="flex:1; min-width:0; display:flex; flex-direction:column; gap:5px">
                  <input v-model="editName" placeholder="显示文件名" style="padding:4px 8px; font-size:12px" />
                  <input v-model="editCaption" placeholder="备注/说明（选填）" style="padding:4px 8px; font-size:12px" />
                </div>
                <div v-else style="flex:1; min-width:0">
                  <div class="bold small" style="word-break:break-all; cursor:pointer" @click="$emit('preview', f)">{{ f.fileName }}</div>
                  <div class="small muted" style="font-size:11px">
                    {{ fmtSize(f.fileSize) }}
                    <template v-if="f.uploadedBy"> · {{ f.uploadedBy }}</template>
                    <template v-if="f.caption"> · {{ f.caption }}</template>
                  </div>
                </div>

                <div style="display:flex; gap:4px; align-items:center; flex-shrink:0">
                  <template v-if="editingFileId === f.id">
                    <button type="button" class="btn btn-sm btn-primary" style="padding:3px 8px" @click="saveEdit(f)"><Check :size="12" /> 保存</button>
                    <button type="button" class="btn btn-sm" style="padding:3px 7px" @click="editingFileId = null">取消</button>
                  </template>
                  <template v-else>
                    <a :href="downloadUrl(f.url)" :download="f.fileName" class="btn btn-sm btn-icon" title="下载"><Download :size="13" /></a>
                    <button v-if="!isLocked" type="button" class="btn btn-sm btn-icon" title="重命名/改备注" @click="startEdit(f)"><Pencil :size="13" /></button>
                    <button v-if="!isLocked" type="button" class="btn btn-sm btn-icon btn-danger" title="删除" @click="removeFile(f)"><Trash2 :size="13" /></button>
                  </template>
                </div>
              </div>
            </div>
            <div v-else class="small muted" style="padding:10px 0 2px; text-align:center">暂未上传验收照片或单据（可选填）</div>
          </div>
        </div>

        <div class="modal-foot">
          <button type="button" class="btn" @click="$emit('close')">取消</button>
          <button type="button" class="btn btn-primary" :disabled="submitting || uploading || isLocked" @click="submitRequest">
            <Send :size="14" /> {{ submitting ? '提交中...' : (item.acceptState === 'PENDING' ? '更新并重新提交申请' : '提交验收申请') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
