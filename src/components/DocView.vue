<script setup>
import { ref, computed, watch } from 'vue'
import { Upload, Trash2, Sparkles, Download, Eye, FileText, FileSpreadsheet, FileCode, Navigation, Search, Tag, Check, X, Link2, ExternalLink, LayoutGrid, List, Plus } from 'lucide-vue-next'
import { api, fileUrl } from '../api.js'
import { askConfirm } from '../confirm.js'

const props = defineProps({
  houseId: Number,
  houseName: { type: String, default: '' }
})
const emit = defineEmits(['notify', 'preview', 'ai-analyzed', 'locate-item', 'items-changed'])

const PRESET_TAGS = ['效果图', '户型图', '结构文件', '合同资料', '报价单', '水电图纸', '质保资料', '其他']
const activeFilter = ref('全部')
const keyword = ref('')
const viewMode = ref(localStorage.getItem('reno_doc_view_mode') === 'table' ? 'table' : 'card')
function setViewMode(mode) {
  viewMode.value = mode
  try { localStorage.setItem('reno_doc_view_mode', mode) } catch {}
}

const uploadType = ref('')
const uploadNote = ref('')
const docs = ref([])
const uploading = ref(false)
const isDragging = ref(false)
const analyzingId = ref(null)
const fileInput = ref(null)

// 添加外部链接（如效果图全景链接）
const showLinkForm = ref(false)
const linkForm = ref({ title: '', url: '', docType: '', note: '' })
const savingLink = ref(false)

// 独立文档/链接行内改标签
const editingDocId = ref(null)
const editingTag = ref('')

const dynamicTags = computed(() => {
  const set = new Set()
  for (const d of docs.value) {
    if (d.docType && String(d.docType).trim()) set.add(String(d.docType).trim())
  }
  return Array.from(set)
})

const filterOptions = computed(() => [
  '全部',
  '独立文档',
  '外部链接',
  '项目附件',
  ...dynamicTags.value
])

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return docs.value.filter(d => {
    if (activeFilter.value === '独立文档' && d.source !== 'DOC') return false
    if (activeFilter.value === '外部链接' && d.source !== 'LINK') return false
    if (activeFilter.value === '项目附件' && d.source !== 'ITEM_ATTACHMENT') return false
    if (!['全部', '独立文档', '外部链接', '项目附件'].includes(activeFilter.value) && d.docType !== activeFilter.value) return false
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

async function load() {
  if (!props.houseId) return
  try {
    docs.value = await api.listDocs(props.houseId)
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

watch(() => props.houseId, load, { immediate: true })

function isImage(doc) {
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

function openPreview(doc) {
  if (doc.source === 'LINK') {
    window.open(doc.url, '_blank', 'noopener')
    return
  }
  emit('preview', {
    url: doc.url,
    fileName: doc.fileName,
    contentType: doc.contentType,
    fileSize: doc.fileSize,
    caption: doc.note || doc.fileName
  })
}

function fmtSize(bytes) {
  const n = Number(bytes || 0)
  if (!n) return '—'
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / (1024 * 1024)).toFixed(2) + ' MB'
}

async function handleFiles(files) {
  if (!files.length) return
  const tag = uploadType.value.trim() || '其他'
  uploading.value = true
  try {
    for (const f of files) {
      await api.uploadDoc(props.houseId, tag, f, uploadNote.value.trim())
    }
    uploadNote.value = ''
    emit('notify', `已上传 ${files.length} 个文件到「${tag}」`, 'success')
    await load()
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    uploading.value = false
  }
}

async function saveLink() {
  if (!linkForm.value.url.trim()) {
    emit('notify', '请填写链接地址', 'error')
    return
  }
  savingLink.value = true
  try {
    await api.createDocLink({
      houseId: props.houseId,
      title: linkForm.value.title.trim(),
      url: linkForm.value.url.trim(),
      docType: linkForm.value.docType.trim() || '效果图',
      note: linkForm.value.note.trim()
    })
    linkForm.value = { title: '', url: '', docType: '', note: '' }
    showLinkForm.value = false
    emit('notify', '已添加外部链接', 'success')
    await load()
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    savingLink.value = false
  }
}

async function onPick(e) {
  const files = Array.from(e.target.files || [])
  e.target.value = ''
  await handleFiles(files)
}

async function onDrop(e) {
  isDragging.value = false
  await handleFiles(Array.from(e.dataTransfer?.files || []))
}

function startEditTag(doc) {
  editingDocId.value = doc.id
  editingTag.value = doc.docType || ''
}

async function saveTag(doc) {
  const next = editingTag.value.trim()
  if (!next) return
  try {
    await api.updateDoc(doc.id, { docType: next })
    editingDocId.value = null
    emit('notify', '标签已更新', 'success')
    await load()
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function removeDoc(doc) {
  const isItemAtt = doc.source === 'ITEM_ATTACHMENT'
  const msg = isItemAtt
    ? `确定删除附件「${doc.fileName}」吗？将同时从项目「${doc.itemName}」中移除。`
    : `确定删除「${doc.fileName}」吗？`
  if (!(await askConfirm(msg, { title: '删除确认', danger: true, confirmText: '删除' }))) return
  try {
    if (isItemAtt) {
      await api.deleteAttachment(doc.attachmentId || doc.id)
      emit('items-changed')
    } else {
      await api.deleteDoc(doc.id)
    }
    emit('notify', '已删除', 'success')
    await load()
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function askAiAnalyze(doc) {
  analyzingId.value = doc.id
  try {
    await api.analyzeDoc(doc.id)
    emit('notify', 'AI 已分析完成，正在打开会话查看结果', 'success')
    emit('ai-analyzed')
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    analyzingId.value = null
  }
}
</script>

<template>
  <div class="page-fill">
    <div class="page-head">
      <div>
        <h1 class="page-title">文档与图纸管理</h1>
        <p class="page-desc">{{ houseName }} · {{ countDoc }} 份文档 · {{ countLink }} 个链接 · {{ countAtt }} 份项目附件</p>
      </div>
      <div class="head-actions">
        <div class="search-box" style="min-width:200px; max-width:250px">
          <Search :size="15" class="search-icon" />
          <input v-model="keyword" placeholder="搜索文件名 / 标签 / 项目..." />
        </div>
        <button class="btn" :class="{ 'btn-primary': showLinkForm }" @click="showLinkForm = !showLinkForm">
          <Link2 :size="15" /> 添加链接
        </button>
        <button class="btn" :class="{ 'btn-primary': viewMode === 'card' }" @click="setViewMode('card')">
          <LayoutGrid :size="15" /> 卡片
        </button>
        <button class="btn" :class="{ 'btn-primary': viewMode === 'table' }" @click="setViewMode('table')">
          <List :size="15" /> 表格
        </button>
      </div>
    </div>

    <!-- 添加外部链接面板（如装修效果图全景链接） -->
    <div v-if="showLinkForm" class="card card-pad" style="margin-bottom:12px; flex-shrink:0; background:#faf9ff; border-color:#ddd6fe">
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center">
        <input v-model="linkForm.docType" list="doc-tag-presets" placeholder="标签" style="width:120px; padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-size:13px" />
        <input v-model="linkForm.title" placeholder="标题，如：客厅 720° 效果图" style="width:210px; padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-size:13px" />
        <input v-model="linkForm.url" placeholder="链接地址，如：https://..." style="flex:1; min-width:220px; padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-size:13px" @keyup.enter="saveLink" />
        <input v-model="linkForm.note" placeholder="备注（选填）" style="width:180px; padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-size:13px" @keyup.enter="saveLink" />
        <button class="btn btn-primary btn-sm" :disabled="savingLink" @click="saveLink">
          <Plus :size="14" /> {{ savingLink ? '保存中...' : '保存链接' }}
        </button>
      </div>
    </div>

    <!-- 上传区（支持自定义标签 + 拖拽） -->
    <div class="card card-pad" style="margin-bottom:12px; flex-shrink:0; padding:12px 16px">
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center">
        <input
          v-model="uploadType"
          list="doc-tag-presets"
          placeholder="选择或输入自定义标签"
          style="width:150px; padding:6px 10px; border:1px solid var(--border-strong); border-radius:7px; font-size:13px"
        />
        <datalist id="doc-tag-presets">
          <option v-for="t in PRESET_TAGS" :key="t" :value="t" />
          <option v-for="t in dynamicTags" :key="'d-' + t" :value="t" />
        </datalist>
        <input
          v-model="uploadNote"
          placeholder="备注（选填）"
          style="width:200px; padding:6px 10px; border:1px solid var(--border-strong); border-radius:7px; font-size:13px"
        />
        <div
          class="upload-zone"
          :class="{ 'drag-over': isDragging }"
          style="flex:1; min-width:260px; padding:7px 12px"
          @click="fileInput?.click()"
          @dragover.prevent="isDragging = true"
          @dragleave="isDragging = false"
          @drop.prevent="onDrop"
        >
          <Upload :size="15" style="vertical-align:middle; margin-right:5px" />
          {{ uploading ? '正在上传...' : (isDragging ? '松开立即上传' : '点击或拖入户型图 / PDF / CAD / Excel / Word') }}
          <input ref="fileInput" type="file" multiple style="display:none" @change="onPick" />
        </div>
      </div>
    </div>

    <!-- 标签分组筛选 -->
    <div class="chips" style="margin-bottom:4px; flex-shrink:0">
      <button
        v-for="t in filterOptions"
        :key="t"
        class="chip"
        :class="{ active: activeFilter === t }"
        @click="activeFilter = t"
      >{{ t }}</button>
    </div>

    <!-- 卡片视图 -->
    <div v-if="viewMode === 'card'" class="scroll-region">
      <Transition name="chip-swap" mode="out-in">
      <div :key="activeFilter">
      <div v-if="!filtered.length" class="card card-pad td-center muted" style="padding:40px">
        当前分类暂无文件或链接
      </div>
      <div v-else class="device-grid">
        <div v-for="doc in filtered" :key="doc.key || (doc.source + '-' + doc.id)" class="device-card">
          <div style="display:flex; gap:10px; align-items:flex-start">
            <div
              v-if="isImage(doc)"
              style="width:72px; height:72px; border-radius:8px; overflow:hidden; border:1px solid var(--border); flex-shrink:0; cursor:pointer"
              @click="openPreview(doc)"
            >
              <img :src="fileUrl(doc.url)" loading="lazy" decoding="async" style="width:100%; height:100%; object-fit:cover; display:block" />
            </div>
            <div
              v-else
              style="width:50px; height:50px; border-radius:10px; background:var(--primary-soft); color:var(--primary); display:flex; align-items:center; justify-content:center; flex-shrink:0; cursor:pointer"
              @click="openPreview(doc)"
            >
              <Link2 v-if="doc.source === 'LINK'" :size="22" style="color:#7c3aed" />
              <FileSpreadsheet v-else-if="docKind(doc) === 'excel'" :size="24" style="color:#16a34a" />
              <FileCode v-else-if="docKind(doc) === 'cad'" :size="24" style="color:#7c3aed" />
              <FileText v-else-if="docKind(doc) === 'pdf'" :size="24" style="color:#dc2626" />
              <FileText v-else :size="24" />
            </div>

            <div style="flex:1; min-width:0">
              <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap">
                <template v-if="doc.source !== 'ITEM_ATTACHMENT' && editingDocId === doc.id">
                  <input
                    v-model="editingTag"
                    list="doc-tag-presets"
                    style="width:110px; padding:2px 6px; border:1px solid var(--primary); border-radius:5px; font-size:12px"
                    @keyup.enter="saveTag(doc)"
                  />
                  <button class="btn btn-sm btn-primary btn-icon" style="padding:2px" @click="saveTag(doc)"><Check :size="12" /></button>
                  <button class="btn btn-sm btn-icon" style="padding:2px" @click="editingDocId = null"><X :size="12" /></button>
                </template>
                <template v-else>
                  <span class="badge badge-blue">{{ doc.docType }}</span>
                  <button
                    v-if="doc.source !== 'ITEM_ATTACHMENT'"
                    type="button"
                    title="修改标签"
                    style="border:none; background:none; color:var(--text-muted); cursor:pointer; padding:1px; display:inline-flex"
                    @click="startEditTag(doc)"
                  ><Tag :size="12" /></button>
                </template>
                <span v-if="doc.source === 'LINK'" class="badge" style="background:#f3e8ff; color:#7c3aed">外链</span>
                <span v-else-if="doc.source === 'ITEM_ATTACHMENT'" class="badge badge-teal">项目附件</span>
                <span v-if="doc.source !== 'LINK'" class="small muted">{{ fmtSize(doc.fileSize) }}</span>
              </div>

              <div class="bold" style="word-break:break-all; margin-top:4px; line-height:1.35">{{ doc.fileName }}</div>
              <div v-if="doc.source === 'LINK'" class="small muted" style="word-break:break-all; margin-top:2px">{{ doc.url }}</div>
              <div v-else-if="doc.source === 'ITEM_ATTACHMENT'" class="small" style="margin-top:3px; color:var(--primary)">
                关联：{{ doc.itemGroupName }} · {{ doc.itemName }}
              </div>
              <div v-if="doc.note && doc.note !== doc.fileName" class="small muted" style="margin-top:2px">{{ doc.note }}</div>
            </div>
          </div>

          <div class="device-card-foot">
            <div style="display:flex; gap:6px; flex-wrap:wrap">
              <a v-if="doc.source === 'LINK'" :href="doc.url" target="_blank" rel="noopener" class="btn btn-sm btn-primary" style="text-decoration:none">
                <ExternalLink :size="13" /> 打开链接
              </a>
              <template v-else>
                <button class="btn btn-sm" @click="openPreview(doc)">
                  <Eye :size="13" /> 预览
                </button>
                <a :href="fileUrl(doc.url)" :download="doc.fileName" class="btn btn-sm" style="text-decoration:none">
                  <Download :size="13" /> 下载
                </a>
                <button
                  v-if="doc.source === 'ITEM_ATTACHMENT'"
                  class="btn btn-sm btn-primary"
                  @click="$emit('locate-item', { itemGroup: doc.itemGroup, itemId: doc.itemId, itemName: doc.itemName })"
                >
                  <Navigation :size="12" /> 定位数据
                </button>
                <button
                  v-else
                  class="btn btn-sm btn-primary"
                  :disabled="analyzingId === doc.id"
                  @click="askAiAnalyze(doc)"
                >
                  <Sparkles :size="13" /> {{ analyzingId === doc.id ? '分析中...' : 'AI 分析' }}
                </button>
              </template>
            </div>
            <button class="btn btn-sm btn-icon btn-danger" title="删除" @click="removeDoc(doc)"><Trash2 :size="13" /></button>
          </div>
        </div>
      </div>
      </div>
      </Transition>
    </div>

    <!-- 表格视图 -->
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
              <th class="td-right" style="width:230px">操作</th>
            </tr>
          </thead>
          <Transition name="chip-swap" mode="out-in">
          <tbody :key="activeFilter">
            <tr v-for="doc in filtered" :key="doc.key || (doc.source + '-' + doc.id)">
              <td style="white-space:nowrap">
                <template v-if="doc.source !== 'ITEM_ATTACHMENT' && editingDocId === doc.id">
                  <div style="display:flex; gap:4px; align-items:center">
                    <input v-model="editingTag" list="doc-tag-presets" style="width:90px; padding:2px 5px; border:1px solid var(--primary); border-radius:4px; font-size:12px" @keyup.enter="saveTag(doc)" />
                    <button class="btn btn-sm btn-primary btn-icon" style="padding:2px" @click="saveTag(doc)"><Check :size="12" /></button>
                  </div>
                </template>
                <span v-else style="display:inline-flex; align-items:center; gap:4px">
                  <span class="badge badge-blue">{{ doc.docType }}</span>
                  <button v-if="doc.source !== 'ITEM_ATTACHMENT'" type="button" style="border:none; background:none; color:var(--text-muted); cursor:pointer; padding:1px" @click="startEditTag(doc)"><Tag :size="12" /></button>
                </span>
              </td>
              <td>
                <div style="display:flex; align-items:center; gap:7px">
                  <Link2 v-if="doc.source === 'LINK'" :size="15" style="color:#7c3aed; flex-shrink:0" />
                  <FileSpreadsheet v-else-if="docKind(doc) === 'excel'" :size="15" style="color:#16a34a; flex-shrink:0" />
                  <FileCode v-else-if="docKind(doc) === 'cad'" :size="15" style="color:#7c3aed; flex-shrink:0" />
                  <FileText v-else-if="docKind(doc) === 'pdf'" :size="15" style="color:#dc2626; flex-shrink:0" />
                  <FileText v-else :size="15" style="color:#64748b; flex-shrink:0" />
                  <div style="min-width:0">
                    <a v-if="doc.source === 'LINK'" :href="doc.url" target="_blank" rel="noopener" class="bold" style="color:#6d28d9; text-decoration:none; word-break:break-all">{{ doc.fileName }}</a>
                    <span v-else class="bold" style="cursor:pointer; word-break:break-all" @click="openPreview(doc)">{{ doc.fileName }}</span>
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
                  <a v-if="doc.source === 'LINK'" :href="doc.url" target="_blank" rel="noopener" class="btn btn-sm btn-primary" style="text-decoration:none"><ExternalLink :size="12" /> 打开</a>
                  <template v-else>
                    <button class="btn btn-sm" @click="openPreview(doc)"><Eye :size="12" /> 预览</button>
                    <a :href="fileUrl(doc.url)" :download="doc.fileName" class="btn btn-sm btn-icon" title="下载" style="text-decoration:none"><Download :size="13" /></a>
                    <button v-if="doc.source === 'ITEM_ATTACHMENT'" class="btn btn-sm btn-primary" @click="$emit('locate-item', { itemGroup: doc.itemGroup, itemId: doc.itemId, itemName: doc.itemName })"><Navigation :size="12" /> 定位</button>
                    <button v-else class="btn btn-sm btn-primary" :disabled="analyzingId === doc.id" @click="askAiAnalyze(doc)"><Sparkles :size="12" /></button>
                  </template>
                  <button class="btn btn-sm btn-icon btn-danger" title="删除" @click="removeDoc(doc)"><Trash2 :size="13" /></button>
                </div>
              </td>
            </tr>
            <tr v-if="!filtered.length">
              <td colspan="6" class="td-center muted" style="padding:36px">当前分类暂无文件或链接</td>
            </tr>
          </tbody>
          </Transition>
        </table>
      </div>
    </div>
  </div>
</template>
