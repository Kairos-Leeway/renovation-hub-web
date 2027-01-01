<script setup>
import { computed } from 'vue'
import { Check, Milestone, Settings2, RotateCcw } from 'lucide-vue-next'
import { resolveCurrentStageIndex } from '../stages.js'

const props = defineProps({
  stages: { type: Array, default: () => [] },
  currentStage: { type: String, default: '' },
  readonly: { type: Boolean, default: false },
  compact: { type: Boolean, default: false }
})
const emit = defineEmits(['select', 'configure', 'apply-default'])

const curIdx = computed(() => resolveCurrentStageIndex(props.stages, props.currentStage))
const activeStage = computed(() => curIdx.value >= 0 ? props.stages[curIdx.value] : null)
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
  if (props.readonly) return
  emit('select', stage)
}
</script>

<template>
  <!-- 紧凑只读条（用于分享预览页） -->
  <div v-if="compact && stages.length" class="card stage-compact-bar">
    <div class="stage-compact-head">
      <Milestone :size="14" style="color:var(--primary); flex-shrink:0" />
      <span class="small muted">装修进度：</span>
      <span v-if="activeStage" class="badge badge-blue">
        {{ activeStage.name }}（{{ curIdx + 1 }}/{{ stages.length }}）
      </span>
      <span v-else class="badge badge-slate">未开始</span>
    </div>
    <div class="stage-compact-steps">
      <template v-for="(s, idx) in stages" :key="s.key">
        <span
          class="stage-chip"
          :class="'is-' + stepState(idx)"
          :title="s.desc || s.name"
        >
          <span class="stage-chip-dot">
            <Check v-if="stepState(idx) === 'done'" :size="10" />
            <span v-else>{{ idx + 1 }}</span>
          </span>
          <span>{{ s.name }}</span>
        </span>
      </template>
    </div>
  </div>

  <!-- 总览页完整步骤条 -->
  <div v-else-if="!compact" class="card stage-card">
    <div class="stage-card-head">
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-width:0">
        <Milestone :size="16" style="color:var(--primary); flex-shrink:0" />
        <strong style="font-size:14px; color:var(--primary)">当前装修阶段</strong>
        <template v-if="stages.length">
          <span v-if="activeStage" class="stage-active-pill">
            第 {{ curIdx + 1 }}/{{ stages.length }} 步 · {{ activeStage.name }}
          </span>
          <span v-else class="badge badge-slate">尚未开始（点击下方步骤选择）</span>
          <span v-if="activeStage?.desc" class="small muted stage-active-desc">{{ activeStage.desc }}</span>
        </template>
      </div>
      <div v-if="!readonly" style="display:flex; gap:6px; align-items:center; flex-shrink:0">
        <span v-if="stages.length" class="small num muted" style="font-weight:600">{{ pct }}%</span>
        <button v-if="!stages.length" type="button" class="btn btn-sm btn-primary" @click="$emit('apply-default')">
          <RotateCcw :size="13" /> 套用默认 10 阶段模板
        </button>
        <button type="button" class="btn btn-sm" @click="$emit('configure')">
          <Settings2 :size="13" /> {{ stages.length ? '配置阶段' : '自定义阶段' }}
        </button>
      </div>
    </div>

    <div v-if="!stages.length" class="small muted" style="padding-top:4px">
      还没有配置装修阶段，点右上角「套用默认 10 阶段模板」即可快速导入（量房设计 → 签约报备 → 拆改砌墙 → 水电改造 → 防水泥瓦 → 木作吊顶 → 油漆涂料 → 主材安装 → 家电软装 → 验收通风）。
    </div>

    <div v-else class="stage-scroll">
      <div class="stage-track">
        <div class="stage-line">
          <div class="stage-line-fill" :style="{ width: lineFillPct + '%' }" />
        </div>
        <button
          v-for="(s, idx) in stages"
          :key="s.key"
          type="button"
          class="stage-step"
          :class="['is-' + stepState(idx), { 'is-clickable': !readonly }]"
          :title="readonly ? (s.desc || s.name) : `${s.desc ? s.desc + ' — ' : ''}点击切换为当前阶段`"
          @click="onStepClick(s)"
        >
          <span class="stage-node">
            <Check v-if="stepState(idx) === 'done'" :size="12" />
            <span v-else class="num">{{ idx + 1 }}</span>
          </span>
          <span class="stage-label">{{ s.name }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
