<script setup>
import { ref, computed } from 'vue'
import { Printer, Plus, Trash2, SlidersHorizontal } from 'lucide-vue-next'
import { fmtMoney, fmtDiff, fileUrl } from '../api.js'

const props = defineProps({
  houseName: { type: String, default: '光谷智慧城 701' },
  summary: Object,
  extItems: { type: Array, default: () => [] },
  deviceItems: { type: Array, default: () => [] },
  changeLogs: { type: Array, default: () => [] }
})
defineEmits(['add-log', 'delete-log'])

const showColPicker = ref(true)

// 区块开关
const sections = ref({
  summary: true,
  extTable: true,
  deviceTable: true,
  images: true,
  changeLog: true
})

// 合同与公司外费用表 - 列开关
const extCols = ref({
  category: true,
  location: true,
  name: true,
  budget: true,
  paid: true,
  effective: true,
  statusRemark: true
})

// 家电与参数表 - 列开关
const devCols = ref({
  location: true,
  nameModel: true,
  price: true,
  bodySize: true,
  cutoutSize: true,
  plumbingPower: true
})

const today = new Date().toLocaleDateString('zh-CN')

const devicesWithImages = computed(() =>
  props.deviceItems.filter(d => d.attachments && d.attachments.length > 0)
)

function applyPreset(mode) {
  if (mode === 'full') {
    sections.value = { summary: true, extTable: true, deviceTable: true, images: true, changeLog: true }
    extCols.value = { category: true, location: true, name: true, budget: true, paid: true, effective: true, statusRemark: true }
    devCols.value = { location: true, nameModel: true, price: true, bodySize: true, cutoutSize: true, plumbingPower: true }
  } else {
    // 给设计师/水电工的纯参数交底版（隐藏所有价格与金额）
    sections.value = { summary: false, extTable: false, deviceTable: true, images: true, changeLog: false }
    extCols.value = { category: true, location: true, name: true, budget: false, paid: false, effective: false, statusRemark: true }
    devCols.value = { location: true, nameModel: true, price: false, bodySize: true, cutoutSize: true, plumbingPower: true }
  }
}

function exportPdf() {
  window.print()
}
</script>

<template>
  <div class="page-fill">
    <div class="page-head no-print">
      <div>
        <h1 class="page-title">变更记录 & 自定义导出 PDF</h1>
        <p class="page-desc">勾选需要导出的区块与列</p>
      </div>
      <div class="head-actions">
        <button class="btn" @click="applyPreset('full')">完整版</button>
        <button class="btn" @click="applyPreset('specOnly')">交底版（隐藏价格）</button>
        <button class="btn" @click="showColPicker = !showColPicker">
          <SlidersHorizontal :size="15" /> {{ showColPicker ? '收起列设置' : '选打印列' }}
        </button>
        <button class="btn btn-primary" @click="exportPdf">
          <Printer :size="15" /> 导出／打印 PDF
        </button>
      </div>
    </div>

    <div class="scroll-region" style="padding-bottom:14px">
    <!-- 自定义打印区块与列勾选面板（打印时自动隐藏） -->
    <div v-if="showColPicker" class="card card-pad no-print" style="margin-bottom:14px; background:var(--surface-alt)">
      <div style="display:flex; flex-direction:column; gap:10px; font-size:12.5px">
        <div style="display:flex; flex-wrap:wrap; gap:14px; align-items:center">
          <strong style="color:var(--primary); width:96px">打印区块：</strong>
          <label><input v-model="sections.summary" type="checkbox" /> 预算汇总卡片</label>
          <label><input v-model="sections.extTable" type="checkbox" /> 合同与公司外明细</label>
          <label><input v-model="sections.deviceTable" type="checkbox" /> 家电与参数表</label>
          <label><input v-model="sections.images" type="checkbox" /> 参数图与示意图</label>
          <label><input v-model="sections.changeLog" type="checkbox" /> 变更记录</label>
        </div>
        <div v-if="sections.extTable" style="display:flex; flex-wrap:wrap; gap:14px; align-items:center">
          <strong style="color:var(--primary); width:96px">合同明细列：</strong>
          <label><input v-model="extCols.category" type="checkbox" /> 分类</label>
          <label><input v-model="extCols.location" type="checkbox" /> 区域</label>
          <label><input v-model="extCols.name" type="checkbox" /> 项目名称</label>
          <label><input v-model="extCols.budget" type="checkbox" /> 预算</label>
          <label><input v-model="extCols.paid" type="checkbox" /> 已付</label>
          <label><input v-model="extCols.effective" type="checkbox" /> 计入总价</label>
          <label><input v-model="extCols.statusRemark" type="checkbox" /> 状态／备注</label>
        </div>
        <div v-if="sections.deviceTable" style="display:flex; flex-wrap:wrap; gap:14px; align-items:center">
          <strong style="color:var(--primary); width:96px">家电参数列：</strong>
          <label><input v-model="devCols.location" type="checkbox" /> 位置</label>
          <label><input v-model="devCols.nameModel" type="checkbox" /> 设备／型号</label>
          <label><input v-model="devCols.price" type="checkbox" /> 价格</label>
          <label><input v-model="devCols.bodySize" type="checkbox" /> 机身尺寸</label>
          <label><input v-model="devCols.cutoutSize" type="checkbox" /> 开孔预留净尺寸</label>
          <label><input v-model="devCols.plumbingPower" type="checkbox" /> 水电气与接口</label>
        </div>
      </div>
    </div>

    <!-- 报告正文（打印时保留） -->
    <div class="card card-pad print-section">
      <div style="border-bottom:2px solid var(--primary); padding-bottom:12px; margin-bottom:16px; display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:10px">
        <div>
          <h2 style="margin:0; font-size:20px; color:var(--primary)">{{ houseName }} · 装修预算与设备交底手册</h2>
          <div class="small muted">生成日期：{{ today }}</div>
        </div>
        <div v-if="summary && sections.summary" style="text-align:right">
          <div class="small muted">全屋预计／最终总花费</div>
          <div class="num" style="font-size:24px; font-weight:700; color:var(--primary)">¥ {{ fmtMoney(summary.grandTotal) }}</div>
        </div>
      </div>

      <div v-if="summary && sections.summary" style="display:grid; grid-template-columns:repeat(4,1fr); gap:10px; margin-bottom:18px">
        <div style="background:var(--surface-alt); padding:10px; border-radius:8px; border:1px solid var(--border)">
          <div class="small muted">装修公司（合同＋增项）</div>
          <div class="num bold" style="font-size:16px">¥ {{ fmtMoney(summary.contractorTotal) }}</div>
        </div>
        <div style="background:var(--surface-alt); padding:10px; border-radius:8px; border:1px solid var(--border)">
          <div class="small muted">公司外工程与自购</div>
          <div class="num bold" style="font-size:16px">¥ {{ fmtMoney(summary.outsideTotal) }}</div>
        </div>
        <div style="background:var(--surface-alt); padding:10px; border-radius:8px; border:1px solid var(--border)">
          <div class="small muted">家电净水与五金</div>
          <div class="num bold" style="font-size:16px">¥ {{ fmtMoney(summary.deviceAndHardwareTotal) }}</div>
        </div>
        <div style="background:var(--surface-alt); padding:10px; border-radius:8px; border:1px solid var(--border)">
          <div class="small muted">已付 / 待付</div>
          <div class="num bold" style="font-size:14px">{{ fmtMoney(summary.grandPaid) }} / {{ fmtMoney(summary.grandRemaining) }}</div>
        </div>
      </div>

      <template v-if="sections.extTable">
        <h3 style="font-size:14px; color:var(--primary); margin:12px 0 8px">一、装修公司合同、增项与公司外费用明细</h3>
        <div class="table-wrap" style="max-height:none">
          <table>
            <thead>
              <tr>
                <th v-if="extCols.category">分类</th>
                <th v-if="extCols.location">区域</th>
                <th v-if="extCols.name">项目名称</th>
                <th v-if="extCols.budget" class="td-right">预算</th>
                <th v-if="extCols.paid" class="td-right">已付</th>
                <th v-if="extCols.effective" class="td-right">计入总价</th>
                <th v-if="extCols.statusRemark">状态／备注</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="it in extItems" :key="it.id">
                <td v-if="extCols.category">{{ it.category }}</td>
                <td v-if="extCols.location">{{ it.location }}</td>
                <td v-if="extCols.name" class="bold">{{ it.name }}</td>
                <td v-if="extCols.budget" class="td-right num">{{ it.unitPrice != null ? fmtMoney(it.budgetTotal) : '待报价' }}</td>
                <td v-if="extCols.paid" class="td-right num">{{ it.paidAmount != null ? fmtMoney(it.paidAmount) : '—' }}</td>
                <td v-if="extCols.effective" class="td-right num price-cell">{{ fmtMoney(it.effectiveTotal) }}</td>
                <td v-if="extCols.statusRemark" class="small muted">{{ it.status }} {{ it.remark ? '· ' + it.remark : '' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>

    <div v-if="sections.deviceTable" class="card card-pad print-section print-page-break">
      <h3 style="font-size:14px; color:var(--primary); margin:0 0 8px">家电净水、五金与水电安装参数</h3>
      <div class="table-wrap" style="max-height:none">
        <table>
          <thead>
            <tr>
              <th v-if="devCols.location">位置</th>
              <th v-if="devCols.nameModel">设备／型号</th>
              <th v-if="devCols.price" class="td-right">计入价格</th>
              <th v-if="devCols.bodySize">机身尺寸</th>
              <th v-if="devCols.cutoutSize">开孔／预留净尺寸</th>
              <th v-if="devCols.plumbingPower">水电气与接口要求</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="it in deviceItems" :key="it.id">
              <td v-if="devCols.location">{{ it.location }}</td>
              <td v-if="devCols.nameModel">
                <div class="bold">{{ it.name }}</div>
                <div class="small muted">{{ it.model }}</div>
              </td>
              <td v-if="devCols.price" class="td-right num price-cell">{{ it.unitPrice != null || it.paidAmount != null ? fmtMoney(it.effectiveTotal) : '待询价' }}</td>
              <td v-if="devCols.bodySize" class="small">{{ it.bodySize || '—' }}</td>
              <td v-if="devCols.cutoutSize" class="small bold">{{ it.cutoutSize || '—' }}</td>
              <td v-if="devCols.plumbingPower" class="small">{{ [it.powerWaterGas, it.plumbingPos].filter(Boolean).join('；') || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div v-if="sections.images && devicesWithImages.length" class="card card-pad print-section print-page-break">
      <h3 style="font-size:14px; color:var(--primary); margin:0 0 10px">设备参数图与安装示意图</h3>
      <div v-for="d in devicesWithImages" :key="d.id" style="margin-bottom:18px; break-inside:avoid">
        <div class="bold" style="font-size:13px; color:var(--primary); border-left:3px solid var(--primary); padding-left:8px">
          {{ d.location }} · {{ d.name }} <span class="muted small">({{ d.model || '' }})</span>
        </div>
        <div class="report-img-grid">
          <div v-for="att in d.attachments" :key="att.id" class="report-img-box">
            <img :src="fileUrl(att.url)" :alt="att.fileName" />
            <div class="small muted" style="text-align:center; margin-top:4px">{{ att.caption || att.fileName }}</div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="sections.changeLog" class="card card-pad print-section">
      <div class="card-title">
        <span>方案与价格变更记录</span>
        <button class="btn btn-sm no-print" @click="$emit('add-log')"><Plus :size="13" /> 手动记一条</button>
      </div>
      <div class="table-wrap" style="max-height:none">
        <table>
          <thead>
            <tr>
              <th>日期</th>
              <th>空间／品类</th>
              <th>原方案</th>
              <th class="td-right">原价</th>
              <th>新方案</th>
              <th class="td-right">现价</th>
              <th class="td-right">差额</th>
              <th>备注</th>
              <th class="no-print"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="log in changeLogs" :key="log.id">
              <td class="num small">{{ log.changeDate }}</td>
              <td>{{ log.scope }}</td>
              <td>{{ log.oldPlan || '—' }}</td>
              <td class="td-right num">{{ log.oldPrice != null ? fmtMoney(log.oldPrice) : '—' }}</td>
              <td class="bold">{{ log.newPlan || '—' }}</td>
              <td class="td-right num">{{ log.newPrice != null ? fmtMoney(log.newPrice) : '—' }}</td>
              <td class="td-right num" :class="log.diffAmount > 0 ? 'diff-pos' : (log.diffAmount < 0 ? 'diff-neg' : 'muted')">
                {{ fmtDiff(log.diffAmount) }}
              </td>
              <td class="small muted">{{ log.note || '—' }}</td>
              <td class="no-print td-right">
                <button class="btn btn-sm btn-icon btn-danger" @click="$emit('delete-log', log.id)"><Trash2 :size="12" /></button>
              </td>
            </tr>
            <tr v-if="!changeLogs.length">
              <td colspan="9" class="td-center muted" style="padding:20px">暂无变更记录</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    </div>
  </div>
</template>
