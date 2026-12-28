<script setup>
import { AlertTriangle, HelpCircle } from 'lucide-vue-next'
import { confirmState, resolveConfirm } from '../confirm.js'
</script>

<template>
  <div v-if="confirmState.visible" class="modal-mask" style="z-index: 400" @click.self="resolveConfirm(false)">
    <div class="modal-box" style="max-width: 400px; border-radius: 14px">
      <div class="modal-body" style="padding: 22px 22px 16px; display:flex; gap:12px; align-items:flex-start">
        <div
          style="width:36px; height:36px; border-radius:10px; flex-shrink:0; display:flex; align-items:center; justify-content:center"
          :style="confirmState.danger
            ? 'background:var(--danger-soft); color:var(--danger)'
            : 'background:var(--primary-soft); color:var(--primary)'"
        >
          <AlertTriangle v-if="confirmState.danger" :size="18" />
          <HelpCircle v-else :size="18" />
        </div>
        <div style="flex:1">
          <div style="font-size:15px; font-weight:700; color:var(--text); margin-bottom:4px">{{ confirmState.title }}</div>
          <div style="font-size:13px; color:var(--text-muted); line-height:1.5">{{ confirmState.message }}</div>
        </div>
      </div>
      <div class="modal-foot" style="background:#fff; border-top:1px solid var(--border); padding:10px 18px">
        <button class="btn btn-sm" @click="resolveConfirm(false)">{{ confirmState.cancelText }}</button>
        <button
          class="btn btn-sm"
          :class="confirmState.danger ? 'btn-danger' : 'btn-primary'"
          :style="confirmState.danger ? 'background:var(--danger); color:#fff; border-color:var(--danger)' : ''"
          @click="resolveConfirm(true)"
        >
          {{ confirmState.confirmText }}
        </button>
      </div>
    </div>
  </div>
</template>
