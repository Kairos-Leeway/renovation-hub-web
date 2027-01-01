<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { Palette, Check } from 'lucide-vue-next'
import { THEMES, getSavedTheme, applyTheme } from '../themes.js'

const open = ref(false)
const activeId = ref(getSavedTheme())
const rootEl = ref(null)

function pick(id) {
  activeId.value = applyTheme(id)
  open.value = false
}

function onDocClick(e) {
  if (!open.value) return
  if (rootEl.value && !rootEl.value.contains(e.target)) {
    open.value = false
  }
}

onMounted(() => {
  activeId.value = applyTheme(getSavedTheme())
  document.addEventListener('click', onDocClick)
})
onUnmounted(() => {
  document.removeEventListener('click', onDocClick)
})
</script>

<template>
  <div ref="rootEl" style="position:relative; flex-shrink:0">
    <button
      type="button"
      class="dock-icon-btn"
      title="切换界面主题"
      @click.stop="open = !open"
    >
      <Palette :size="15" />
    </button>

    <div v-if="open" class="dock-popover theme-popover" style="right:0; width:228px; padding:8px" @click.stop>
      <div style="font-size:11.5px; font-weight:700; padding:3px 6px 6px; color:var(--text-muted); display:flex; align-items:center; justify-content:space-between">
        <span>选择界面主题</span>
        <span style="font-weight:400; opacity:0.8">自动记住</span>
      </div>
      <div style="display:flex; flex-direction:column; gap:3px">
        <button
          v-for="t in THEMES"
          :key="t.id"
          type="button"
          class="dock-pop-item theme-opt-row"
          :class="{ active: activeId === t.id }"
          @click="pick(t.id)"
        >
          <span class="theme-swatch-group">
            <span
              v-for="(c, i) in t.swatches"
              :key="i"
              class="theme-swatch-dot"
              :style="{ background: c }"
            />
          </span>
          <span style="flex:1; min-width:0; display:flex; flex-direction:column; line-height:1.25">
            <strong style="font-size:12.5px">{{ t.name }}</strong>
            <span style="font-size:10.5px; opacity:0.72">{{ t.desc }}</span>
          </span>
          <Check v-if="activeId === t.id" :size="14" style="color:var(--primary); flex-shrink:0" />
        </button>
      </div>
    </div>
  </div>
</template>
