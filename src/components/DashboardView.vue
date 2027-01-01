<script setup>
import { ref, computed } from 'vue'
import { ChevronDown, ChevronRight } from 'lucide-vue-next'
import { fmtMoney } from '../api.js'
import StageStepper from './StageStepper.vue'

const props = defineProps({
  houseName: { type: String, default: '光谷智慧城 701' },
  summary: Object,
  groups: { type: Array, default: () => [] },
  items: { type: Array, default: () => [] },
  stages: { type: Array, default: () => [] },
  currentStage: { type: String, default: '' }
})
defineEmits(['goto', 'configure-stages', 'select-stage', 'apply-default-stages'])

const activeFilter = ref('all')

const allMenuCards = computed(() => {
  return props.groups.map(g => {
    const gItems = props.items.filter(it => it.itemGroup === g.code)
    let total = 0
    let paid = 0
    let remaining = 0
    let pricedCount = 0
    for (const it of gItems) {
      const t = Number(it.effectiveTotal || 0)
      const p = Number(it.paidAmount || 0)
      total += t
      paid += p
      remaining += Math.max(t - p, 0)
      if (t > 0) pricedCount += 1
    }
    return {
      code: g.code,
      name: g.name,
      count: gItems.length,
      pricedCount,
      effectiveTotal: total,
      paidTotal: paid,
      remaining
    }
  })
})

const activeFilterLabel = computed(() => {
  if (activeFilter.value === 'all') return '全屋汇总'
  return props.groups.find(g => g.code === activeFilter.value)?.name || activeFilter.value
})

function matchFilter(it, filterKey) {
  if (filterKey === 'all') return true
  return it.itemGroup === filterKey
}

function selectFilter(key) {
  if (key === 'all') {
    activeFilter.value = 'all'
    return
  }
  activeFilter.value = activeFilter.value === key ? 'all' : key
  if (activeFilter.value !== 'all') {
    expandedGroups.value = { ...expandedGroups.value, [activeFilter.value]: true }
  }
}

const expandedGroups = ref({})
const expandedCats = ref({})

function isExpanded(code) {
  // 默认展开所有菜单，方便一眼看清结构；点击可收起
  return expandedGroups.value[code] !== false
}

function toggleGroup(code) {
  expandedGroups.value[code] = !isExpanded(code)
}

function catKey(groupCode, catName) {
  return `${groupCode}::${catName}`
}

function isCatExpanded(groupCode, catName) {
  return Boolean(expandedCats.value[catKey(groupCode, catName)])
}

function toggleCat(groupCode, catName) {
  const k = catKey(groupCode, catName)
  expandedCats.value[k] = !expandedCats.value[k]
}

function setAllExpanded(val) {
  const nextG = {}
  const nextC = {}
  for (const g of props.groups) {
    nextG[g.code] = val
  }
  if (val) {
    for (const grp of menuBreakdown.value) {
      for (const c of grp.children) {
        nextC[catKey(grp.code, c.category)] = true
      }
    }
  }
  expandedGroups.value = nextG
  expandedCats.value = nextC
}

const menuBreakdown = computed(() => {
  return props.groups
    .map(g => {
      const gItems = props.items.filter(it => it.itemGroup === g.code && matchFilter(it, activeFilter.value))
      const catMap = new Map()
      let total = 0
      let paid = 0
      let remaining = 0
      for (const it of gItems) {
        const t = Number(it.effectiveTotal || 0)
        const p = Number(it.paidAmount || 0)
        const r = Math.max(t - p, 0)
        total += t
        paid += p
        remaining += r
        const catName = it.category || '未分类'
        if (!catMap.has(catName)) {
          catMap.set(catName, { category: catName, count: 0, effectiveTotal: 0, paidTotal: 0, remaining: 0, items: [] })
        }
        const acc = catMap.get(catName)
        acc.count += 1
        acc.effectiveTotal += t
        acc.paidTotal += p
        acc.remaining += r
        acc.items.push({ ...it, _effective: t, _paid: p, _remaining: r })
      }
      const children = Array.from(catMap.values()).sort((a, b) => b.effectiveTotal - a.effectiveTotal)
      return {
        code: g.code,
        name: g.name,
        count: gItems.length,
        effectiveTotal: total,
        paidTotal: paid,
        remaining,
        children
      }
    })
    .filter(g => activeFilter.value === 'all' || g.count > 0)
})

const grandSum = computed(() => {
  return menuBreakdown.value.reduce((acc, g) => ({
    count: acc.count + g.count,
    effectiveTotal: acc.effectiveTotal + g.effectiveTotal,
    paidTotal: acc.paidTotal + g.paidTotal,
    remaining: acc.remaining + g.remaining
  }), { count: 0, effectiveTotal: 0, paidTotal: 0, remaining: 0 })
})

const paidPct = computed(() => {
  const total = activeFilter.value === 'all'
    ? Number(props.summary?.grandTotal || 0)
    : Number(grandSum.value.effectiveTotal || 0)
  const paid = activeFilter.value === 'all'
    ? Number(props.summary?.grandPaid || 0)
    : Number(grandSum.value.paidTotal || 0)
  if (total <= 0) return 0
  return Math.min(100, (paid / total) * 100)
})

const progressPaid = computed(() => activeFilter.value === 'all' ? Number(props.summary?.grandPaid || 0) : Number(grandSum.value.paidTotal || 0))
const progressRemaining = computed(() => activeFilter.value === 'all' ? Number(props.summary?.grandRemaining || 0) : Number(grandSum.value.remaining || 0))

function sharePct(part, total) {
  const t = Number(total || 0)
  if (t <= 0) return '0.0%'
  return ((Number(part || 0) / t) * 100).toFixed(1) + '%'
}
</script>

<template>
  <div class="page-fill">
    <div class="page-head">
      <div>
        <h1 class="page-title">全屋装修总花费看板</h1>
        <p class="page-desc">{{ houseName }}</p>
      </div>
      <div class="head-actions">
        <button class="btn" @click="$emit('goto', 'ext')">记增项／公司外费用</button>
        <button class="btn btn-primary" @click="$emit('goto', 'report')">导出 PDF 报告</button>
      </div>
    </div>

    <StageStepper
      :stages="stages"
      :current-stage="currentStage"
      @select="s => $emit('select-stage', s)"
      @configure="$emit('configure-stages')"
      @apply-default="$emit('apply-default-stages')"
    />

    <div v-if="summary" class="kpi-grid" style="flex-shrink:0">
      <div
        class="kpi-card hero clickable"
        :class="{ active: activeFilter === 'all' }"
        @click="selectFilter('all')"
      >
        <div class="kpi-label">全屋预计／最终总花费（元）</div>
        <div class="kpi-val num">¥ {{ fmtMoney(summary.grandTotal) }}</div>
        <div class="kpi-sub">共 {{ summary.totalItemCount }} 项 · 已定 {{ summary.pricedItemCount }} 项</div>
      </div>
      <div
        v-for="card in allMenuCards"
        :key="card.code"
        class="kpi-card clickable"
        :class="{ active: activeFilter === card.code }"
        @click="selectFilter(card.code)"
      >
        <div class="kpi-label">{{ card.name }}</div>
        <div class="kpi-val num">¥ {{ fmtMoney(card.effectiveTotal) }}</div>
        <div class="kpi-sub">已付 {{ fmtMoney(card.paidTotal) }} · 待付 {{ fmtMoney(card.remaining) }} · {{ card.count }} 项</div>
      </div>
    </div>

    <div v-if="summary" class="card card-pad" style="margin-bottom: 14px; flex-shrink:0">
      <div class="card-title">
        <span>付款进度<span v-if="activeFilter !== 'all'" class="badge badge-blue" style="margin-left:8px">{{ activeFilterLabel }}</span></span>
        <span class="small muted num">
          已付 ¥ {{ fmtMoney(progressPaid) }} / 待付 ¥ {{ fmtMoney(progressRemaining) }}（{{ paidPct.toFixed(1) }}%）
        </span>
      </div>
      <div class="bar-track">
        <div class="bar-fill" :style="{ width: paidPct + '%' }"></div>
      </div>
    </div>

    <div v-if="summary" class="two-col" style="flex:1; min-height:0; overflow:hidden; align-items:stretch">
      <div class="card card-pad" style="display:flex; flex-direction:column; min-height:0; height:100%; overflow:hidden">
        <div class="card-title" style="flex-shrink:0">
          <span style="display:inline-flex; align-items:center; gap:8px">
            <span>按菜单大类汇总</span>
            <button
              v-if="activeFilter !== 'all'"
              type="button"
              class="badge badge-blue"
              style="border:none; cursor:pointer"
              title="点击清除筛选"
              @click="selectFilter('all')"
            >{{ activeFilterLabel }} ×</button>
          </span>
          <div style="display:flex; gap:6px">
            <button type="button" class="btn btn-sm" @click="setAllExpanded(true)">展开</button>
            <button type="button" class="btn btn-sm" @click="setAllExpanded(false)">收起</button>
          </div>
        </div>
        <div class="table-wrap" style="flex:1; min-height:0; overflow:auto">
          <table style="table-layout:fixed; width:100%; min-width:560px">
            <colgroup>
              <col style="width:38%" />
              <col style="width:10%" />
              <col style="width:15%" />
              <col style="width:13%" />
              <col style="width:13%" />
              <col style="width:11%" />
            </colgroup>
            <thead>
              <tr>
                <th>菜单 / 子分类标签</th>
                <th class="td-center">项数</th>
                <th class="td-right">最终计入</th>
                <th class="td-right">已付</th>
                <th class="td-right">待付</th>
                <th class="td-right">占比</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="grp in menuBreakdown" :key="grp.code">
                <tr
                  style="background:#f8fafc; cursor:pointer"
                  @click="toggleGroup(grp.code)"
                >
                  <td class="bold" style="color:var(--primary); overflow:hidden; text-overflow:ellipsis">
                    <span style="display:inline-flex; align-items:center; gap:4px">
                      <component :is="isExpanded(grp.code) ? ChevronDown : ChevronRight" :size="15" style="flex-shrink:0" />
                      <span>{{ grp.name }}</span>
                    </span>
                  </td>
                  <td class="td-center num bold">{{ grp.count }}</td>
                  <td class="td-right num price-cell">{{ fmtMoney(grp.effectiveTotal) }}</td>
                  <td class="td-right num" style="color:var(--success); font-weight:600">{{ fmtMoney(grp.paidTotal) }}</td>
                  <td class="td-right num" style="color:#d97706">{{ fmtMoney(grp.remaining) }}</td>
                  <td class="td-right num small bold">{{ sharePct(grp.effectiveTotal, grandSum.effectiveTotal) }}</td>
                </tr>
                <template v-if="isExpanded(grp.code)">
                  <template v-for="row in grp.children" :key="grp.code + '-' + row.category">
                    <tr style="cursor:pointer" @click="toggleCat(grp.code, row.category)">
                      <td style="padding-left:24px; overflow:hidden; text-overflow:ellipsis">
                        <span style="display:inline-flex; align-items:center; gap:4px">
                          <component :is="isCatExpanded(grp.code, row.category) ? ChevronDown : ChevronRight" :size="13" class="muted" style="flex-shrink:0" />
                          <span class="badge badge-slate">{{ row.category }}</span>
                        </span>
                      </td>
                      <td class="td-center num muted">{{ row.count }}</td>
                      <td class="td-right num">{{ fmtMoney(row.effectiveTotal) }}</td>
                      <td class="td-right num muted">{{ fmtMoney(row.paidTotal) }}</td>
                      <td class="td-right num muted">{{ fmtMoney(row.remaining) }}</td>
                      <td class="td-right num small muted">{{ sharePct(row.effectiveTotal, grandSum.effectiveTotal) }}</td>
                    </tr>
                    <template v-if="isCatExpanded(grp.code, row.category)">
                      <tr
                        v-for="it in row.items"
                        :key="'item-' + it.id"
                        style="background:#fbfdff; font-size:12px"
                      >
                        <td style="padding-left:44px; color:var(--text); word-break:break-word">
                          <div>{{ it.name }}</div>
                          <div class="small muted">
                            <span v-if="it.location">{{ it.location }}</span>
                            <span v-if="it.model"> · {{ it.model }}</span>
                            <span v-if="it.status"> · {{ it.status }}</span>
                          </div>
                        </td>
                        <td class="td-center num small muted">{{ it.quantity ?? 1 }}{{ it.unit || '' }}</td>
                        <td class="td-right num small">{{ fmtMoney(it._effective) }}</td>
                        <td class="td-right num small" :style="it._paid > 0 ? 'color:var(--success)' : 'color:var(--text-muted)'">{{ fmtMoney(it._paid) }}</td>
                        <td class="td-right num small" :style="it._remaining > 0 ? 'color:#d97706' : 'color:var(--text-muted)'">{{ fmtMoney(it._remaining) }}</td>
                        <td class="td-right num small muted">{{ sharePct(it._effective, grandSum.effectiveTotal) }}</td>
                      </tr>
                    </template>
                  </template>
                  <tr v-if="!grp.children.length">
                    <td colspan="6" style="padding-left:28px" class="small muted">暂无项目</td>
                  </tr>
                </template>
              </template>
              <tr style="background:#eff6ff; font-weight:700; border-top:2px solid #cbd5e1; position:sticky; bottom:0; z-index:4">
                <td style="color:var(--primary)">总计</td>
                <td class="td-center num">{{ grandSum.count }}</td>
                <td class="td-right num price-cell" style="font-size:14px">¥ {{ fmtMoney(grandSum.effectiveTotal) }}</td>
                <td class="td-right num" style="color:var(--success)">¥ {{ fmtMoney(grandSum.paidTotal) }}</td>
                <td class="td-right num" style="color:#d97706">¥ {{ fmtMoney(grandSum.remaining) }}</td>
                <td class="td-right num small">100.0%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card card-pad" style="display:flex; flex-direction:column; min-height:0; height:100%; overflow:hidden">
        <div class="card-title" style="flex-shrink:0">
          <span>家电与五金 · 按空间分布</span>
          <span class="small muted num">¥ {{ fmtMoney(summary.deviceAndHardwareTotal) }}</span>
        </div>
        <div style="flex:1; min-height:0; overflow-y:auto; display:flex; flex-direction:column; gap:12px; padding-right:4px">
          <div v-for="loc in summary.deviceLocationStats" :key="loc.location">
            <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:4px">
              <span><strong>{{ loc.location }}</strong> <span class="muted small">({{ loc.count }}项)</span></span>
              <span class="num bold">¥ {{ fmtMoney(loc.effectiveTotal) }}</span>
            </div>
            <div class="bar-track">
              <div
                class="bar-fill"
                style="background:#1e3a5f"
                :style="{ width: sharePct(loc.effectiveTotal, summary.deviceAndHardwareTotal) }"
              ></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
