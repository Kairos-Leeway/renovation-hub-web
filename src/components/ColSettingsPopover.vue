<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { SlidersHorizontal, RotateCcw } from 'lucide-vue-next'

const props = defineProps({
  columns: { type: Array, default: () => [] },
  hiddenKeys: { type: Array, default: () => [] }
})
const emit = defineEmits(['toggle', 'show-all', 'reset-widths'])

const open = ref(false)
const rootRef = ref(null)

function isVisible(key) {
  return !props.hiddenKeys.includes(key)
}

function onDocClick(e) {
  if (!open.value) return
  if (rootRef.value && !rootRef.value.contains(e.target)) {
    open.value = false
  }
}

onMounted(() => document.addEventListener('mousedown', onDocClick))
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocClick))
</script>

<template>
  <div ref="rootRef" style="position:relative; display:inline-flex; align-items:center; gap:4px; vertical-align:middle">
    <span>操作</span>
    <button
      type="button"
      class="btn btn-sm btn-icon"
      style="padding:3px 4px; border-color:transparent; background:transparent; color:var(--text-muted)"
      title="列显示设置"
      @click.stop="open = !open"
    >
      <SlidersHorizontal :size="13" />
    </button>

    <div
      v-if="open"
      style="position:absolute; top:calc(100% + 6px); right:0; width:210px; max-height:320px; background:#fff; border:1px solid var(--border); border-radius:10px; box-shadow:0 12px 30px -10px rgba(15,23,42,0.22); z-index:40; display:flex; flex-direction:column; text-align:left; font-weight:400"
      @click.stop
    >
      <div style="display:flex; align-items:center; justify-content:space-between; padding:8px 10px; border-bottom:1px solid var(--border); font-size:12px; color:#0f172a; font-weight:600">
        <span>显示列（{{ columns.length - hiddenKeys.length }}/{{ columns.length }}）</span>
        <button
          v-if="hiddenKeys.length"
          type="button"
          style="border:none; background:none; color:var(--primary); font-size:11.5px; cursor:pointer; padding:0"
          @click="$emit('show-all')"
        >
          全显
        </button>
      </div>
      <div style="overflow-y:auto; padding:6px 8px; display:flex; flex-direction:column; gap:2px">
        <label
          v-for="col in columns"
          :key="col.key"
          style="display:flex; align-items:center; gap:7px; padding:4px 6px; border-radius:6px; font-size:12px; color:#334155; cursor:pointer; user-select:none"
          @mouseenter="$event.currentTarget.style.background = '#f8fafc'"
          @mouseleave="$event.currentTarget.style.background = 'transparent'"
        >
          <input
            type="checkbox"
            :checked="isVisible(col.key)"
            style="margin:0; cursor:pointer"
            @change="$emit('toggle', col.key)"
          />
          <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap">{{ col.label }}</span>
        </label>
      </div>
      <div style="border-top:1px solid var(--border); padding:6px 8px; display:flex; justify-content:flex-end">
        <button
          type="button"
          class="btn btn-sm"
          style="font-size:11.5px; padding:3px 8px"
          @click="$emit('reset-widths')"
        >
          <RotateCcw :size="11" /> 重置列宽
        </button>
      </div>
    </div>
  </div>
</template>
