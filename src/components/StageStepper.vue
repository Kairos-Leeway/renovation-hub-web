<script setup>
import { ref, computed } from 'vue'
import { Check, Milestone, Settings2, RotateCcw, ChevronDown, ChevronUp, FileText } from 'lucide-vue-next'
import { resolveCurrentStageIndex } from '../stages.js'

const props = defineProps({
  stages: { type: Array, default: () => [] },
  currentStage: { type: String, default: '' },
  readonly: { type: Boolean, default: false }
})
const emit = defineEmits(['select', 'configure', 'apply-default'])

const COLLAPSE_KEY = computed(() => props.readonly ? 'reno_stage_collapsed_share' : 'reno_stage_collapsed_owner')
const collapsed = ref((() => {
  try {
    return localStorage.getItem(props.readonly ? 'reno_stage_collapsed_share' : 'reno_stage_collapsed_owner') === '1'
  } catch {
    return false
  }
})())
function toggleCollapsed() {
  collapsed.value = !collapsed.value
  hoverInfo.value = null
  try {
    localStorage.setItem(COLLAPSE_KEY.value, collapsed.value ? '1' : '0')
  } catch {}
}
const inspectedKey = ref('')
const hoverInfo = ref(null) // { stage, idx, state, x, y, placement }

const curIdx = computed(() => resolveCurrentStageIndex(props.stages, props.currentStage))
const activeStage = computed(() => curIdx.value >= 0 ? props.stages[curIdx.value] : null)
const inspectedIdx = computed(() => {
  if (!inspectedKey.value) return curIdx.value
  const found = props.stages.findIndex(s => s.key === inspectedKey.value)
  return found >= 0 ? found : curIdx.value
})
const inspectedStage = computed(() => inspectedIdx.value >= 0 ? props.stages[inspectedIdx.value] : null)

const pct = computed(() => {
  if (!props.stages.length || curIdx.value < 0) return 0
  return Math.round(((curIdx.value + 1) / props.stages.length) * 100)
})
const lineFillPct = computed(() => {
  if (props.stages.length <= 1 || curIdx.value <= 0) return 0
  return Math.min(100, (curIdx.value / (props.stages.length - 1)) * 100)
})

function stepState(idx) {
  if (curIdx.value < 0) return 'upcoming'
  if (idx < curIdx.value) return 'done'
  if (idx === curIdx.value) return 'current'
  return 'upcoming'
}

function stateLabel(state) {
  if (state === 'done') return '已完成'
  if (state === 'current') return '当前阶段'
  return '待开始'
}

function onStepClick(stage) {
  if (props.readonly) {
    inspectedKey.value = inspectedKey.value === stage.key ? '' : stage.key
    return
  }
  emit('select', stage)
}

function onStepEnter(e, stage, idx) {
  if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(hover: none)').matches) {
    return
  }
  const el = e.currentTarget
  if (!el) return
  const nodeEl = el.querySelector('.stage-node') || el
  const rect = nodeEl.getBoundingClientRect()
  const vw = window.innerWidth
  const centerX = Math.min(vw - 150, Math.max(150, rect.left + rect.width / 2))
  // 上方节点（偶数步）把气泡放在节点下方空白区，下方节点（奇数步）放在节点上方空白区
  const placeBelow = idx % 2 === 1
  hoverInfo.value = {
    stage,
    idx,
    state: stepState(idx),
    x: centerX,
    y: placeBelow ? rect.bottom + 10 : rect.top - 10,
    placement: placeBelow ? 'below' : 'above'
  }
}

function onStepLeave() {
  hoverInfo.value = null
}

const lineTrackStyle = computed(() => {
  const n = Math.max(2, props.stages.length)
  const inset = `calc(28px + (100% - 56px) / ${n * 2})`
  return { left: inset, right: inset }
})

const hasAnyDesc = computed(() => props.stages.some(s => s.desc && String(s.desc).trim()))
</script>

<template>
  <!-- 上下错落时间轴步骤条（甲方与施工方统一视觉，hover 显示完整备注） -->
  <div v-if="stages.length || !readonly" class="card stage-card" :class="{ 'is-collapsed': collapsed }">
    <div class="stage-card-head" :style="collapsed ? 'margin-bottom:0' : ''">
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-width:0; flex:1">
        <Milestone :size="16" style="color:var(--primary); flex-shrink:0" />
        <strong style="font-size:14px; color:var(--primary)">{{ readonly ? '装修进度' : '当前装修阶段' }}</strong>
        <template v-if="stages.length">
          <span v-if="activeStage" class="stage-active-pill">
            第 {{ curIdx + 1 }}/{{ stages.length }} 步 · {{ activeStage.name }}
          </span>
          <span v-else class="badge badge-slate">{{ readonly ? '尚未开始' : '尚未开始（点击任意步骤选择）' }}</span>
          <span v-if="collapsed && activeStage?.desc" class="small muted stage-active-desc">{{ activeStage.desc }}</span>
        </template>
      </div>
      <div style="display:flex; gap:6px; align-items:center; flex-shrink:0">
        <span v-if="stages.length" class="small num muted" style="font-weight:600">{{ pct }}%</span>
        <template v-if="!readonly">
          <button v-if="!stages.length" type="button" class="btn btn-sm btn-primary" @click="$emit('apply-default')">
            <RotateCcw :size="13" /> 套用默认 10 阶段模板
          </button>
          <button type="button" class="btn btn-sm" @click="$emit('configure')">
            <Settings2 :size="13" /> {{ stages.length ? '配置阶段' : '自定义阶段' }}
          </button>
        </template>
        <button
          v-if="stages.length"
          type="button"
          class="btn btn-sm"
          style="padding:3px 8px; font-size:11.5px"
          @click="toggleCollapsed"
        >
          <component :is="collapsed ? ChevronDown : ChevronUp" :size="13" />
          {{ collapsed ? '展开' : '收起' }}
        </button>
      </div>
    </div>

    <template v-if="!collapsed">
      <div v-if="!stages.length" class="small muted" style="padding-top:4px">
        还没有配置装修阶段，点右上角「套用默认 10 阶段模板」即可快速导入。
      </div>

      <template v-else>
        <div class="stage-scroll" @scroll="hoverInfo = null">
          <div class="stage-stagger-track">
            <div class="stage-stagger-line" :style="lineTrackStyle">
              <div class="stage-line-fill" :style="{ width: lineFillPct + '%' }" />
            </div>
            <button
              v-for="(s, idx) in stages"
              :key="s.key"
              type="button"
              class="stage-stagger-step"
              :class="[
                'is-' + stepState(idx),
                idx % 2 === 1 ? 'is-up' : 'is-down',
                { 'is-inspected': readonly && inspectedKey === s.key }
              ]"
              @click="onStepClick(s)"
              @mouseenter="onStepEnter($event, s, idx)"
              @mouseleave="onStepLeave"
            >
              <!-- 上半区：偶数步（2/4/6...）显示文字 -->
              <div class="stage-slot stage-slot-top">
                <template v-if="idx % 2 === 1">
                  <span class="stage-stagger-label">{{ s.name }}</span>
                  <span v-if="s.desc" class="stage-stagger-desc">{{ s.desc }}</span>
                  <span class="stage-stem" />
                </template>
              </div>

              <!-- 中心节点圆圈 -->
              <span class="stage-node">
                <Check v-if="stepState(idx) === 'done'" :size="12" />
                <span v-else class="num">{{ idx + 1 }}</span>
              </span>

              <!-- 下半区：奇数步（1/3/5...）显示文字 -->
              <div class="stage-slot stage-slot-bottom">
                <template v-if="idx % 2 === 0">
                  <span class="stage-stem" />
                  <span class="stage-stagger-label">{{ s.name }}</span>
                  <span v-if="s.desc" class="stage-stagger-desc">{{ s.desc }}</span>
                </template>
              </div>
            </button>
          </div>
        </div>

        <!-- 当前阶段 / 点击选中阶段的完整备注条 -->
        <div v-if="inspectedStage && (inspectedStage.desc || hasAnyDesc)" class="stage-note-callout">
          <FileText :size="13" style="color:var(--primary); flex-shrink:0; margin-top:1px" />
          <div style="min-width:0; flex:1; line-height:1.45">
            <strong style="color:var(--primary)">
              第 {{ inspectedIdx + 1 }} 步 · {{ inspectedStage.name }}
            </strong>
            <span v-if="inspectedIdx === curIdx" class="badge badge-blue" style="margin-left:6px; font-size:10px; padding:1px 6px">当前阶段</span>
            <span v-else-if="inspectedIdx < curIdx" class="badge badge-green" style="margin-left:6px; font-size:10px; padding:1px 6px">已完成</span>
            <span class="muted" style="margin-left:8px">{{ inspectedStage.desc || '暂无备注说明' }}</span>
          </div>
          <span class="small muted stage-note-hint" style="font-size:11px; flex-shrink:0; white-space:nowrap">
            {{ readonly ? '悬停/点击查看完整备注' : '悬停看备注 · 点击切换阶段' }}
          </span>
        </div>
      </template>
    </template>

    <!-- 悬停完整备注浮层（Teleport 至 body 避免被容器裁切） -->
    <Teleport to="body">
      <div
        v-if="hoverInfo"
        class="stage-hover-tip"
        :class="'is-' + hoverInfo.placement"
        :style="{ left: hoverInfo.x + 'px', top: hoverInfo.y + 'px' }"
      >
        <div style="display:flex; align-items:center; gap:6px; margin-bottom:4px">
          <strong style="font-size:12.5px; color:#fff">
            {{ hoverInfo.idx + 1 }}. {{ hoverInfo.stage.name }}
          </strong>
          <span
            class="stage-tip-badge"
            :class="'is-' + hoverInfo.state"
          >{{ stateLabel(hoverInfo.state) }}</span>
        </div>
        <div style="font-size:11.5px; color:#e2e8f0; line-height:1.5; white-space:normal; word-break:break-word">
          {{ hoverInfo.stage.desc || '暂无备注说明' }}
        </div>
      </div>
    </Teleport>
  </div>
</template>
