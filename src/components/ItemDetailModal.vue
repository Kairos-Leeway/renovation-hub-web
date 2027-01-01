<script setup>
import { computed } from 'vue'
import {
  X, Pencil, Trash2, ExternalLink, FileSpreadsheet, FileText, FileCode,
  Image as ImageIcon, Paperclip, Clock, Pin, Download
} from 'lucide-vue-next'
import ItemCollabBar from './ItemCollabBar.vue'
import { fmtMoney, fmtDiff, fileUrl, downloadUrl } from '../api.js'
import {
  getAllTemplateColumns,
  getColRawValue,
  isNativeFieldKey,
  resolveCellHref,
  formatLinkLabel,
  formatExtraValue,
  statusBadgeClass,
  isRecentlyUpdated,
  formatCnDate,
  formatDateTime,
  formatRelativeTime
} from '../templateUtils.js'

const props = defineProps({
  visible: Boolean,
  item: { type: Object, default: null },
  template: { type: Object, default: null },
  readonly: { type: Boolean, default: false },
  showRecent: { type: Boolean, default: false },
  recentDays: { type: Number, default: 7 },
  allowColumns: { type: Array, default: () => [] },
  allowAck: { type: Boolean, default: false },
  collabMode: { type: String, default: 'share' }, // 'owner' | 'share'
  ackStatuses: { type: Array, default: () => [] },
  ackInfo: { type: Object, default: null },
  pendingKey: { type: String, default: '' }
})

const emit = defineEmits(['close', 'edit', 'delete', 'preview', 'ack', 'unack', 'pin', 'request-accept', 'cancel-accept', 'approve-accept', 'reject-accept'])

const activeAckSet = computed(() => {
  const map = props.item?.collabStatuses || {}
  const set = new Set(Object.keys(map))
  if (props.item?.acceptState === 'APPROVED') set.add('ACCEPTED')
  return set
})
const isItemWithinRecent = computed(() => props.showRecent && isRecentlyUpdated(props.item, props.recentDays))
const isAckValid = computed(() => activeAckSet.value.size > 0)
const isPendingRecent = computed(() => isItemWithinRecent.value && !isAckValid.value)

const allowSet = computed(() => new Set(props.allowColumns || []))
const allAllowed = computed(() => !props.allowColumns?.length)
const canSee = (key) => allAllowed.value || allowSet.value.has(key)

const allCols = computed(() => getAllTemplateColumns(props.template))
const customColKeys = computed(() => new Set(allCols.value.map(c => c.key)))
const tplShowMoreInfo = computed(() => props.template?.config?.showMoreInfo === true)
const tplShowSpecs = computed(() => props.template?.config?.showSpecs === true)
const tplShowStatus = computed(() => props.template?.config?.showStatus !== false)
const tplShowAttach = computed(() => props.template?.config?.showAttachments !== false)
const showHeaderStatus = computed(() => canSee('status') && (tplShowStatus.value || customColKeys.value.has('status')))
const showAttachSection = computed(() => canSee('attachments') && tplShowAttach.value)

const visibleCustomCols = computed(() => {
  if (!props.item) return []
  return allCols.value.filter(col => {
    if (isNativeFieldKey(col.key) && !canSee(col.key)) return false
    if (col.type === 'formula') return Boolean(col.formula)
    const v = getColRawValue(col, props.item)
    return v !== undefined && v !== null && String(v).trim() !== ''
  })
})

const nativeSpecs = computed(() => {
  if (!props.item) return []
  const defs = []
  if (tplShowMoreInfo.value) {
    defs.push({ key: 'model', label: '型号／规格', type: 'text' })
  }
  if (tplShowSpecs.value) {
    defs.push(
      { key: 'bodySize', label: '机身尺寸', type: 'text' },
      { key: 'cutoutSize', label: '开孔／预留', type: 'text', bold: true },
      { key: 'powerWaterGas', label: '水电气源', type: 'text' },
      { key: 'plumbingPos', label: '给排水接口', type: 'text' }
    )
  }
  if (tplShowMoreInfo.value) {
    defs.push(
      { key: 'vendorNote', label: '渠道说明', type: 'text' },
      { key: 'sourceUrl', label: '商品链接', type: 'url' },
      { key: 'remark', label: '备注', type: 'textarea' }
    )
  }
  return defs.filter(d => {
    if (!canSee(d.key)) return false
    if (customColKeys.value.has(d.key)) return false
    const v = props.item[d.key]
    return v !== undefined && v !== null && String(v).trim() !== ''
  })
})

const imageAtts = computed(() =>
  (props.item?.attachments || []).filter(a => attType(a) === 'image')
)
const fileAtts = computed(() =>
  (props.item?.attachments || []).filter(a => attType(a) !== 'image')
)
const acceptFormRows = computed(() => {
  const f = props.item?.acceptForm || {}
  const defs = [
    ['workDate', '完工日期'],
    ['contractor', '施工负责人/班组'],
    ['phone', '联系电话'],
    ['quantityNote', '实际工程量'],
    ['warranty', '质保承诺'],
    ['note', '自检/验收说明']
  ]
  return defs.filter(([k]) => f[k] && String(f[k]).trim()).map(([k, label]) => ({
    key: k,
    label,
    val: k === 'workDate' ? formatCnDate(f[k]) : f[k]
  }))
})
const acceptImgFiles = computed(() => (props.item?.acceptFiles || []).filter(a => attType(a) === 'image'))
const acceptDocFiles = computed(() => (props.item?.acceptFiles || []).filter(a => attType(a) !== 'image'))
const hasAcceptSection = computed(() =>
  acceptFormRows.value.length > 0 || acceptImgFiles.value.length > 0 || acceptDocFiles.value.length > 0
)

const hasMoneyRow = computed(() =>
  props.item && (canSee('unitPrice') || canSee('paidAmount') || canSee('effectiveTotal') || canSee('diffAmount'))
)

const remainingVal = computed(() => {
  const it = props.item
  if (!it || it.budgetTotal == null) return 0
  return Math.max(Number(it.budgetTotal) - Number(it.paidAmount || 0), 0)
})

function attType(att) {
  const name = (att?.fileName || '').toLowerCase()
  const ct = (att?.contentType || '').toLowerCase()
  if (ct.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(name)) return 'image'
  if (name.endsWith('.pdf') || ct === 'application/pdf') return 'pdf'
  if (/\.(xlsx?|csv)$/.test(name)) return 'excel'
  if (/\.(dwg|dxf)$/.test(name)) return 'cad'
  return 'other'
}

function getHref(col, rawVal) {
  return resolveCellHref(col, rawVal)
}

function displayColValue(col) {
  return formatExtraValue(col, getColRawValue(col, props.item), props.item)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="visible && item" class="modal-mask" style="z-index: 900" @click.self="$emit('close')">
      <div class="modal-box detail-modal-box">
      <div class="modal-head" style="align-items:flex-start; gap:12px">
        <div style="min-width:0; flex:1">
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px; align-items:center">
            <span v-if="item.isPinned" class="pin-badge">
              <Pin :size="10" /> 已置顶<template v-if="item.pinnedBy"> · {{ item.pinnedBy }}</template>
            </span>
            <span v-if="isPendingRecent" class="recent-badge"><span class="recent-dot" /> 近{{ recentDays }}天更新 · {{ formatRelativeTime(item.updatedAt) }}</span>
            <span v-if="canSee('category') && item.category" class="badge badge-slate">{{ item.category }}</span>
            <span v-if="canSee('location') && item.location" class="badge badge-blue">{{ item.location }}</span>
            <span v-if="showHeaderStatus && item.status" :class="statusBadgeClass(item.status)">{{ item.status }}</span>
          </div>
          <h3 style="font-size:17px; line-height:1.35; color:#0f172a; word-break:break-word">{{ item.name }}</h3>
          <div v-if="item.updatedAt" class="meta-updated" :class="{ 'is-recent': showRecent && isRecentlyUpdated(item, recentDays) }">
            <Clock :size="11" />
            <span>最近修改：{{ formatDateTime(item.updatedAt) }}（{{ formatRelativeTime(item.updatedAt) }}）</span>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:6px; flex-shrink:0">
          <button
            type="button"
            class="pin-btn"
            :class="{ 'is-pinned': item.isPinned }"
            @click="$emit('pin', item, !item.isPinned)"
          >
            <Pin :size="12" /> {{ item.isPinned ? '取消置顶' : '置顶' }}
          </button>
          <button class="btn btn-sm btn-icon" aria-label="关闭" @click="$emit('close')"><X :size="16" /></button>
        </div>
      </div>

      <div class="modal-body" style="display:flex; flex-direction:column; gap:14px">
        <div v-if="isPendingRecent" class="detail-recent-banner">
          <div style="display:flex; align-items:center; justify-content:space-between; width:100%; flex-wrap:wrap; gap:6px">
            <span style="display:inline-flex; align-items:center; gap:6px">
              <span class="recent-dot" />
              {{ `此项在最近 ${recentDays} 天内有更新` }}
            </span>
            <span class="num small" style="color:#334155">{{ formatDateTime(item.updatedAt) }}</span>
          </div>
        </div>
        <div v-if="allowAck" class="detail-ack-banner">
          <div style="display:flex; align-items:center; justify-content:space-between; width:100%; flex-wrap:wrap; gap:6px">
            <span class="small bold" style="color:#0f172a">
              {{ collabMode === 'owner' ? '协作状态与验收审批（与分享页实时同步）' : '施工与确认状态（打开此弹窗已自动记录「已查看」）' }}
            </span>
          </div>
          <ItemCollabBar
            :item="item"
            :mode="collabMode"
            :ack-statuses="ackStatuses"
            :pending-key="pendingKey"
            @toggle="(it, k, chk) => $emit('ack', it, k, chk)"
            @clear="it => $emit('unack', it)"
            @request-accept="it => $emit('request-accept', it)"
            @cancel-accept="it => $emit('cancel-accept', it)"
            @approve-accept="it => $emit('approve-accept', it)"
            @reject-accept="it => $emit('reject-accept', it)"
          />
        </div>
        <!-- 金额汇总卡 -->
        <div v-if="hasMoneyRow" class="detail-price-grid">
          <div v-if="item.quantity != null" class="detail-price-cell">
            <div class="small muted">数量</div>
            <div class="num bold" style="font-size:14px; color:#0f172a">{{ item.quantity }} {{ item.unit || '项' }}</div>
          </div>
          <div v-if="canSee('unitPrice')" class="detail-price-cell">
            <div class="small muted">单价</div>
            <div class="num bold" style="font-size:14px">{{ item.unitPrice != null ? '¥ ' + fmtMoney(item.unitPrice) : '待报价' }}</div>
          </div>
          <div v-if="canSee('paidAmount')" class="detail-price-cell is-paid">
            <div class="small" style="color:#059669">已付</div>
            <div class="num bold" style="font-size:14px; color:#059669">{{ item.paidAmount != null ? '¥ ' + fmtMoney(item.paidAmount) : '—' }}</div>
          </div>
          <div v-if="canSee('effectiveTotal')" class="detail-price-cell is-total">
            <div class="small" style="color:var(--primary)">计入总价</div>
            <div class="num bold" style="font-size:15px; color:var(--primary)">{{ item.effectiveTotal != null ? '¥ ' + fmtMoney(item.effectiveTotal) : '—' }}</div>
          </div>
          <div v-if="canSee('diffAmount')" class="detail-price-cell is-rem">
            <div class="small" style="color:#b45309">{{ item.diffAmount != null ? '差额' : '待付' }}</div>
            <div v-if="item.diffAmount != null" class="num bold" style="font-size:14px" :class="item.diffAmount > 0 ? 'diff-pos' : (item.diffAmount < 0 ? 'diff-neg' : 'muted')">
              {{ item.diffAmount === 0 ? '0' : fmtDiff(item.diffAmount) }}
            </div>
            <div v-else class="num bold" style="font-size:14px; color:#b45309">¥ {{ fmtMoney(remainingVal) }}</div>
          </div>
        </div>

        <!-- 验收交底单据与照片（施工方提交，甲方审核） -->
        <div v-if="hasAcceptSection" class="detail-section" style="border-color:#fde68a; background:#fffbeb40">
          <div class="detail-section-title" style="display:flex; justify-content:space-between; align-items:center; color:#92400e">
            <span>验收交底单据与凭证（{{ acceptImgFiles.length + acceptDocFiles.length }} 份文件）</span>
            <button
              v-if="collabMode === 'share' && item.acceptState !== 'APPROVED'"
              type="button"
              class="btn btn-sm"
              style="padding:2px 8px; font-size:11px"
              @click="$emit('request-accept', item)"
            >编辑单据 / 上传文件</button>
          </div>
          <div v-if="acceptFormRows.length" class="detail-kv-list" style="margin-bottom:8px">
            <div v-for="r in acceptFormRows" :key="r.key" class="detail-kv-row">
              <span class="detail-k">{{ r.label }}</span>
              <span class="detail-v">{{ r.val }}</span>
            </div>
          </div>
          <div v-if="acceptImgFiles.length" class="detail-img-grid">
            <button
              v-for="af in acceptImgFiles"
              :key="af.id"
              type="button"
              class="detail-img-card"
              @click="$emit('preview', af)"
            >
              <img :src="fileUrl(af.url)" :alt="af.fileName" loading="lazy" />
              <span class="detail-img-name">{{ af.caption || af.fileName }}</span>
            </button>
          </div>
          <div v-if="acceptDocFiles.length" style="display:flex; flex-direction:column; gap:6px" :style="acceptImgFiles.length ? 'margin-top:8px' : ''">
            <div v-for="af in acceptDocFiles" :key="af.id" class="accept-file-row" style="padding:6px 9px">
              <span style="display:inline-flex; align-items:center; gap:7px; min-width:0; flex:1; word-break:break-all; cursor:pointer" @click="$emit('preview', af)">
                <FileSpreadsheet v-if="attType(af) === 'excel'" :size="14" style="color:#16a34a; flex-shrink:0" />
                <FileText v-else-if="attType(af) === 'pdf'" :size="14" style="color:#dc2626; flex-shrink:0" />
                <Paperclip v-else :size="14" style="color:#64748b; flex-shrink:0" />
                <span class="small bold">{{ af.fileName }}</span>
                <span v-if="af.caption" class="small muted">（{{ af.caption }}）</span>
              </span>
              <a :href="downloadUrl(af.url)" :download="af.fileName" class="btn btn-sm btn-icon" title="下载"><Download :size="13" /></a>
            </div>
          </div>
        </div>

        <!-- 附件与图片预览 -->
        <div v-if="showAttachSection && (imageAtts.length || fileAtts.length)" class="detail-section">
          <div class="detail-section-title" style="display:flex; justify-content:space-between; align-items:center">
            <span>附件与图纸（{{ imageAtts.length + fileAtts.length }}）</span>
            <span class="small muted" style="font-weight:400">点击可放大／预览</span>
          </div>
          <div v-if="imageAtts.length" class="detail-img-grid">
            <button
              v-for="att in imageAtts"
              :key="att.id"
              type="button"
              class="detail-img-card"
              @click="$emit('preview', att)"
            >
              <div style="position:relative; width:100%">
                <img :src="fileUrl(att.url)" :alt="att.fileName" loading="lazy" />
                <span style="position:absolute; right:5px; bottom:5px; background:rgba(15,23,42,0.68); color:#fff; font-size:10px; padding:2px 6px; border-radius:999px; backdrop-filter:blur(2px)">查看大图</span>
              </div>
              <span class="detail-img-name">{{ att.caption || att.fileName }}</span>
            </button>
          </div>
          <div v-if="fileAtts.length" style="display:flex; flex-direction:column; gap:6px" :style="imageAtts.length ? 'margin-top:8px' : ''">
            <button
              v-for="att in fileAtts"
              :key="att.id"
              type="button"
              class="btn btn-sm"
              style="justify-content:space-between; text-align:left; height:auto; padding:8px 10px; font-size:12.5px; gap:8px"
              @click="$emit('preview', att)"
            >
              <span style="display:inline-flex; align-items:center; gap:7px; min-width:0; flex:1; word-break:break-all; white-space:normal">
                <FileSpreadsheet v-if="attType(att) === 'excel'" :size="15" style="color:#16a34a; flex-shrink:0" />
                <FileText v-else-if="attType(att) === 'pdf'" :size="15" style="color:#dc2626; flex-shrink:0" />
                <FileCode v-else-if="attType(att) === 'cad'" :size="15" style="color:#7c3aed; flex-shrink:0" />
                <Paperclip v-else :size="15" style="color:#64748b; flex-shrink:0" />
                <span>{{ att.fileName }}</span>
              </span>
              <span class="badge badge-blue" style="flex-shrink:0; font-size:10.5px">预览</span>
            </button>
          </div>
        </div>

        <!-- 字段详情（原生 + 模板自定义字段） -->
        <div v-if="nativeSpecs.length || visibleCustomCols.length" class="detail-section">
          <div class="detail-section-title">参数与详情</div>
          <div class="detail-kv-list">
            <div v-for="s in nativeSpecs" :key="'n-' + s.key" class="detail-kv-row">
              <span class="detail-k">{{ s.label }}</span>
              <span class="detail-v" :class="{ bold: s.bold }">
                <a
                  v-if="getHref(s, item[s.key])"
                  :href="getHref(s, item[s.key])"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="cell-link"
                >
                  <ExternalLink :size="13" /> {{ formatLinkLabel(getHref(s, item[s.key])) }}
                </a>
                <template v-else>{{ item[s.key] }}</template>
              </span>
            </div>
            <div v-for="col in visibleCustomCols" :key="'c-' + col.key" class="detail-kv-row">
              <span class="detail-k">{{ col.label }}</span>
              <span class="detail-v" :class="{ num: col.type === 'money' || col.type === 'number' || col.type === 'formula', bold: col.key === 'cutoutSize' || col.type === 'formula' }">
                <a
                  v-if="getHref(col, getColRawValue(col, item))"
                  :href="getHref(col, getColRawValue(col, item))"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="cell-link"
                >
                  <ExternalLink :size="13" /> {{ formatLinkLabel(getHref(col, getColRawValue(col, item))) }}
                </a>
                <span v-else-if="col.key === 'status' && getColRawValue(col, item)" :class="statusBadgeClass(getColRawValue(col, item))">{{ getColRawValue(col, item) }}</span>
                <span v-else-if="col.type === 'select' && getColRawValue(col, item)" class="badge badge-slate">{{ getColRawValue(col, item) }}</span>
                <template v-else>{{ displayColValue(col) }}</template>
              </span>
            </div>
          </div>
        </div>

        <div v-if="!nativeSpecs.length && !visibleCustomCols.length && !(showAttachSection && (imageAtts.length || fileAtts.length))" class="small muted" style="text-align:center; padding:18px 0">
          暂无更多参数或附件信息
        </div>
      </div>

      <div class="modal-foot" style="justify-content:space-between">
        <div>
          <button v-if="!readonly" type="button" class="btn btn-sm btn-danger" @click="$emit('delete', item)">
            <Trash2 :size="14" /> 删除
          </button>
        </div>
        <div style="display:flex; gap:8px">
          <button type="button" class="btn" @click="$emit('close')">关闭</button>
          <button v-if="!readonly" type="button" class="btn btn-primary" @click="$emit('edit', item)">
            <Pencil :size="14" /> 编辑／传图
          </button>
        </div>
      </div>
    </div>
    </div>
  </Teleport>
</template>
