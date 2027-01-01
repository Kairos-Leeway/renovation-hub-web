<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { X, Plus, Trash2, ArrowUp, ArrowDown, Copy, RotateCcw, CheckCircle2, Milestone, GripVertical } from 'lucide-vue-next'
import { api } from '../api.js'
import { askConfirm } from '../confirm.js'
import { DEFAULT_STAGES, cloneDefaultStages, parseStages, formatStagesTemplateText } from '../stages.js'

const props = defineProps({
  visible: Boolean,
  house: { type: Object, default: null }
})
const emit = defineEmits(['close', 'saved', 'notify'])

const stages = ref([])
const currentStage = ref('')
const newName = ref('')
const newDesc = ref('')
const saving = ref(false)
const listWrapRef = ref(null)
const modalBodyRef = ref(null)

// 拖拽排序状态（基于 Pointer Events，同时兼容 PC 鼠标与手机触控）
const dragIdx = ref(-1)
const dropIdx = ref(-1)
const dropPos = ref('after')

function onHandlePointerDown(idx, e) {
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return
  e.preventDefault()
  dragIdx.value = idx
  dropIdx.value = idx
  dropPos.value = 'after'
  window.addEventListener('pointermove', onWindowPointerMove, { passive: false })
  window.addEventListener('pointerup', onWindowPointerUp)
  window.addEventListener('pointercancel', onWindowPointerCancel)
}

function onWindowPointerMove(e) {
  if (dragIdx.value < 0) return
  e.preventDefault()
  const y = e.clientY

  // 接近弹窗滚动区边缘时自动滚动
  const bodyEl = modalBodyRef.value
  if (bodyEl) {
    const br = bodyEl.getBoundingClientRect()
    if (y < br.top + 36) bodyEl.scrollTop -= 12
    else if (y > br.bottom - 36) bodyEl.scrollTop += 12
  }

  const wrap = listWrapRef.value
  if (!wrap) return
  const rows = Array.from(wrap.querySelectorAll('.stage-edit-row'))
  if (!rows.length) return

  let matchedIdx = rows.length - 1
  let matchedPos = 'after'
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i].getBoundingClientRect()
    const mid = r.top + r.height / 2
    if (y < mid) {
      matchedIdx = i
      matchedPos = 'before'
      break
    }
    if (y <= r.bottom) {
      matchedIdx = i
      matchedPos = 'after'
      break
    }
  }
  dropIdx.value = matchedIdx
  dropPos.value = matchedPos
}

function finishDrag(commit) {
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerCancel)
  const from = dragIdx.value
  const to = dropIdx.value
  const pos = dropPos.value
  dragIdx.value = -1
  dropIdx.value = -1
  if (!commit || from < 0 || to < 0) return
  let insertAt = pos === 'before' ? to : to + 1
  if (insertAt > from) insertAt -= 1
  if (insertAt !== from && insertAt >= 0 && insertAt < stages.value.length) {
    const arr = [...stages.value]
    const [item] = arr.splice(from, 1)
    arr.splice(insertAt, 0, item)
    stages.value = arr
  }
}

function onWindowPointerUp() {
  finishDrag(true)
}

function onWindowPointerCancel() {
  finishDrag(false)
}

onBeforeUnmount(() => finishDrag(false))

watch(
  () => props.visible,
  (val) => {
    if (val) {
      const parsed = parseStages(props.house?.stagesJson)
      stages.value = parsed.map(s => ({ ...s }))
      currentStage.value = props.house?.currentStage || ''
      newName.value = ''
      newDesc.value = ''
    }
  }
)

const currentIdx = computed(() =>
  stages.value.findIndex(s => s.key === currentStage.value || s.name === currentStage.value)
)

function makeKey() {
  return 'stage_' + Math.random().toString(36).slice(2, 8)
}

function addStage() {
  const name = newName.value.trim()
  if (!name) {
    emit('notify', '请输入阶段名称', 'error')
    return
  }
  const key = makeKey()
  stages.value.push({ key, name, desc: newDesc.value.trim() })
  if (!currentStage.value) currentStage.value = key
  newName.value = ''
  newDesc.value = ''
}

function moveStage(idx, delta) {
  const target = idx + delta
  if (target < 0 || target >= stages.value.length) return
  const arr = [...stages.value]
  const [item] = arr.splice(idx, 1)
  arr.splice(target, 0, item)
  stages.value = arr
}

function removeStage(idx) {
  const removed = stages.value[idx]
  stages.value.splice(idx, 1)
  if (removed && (currentStage.value === removed.key || currentStage.value === removed.name)) {
    currentStage.value = stages.value[0]?.key || ''
  }
}

async function applyDefaultTemplate() {
  if (stages.value.length > 0) {
    const ok = await askConfirm(
      `确定用默认 ${DEFAULT_STAGES.length} 阶段模板替换当前列表吗？保存后才会写入数据库。`,
      { title: '套用默认装修阶段模板', confirmText: '套用模板' }
    )
    if (!ok) return
  }
  stages.value = cloneDefaultStages()
  if (!stages.value.some(s => s.key === currentStage.value)) {
    currentStage.value = stages.value[0].key
  }
  emit('notify', `已载入默认 ${stages.value.length} 阶段模板，可继续增删调整后保存`, 'info')
}

async function copyTemplateText() {
  const list = stages.value.length ? stages.value : DEFAULT_STAGES
  const text = formatStagesTemplateText(list)
  try {
    await navigator.clipboard.writeText(text)
    emit('notify', '已复制装修阶段模板文本到剪贴板', 'success')
  } catch {
    emit('notify', '复制失败，请手动复制', 'error')
  }
}

async function save() {
  if (!props.house?.id) return
  const cleaned = stages.value
    .map(s => ({ key: s.key || makeKey(), name: String(s.name || '').trim(), desc: String(s.desc || '').trim() }))
    .filter(s => s.name)
  saving.value = true
  try {
    const updated = await api.updateHouseStages(props.house.id, {
      stages: cleaned,
      currentStage: currentStage.value || null
    })
    emit('notify', '装修阶段配置已保存', 'success')
    emit('saved', updated)
    emit('close')
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="modal-mask" @click.self="$emit('close')">
      <div class="modal-box" style="max-width: 760px">
        <div class="modal-head">
          <h3 style="display:flex; align-items:center; gap:6px">
            <Milestone :size="18" /> 装修阶段配置 · {{ house?.name || '' }}
          </h3>
          <button class="btn btn-sm btn-icon" @click="$emit('close')"><X :size="16" /></button>
        </div>

        <div ref="modalBodyRef" class="modal-body" style="max-height: 70vh; overflow-y: auto">
          <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:12px">
            <p class="small muted" style="margin:0">
              可自由增删阶段、<strong>拖拽左侧手柄</strong>调整顺序，并点击圆点标记<strong>当前所处阶段</strong>。保存后会在总览页、顶栏与只读分享页同步展示。
            </p>
            <div style="display:flex; gap:6px; flex-wrap:wrap">
              <button type="button" class="btn btn-sm btn-primary" @click="applyDefaultTemplate">
                <RotateCcw :size="13" /> 套用默认 10 阶段模板
              </button>
              <button type="button" class="btn btn-sm" @click="copyTemplateText">
                <Copy :size="13" /> 复制模板文本
              </button>
            </div>
          </div>

          <!-- 默认模板参考速览（当列表为空时直观展示，可直接一键复制） -->
          <div v-if="!stages.length" class="card card-pad" style="margin-bottom:12px; background:var(--surface-alt); border-style:dashed">
            <div class="small bold" style="margin-bottom:6px; color:var(--primary)">标准家庭装修阶段参考顺序（点上方「套用默认 10 阶段模板」一键填入）：</div>
            <div style="display:flex; flex-wrap:wrap; gap:6px">
              <span v-for="(s, idx) in DEFAULT_STAGES" :key="s.key" class="badge badge-slate">
                {{ idx + 1 }}. {{ s.name }}
              </span>
            </div>
          </div>

          <!-- 阶段列表（支持拖拽排序） -->
          <div v-else ref="listWrapRef" class="stage-drag-list" :class="{ 'is-sorting': dragIdx >= 0 }">
            <div
              v-for="(s, idx) in stages"
              :key="s.key"
              class="stage-edit-row"
              :class="{
                'is-current': currentIdx === idx,
                'is-dragging': dragIdx === idx,
                'drop-before': dragIdx >= 0 && dragIdx !== idx && dropIdx === idx && dropPos === 'before',
                'drop-after': dragIdx >= 0 && dragIdx !== idx && dropIdx === idx && dropPos === 'after'
              }"
            >
              <button
                type="button"
                class="stage-drag-handle"
                title="按住拖动调整顺序"
                aria-label="拖动调整顺序"
                @pointerdown="onHandlePointerDown(idx, $event)"
              >
                <GripVertical :size="15" />
              </button>

              <button
                type="button"
                class="stage-cur-btn"
                :class="{ active: currentIdx === idx }"
                :title="currentIdx === idx ? '当前阶段' : '设为当前阶段'"
                @click="currentStage = s.key"
              >
                <CheckCircle2 v-if="currentIdx === idx" :size="15" />
                <span v-else class="num">{{ idx + 1 }}</span>
              </button>

              <input
                v-model="s.name"
                placeholder="阶段名称"
                class="stage-name-input"
              />
              <input
                v-model="s.desc"
                placeholder="说明/关键节点（选填）"
                class="stage-desc-input"
              />

              <span v-if="currentIdx === idx" class="badge badge-blue" style="flex-shrink:0">当前</span>

              <div style="display:flex; gap:3px; flex-shrink:0">
                <button type="button" class="btn btn-sm btn-icon" :disabled="idx === 0" title="上移" @click="moveStage(idx, -1)">
                  <ArrowUp :size="13" />
                </button>
                <button type="button" class="btn btn-sm btn-icon" :disabled="idx === stages.length - 1" title="下移" @click="moveStage(idx, 1)">
                  <ArrowDown :size="13" />
                </button>
                <button type="button" class="btn btn-sm btn-icon btn-danger" title="删除" @click="removeStage(idx)">
                  <Trash2 :size="13" />
                </button>
              </div>
            </div>
          </div>

          <!-- 新增自定义阶段 -->
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; background:var(--surface-alt); padding:10px; border-radius:10px; border:1px solid var(--border)">
            <input
              v-model="newName"
              placeholder="新增阶段名，如：全屋定制复尺"
              style="width:190px; padding:7px 10px; border:1px solid var(--input-border); border-radius:7px; font-size:13px"
              @keyup.enter="addStage"
            />
            <input
              v-model="newDesc"
              placeholder="说明（选填）"
              style="flex:1; min-width:180px; padding:7px 10px; border:1px solid var(--input-border); border-radius:7px; font-size:13px"
              @keyup.enter="addStage"
            />
            <button type="button" class="btn btn-primary btn-sm" @click="addStage">
              <Plus :size="14" /> 添加阶段
            </button>
          </div>
          <div v-if="stages.length" style="margin-top:8px; display:flex; justify-content:space-between; align-items:center">
            <span class="small muted">共 {{ stages.length }} 个阶段 · {{ currentIdx >= 0 ? `当前：第 ${currentIdx + 1} 步「${stages[currentIdx].name}」` : '未选择当前阶段' }}</span>
            <button v-if="currentStage" type="button" class="btn btn-sm" style="padding:2px 8px; font-size:11.5px" @click="currentStage = ''">设为未开始</button>
          </div>
        </div>

        <div class="modal-foot">
          <button class="btn" @click="$emit('close')">取消</button>
          <button class="btn btn-primary" :disabled="saving" @click="save">
            {{ saving ? '保存中...' : '保存阶段配置' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
