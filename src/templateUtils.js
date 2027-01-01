import { fmtMoney } from './api.js'
import { evalFormula } from './formulaEval.js'

export const COLUMN_TYPES = [
  { value: 'text', label: '单行文本' },
  { value: 'textarea', label: '多行文本' },
  { value: 'url', label: '链接 (URL)' },
  { value: 'number', label: '数字' },
  { value: 'money', label: '金额 (¥)' },
  { value: 'date', label: '日期' },
  { value: 'select', label: '下拉选项' },
  { value: 'formula', label: '公式计算' }
]

export const BUILTIN_FORMULA_VARS = [
  { key: 'quantity', label: '数量' },
  { key: 'unitPrice', label: '单价' },
  { key: 'budgetTotal', label: '预算小计' },
  { key: 'paidAmount', label: '已付金额' },
  { key: 'effectiveTotal', label: '计入总价' }
]

export const NATIVE_FIELD_PRESETS = [
  { key: 'model', label: '型号／规格', type: 'text', unit: '', section: '' },
  { key: 'vendorNote', label: '渠道说明', type: 'text', unit: '', section: '' },
  { key: 'sourceUrl', label: '商品链接', type: 'url', unit: '', section: '' },
  { key: 'remark', label: '备注', type: 'textarea', unit: '', section: '' },
  { key: 'status', label: '状态', type: 'select', unit: '', section: '', options: ['待报价', '已选待下单', '已下单', '已到货', '已安装', '已签约', '待发生', '已结清'] },
  { key: 'bodySize', label: '机身尺寸', type: 'text', unit: 'mm', section: '尺寸与预留' },
  { key: 'cutoutSize', label: '开孔／预留净尺寸', type: 'text', unit: 'mm', section: '尺寸与预留' },
  { key: 'powerWaterGas', label: '供电／水压／气源', type: 'text', unit: '', section: '尺寸与预留' },
  { key: 'plumbingPos', label: '给排水与接口位置', type: 'text', unit: '', section: '尺寸与预留' }
]

export const NATIVE_FIELD_KEYS = new Set(NATIVE_FIELD_PRESETS.map(f => f.key))

export function isNativeFieldKey(key) {
  return NATIVE_FIELD_KEYS.has(key)
}

export function isUrlColumn(col) {
  if (!col) return false
  if (col.type === 'url') return true
  const key = String(col.key || '')
  const label = String(col.label || '')
  return /(url|link)$/i.test(key) || key === 'sourceUrl' || /(链接|网址)/.test(label)
}

export function normalizeHref(rawVal, allowBareDomain = false) {
  if (rawVal === null || rawVal === undefined) return ''
  const s = String(rawVal).trim()
  if (!s || /\s/.test(s)) return ''
  if (/^https?:\/\//i.test(s)) return s
  if (allowBareDomain) {
    if (/^(javascript|data|vbscript|file):/i.test(s)) return ''
    if (/^www\./i.test(s) || /^[a-z0-9-]+(\.[a-z0-9-]+)+\b/i.test(s)) {
      return `https://${s}`
    }
  }
  return ''
}

export function resolveCellHref(col, rawVal) {
  return normalizeHref(rawVal, isUrlColumn(col))
}

export function formatLinkLabel(href) {
  try {
    const u = new URL(href)
    return u.hostname.replace(/^www\./i, '') || '查看链接'
  } catch {
    return '查看链接'
  }
}

export function statusBadgeClass(status) {
  const s = String(status || '').trim()
  if (['已签约', '已结清', '已安装', '已到货', '已完成'].includes(s)) return 'status-pill status-pill-green'
  if (['已下单', '进行中', '施工中'].includes(s)) return 'status-pill status-pill-blue'
  if (['已选待下单', '待安装', '待发货'].includes(s)) return 'status-pill status-pill-sky'
  if (['待报价', '待发生', '待询价', '待定', '待确认'].includes(s)) return 'status-pill status-pill-amber'
  if (['已取消', '作废', '暂缓'].includes(s)) return 'status-pill status-pill-red'
  return 'status-pill status-pill-slate'
}

export const RECENT_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

export function parseUpdatedAt(val) {
  if (!val) return 0
  if (val instanceof Date) return Number.isFinite(val.getTime()) ? val.getTime() : 0
  const s = String(val).trim().replace(' ', 'T')
  const ms = Date.parse(s)
  return Number.isFinite(ms) ? ms : 0
}

export function isRecentlyUpdated(item, days = RECENT_DAYS) {
  if (!days || days <= 0) return false
  const ms = parseUpdatedAt(item?.updatedAt)
  if (!ms) return false
  const diff = Date.now() - ms
  return diff >= -60_000 && diff <= days * DAY_MS
}

export function sortRecentFirst(items, days = RECENT_DAYS, isRecentFn = null) {
  if (!Array.isArray(items)) return []
  const check = typeof isRecentFn === 'function' ? isRecentFn : (it => (days > 0 ? isRecentlyUpdated(it, days) : false))
  return items
    .map((item, idx) => ({
      item,
      idx,
      pinned: Boolean(item?.isPinned),
      acceptPending: String(item?.acceptState || '').toUpperCase() === 'PENDING',
      recent: Boolean(check(item)),
      ms: parseUpdatedAt(item?.updatedAt)
    }))
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      if (a.acceptPending !== b.acceptPending) return a.acceptPending ? -1 : 1
      if (a.recent !== b.recent) return a.recent ? -1 : 1
      if (a.recent && b.recent && b.ms !== a.ms) return b.ms - a.ms
      return a.idx - b.idx
    })
    .map(x => x.item)
}

export function formatCnDate(val) {
  if (!val) return ''
  const s = String(val).trim().slice(0, 10)
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (!m) return s
  return `${m[1]}年${String(m[2]).padStart(2, '0')}月${String(m[3]).padStart(2, '0')}日`
}

export function todayLocalDateStr() {
  const d = new Date()
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function formatDateTime(val) {
  const ms = parseUpdatedAt(val)
  if (!ms) return ''
  const d = new Date(ms)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatRelativeTime(val) {
  const ms = parseUpdatedAt(val)
  if (!ms) return ''
  const diff = Math.max(0, Date.now() - ms)
  const min = Math.floor(diff / 60_000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} 小时前`
  const day = Math.floor(hr / 24)
  if (day < 7) return `${day} 天前`
  const d = new Date(ms)
  const pad = n => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function getColRawValue(col, item, extraObj = null) {
  if (!col || !col.key) return undefined
  if (NATIVE_FIELD_KEYS.has(col.key) && item && item[col.key] !== undefined && item[col.key] !== null && String(item[col.key]).trim() !== '') {
    return item[col.key]
  }
  const ex = extraObj || parseExtra(item?.extraJson)
  return ex[col.key]
}

export function columnTypeLabel(type) {
  return COLUMN_TYPES.find(t => t.value === type)?.label || '文本'
}

export function parseExtra(extraJson) {
  if (!extraJson) return {}
  if (typeof extraJson === 'object') return { ...extraJson }
  try {
    const parsed = JSON.parse(extraJson)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function buildFormulaContext(item, extraValues = null) {
  const ex = extraValues ? { ...extraValues } : parseExtra(item?.extraJson)
  const qty = Number(item?.quantity ?? 1)
  const unitPrice = Number(item?.unitPrice ?? 0)
  const budgetTotal = item?.budgetTotal != null ? Number(item.budgetTotal) : (Number.isFinite(qty * unitPrice) ? qty * unitPrice : 0)
  const paidAmount = Number(item?.paidAmount ?? 0)
  const effectiveTotal = item?.effectiveTotal != null ? Number(item.effectiveTotal) : budgetTotal
  return {
    ...ex,
    quantity: Number.isFinite(qty) ? qty : 0,
    unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
    budgetTotal: Number.isFinite(budgetTotal) ? budgetTotal : 0,
    paidAmount: Number.isFinite(paidAmount) ? paidAmount : 0,
    effectiveTotal: Number.isFinite(effectiveTotal) ? effectiveTotal : 0,
    diffAmount: Number(item?.diffAmount ?? 0)
  }
}

export function evalColumnFormula(col, item, extraValues = null) {
  if (!col || col.type !== 'formula' || !col.formula) return null
  const ctx = buildFormulaContext(item, extraValues)
  return evalFormula(col.formula, ctx)
}

export function formatExtraValue(col, rawVal, item = null, extraValues = null) {
  if (col.type === 'formula') {
    const val = evalColumnFormula(col, item, extraValues)
    if (val === null) return '—'
    const numStr = val.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
    if (col.unit === '¥' || col.unit === '元') {
      return col.unit === '¥' ? `¥ ${numStr}` : `${numStr} 元`
    }
    return col.unit ? `${numStr} ${col.unit}` : numStr
  }
  if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '') return '—'
  if (col.type === 'money') {
    return '¥ ' + fmtMoney(rawVal)
  }
  if (col.type === 'number') {
    const num = Number(rawVal)
    const str = Number.isNaN(num) ? String(rawVal) : num.toLocaleString('zh-CN', { maximumFractionDigits: 4 })
    return col.unit ? `${str} ${col.unit}` : str
  }
  if (col.unit && col.type === 'text') {
    const s = String(rawVal).trim()
    const u = String(col.unit).trim()
    if (s.toLowerCase().endsWith(u.toLowerCase()) || new RegExp(`\\b${u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(s)) {
      return s
    }
    return `${s} ${u}`
  }
  return String(rawVal)
}

export function getListColumns(template) {
  if (!template || !Array.isArray(template.columns)) return []
  return template.columns.filter(c => c && c.label && c.showInList !== false)
}

export function getAllTemplateColumns(template) {
  if (!template || !Array.isArray(template.columns)) return []
  return template.columns.filter(c => c && c.label)
}
