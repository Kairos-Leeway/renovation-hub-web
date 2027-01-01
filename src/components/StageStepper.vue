<script setup>
import { ref, computed } from 'vue'
import { Check, Milestone, Settings2, RotateCcw, ChevronDown, ChevronUp, FileText } from 'lucide-vue-next'
import { resolveCurrentStageIndex } from '../stages.js'

const props = defineProps({
  stages: { type: Array, default: () => [] },
  currentStage: { type: String, default: '' },
  readonly: { type: Boolean, default: false },
  compact: { type: Boolean, default: false }
})
const emit = defineEmits(['select', 'configure', 'apply-default'])

const collapsed = ref(false)
const inspectedKey = ref('')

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

function onStepClick(stage) {
  if (props.readonly) {
    inspectedKey.value = inspectedKey.value === stage.key ? '' : stage.key
    return
  }
  emit('select', stage)
}

const hasAnyDesc = computed(() => props.stages.some(s => s.desc && String(s.desc).trim()))
</script>

<template>
  <!-- 完整时间轴步骤条（甲方与施工方统一视觉，完整展示各阶段备注） -->
  <div v-if="stages.length || !readonly" class="card stage-card" :class="{ 'is-collapsed': collapsed }">
    <div class="stage-card-head" :style="collapsed ? 'margin-bottom:0' : ''">
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-width:0; flex:1">
        <Milestone :size="16" style="color:var(--primary); flex-shrink:0" />
        <strong style="font-size:14px; color:var(--primary)">{{ readonly ? '装修进度' : '当前装修阶段' }}</strong>
        <template v-if="stages.length">
          <span v-if="activeStage" class="stage-active-pill">
            第 {{ curIdx + 1 }}/{{ stages.length }} 步 · {{ activeStage.name }}
          </span>
          <span v-else class="badge badge-slate">{{ readonly ? '尚未开始' : '尚未开始（点击下方步骤选择）' }}</span>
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
          @click="collapsed = !collapsed"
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
        <div class="stage-scroll">
          <div class="stage-track">
            <div class="stage-line">
              <div class="stage-line-fill" :style="{ width: lineFillPct + '%' }" />
            </div>
            <button
              v-for="(s, idx) in stages"
              :key="s.key"
              type="button"
              class="stage-step is-clickable"
              :class="['is-' + stepState(idx), { 'is-inspected': readonly && inspectedKey === s.key }]"
              :title="readonly ? (s.desc || s.name) + '（点击查看完整备注）' : `${s.desc ? s.desc + ' — ' : ''}点击切换为当前阶段`"
              @click="onStepClick(s)"
            >
              <span class="stage-node">
                <Check v-if="stepState(idx) === 'done'" :size="12" />
                <span v-else class="num">{{ idx + 1 }}</span>
              </span>
              <span class="stage-label">{{ s.name }}</span>
              <span v-if="s.desc" class="stage-node-desc">{{ s.desc }}</span>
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
          <span v-if="readonly" class="small muted" style="font-size:11px; flex-shrink:0; white-space:nowrap">
            点击任意步骤查看备注
          </span>
        </div>
      </template>
    </template>
  </div>
</template>
