<script setup>
import { computed } from 'vue'
import { fmtMoney } from '../api.js'

const props = defineProps({
  paid: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  remaining: { type: Number, default: 0 },
  pct: { type: Number, default: 0 }
})

const fillWidth = computed(() => `${Math.max(Math.min(props.pct, 100), 8)}%`)
</script>

<template>
  <button type="button" class="liquid-pill">
    <!-- 整体流动极光翡翠填充 + 右侧双层有机波浪前沿 -->
    <span class="liquid-fill" :style="{ width: fillWidth }">
      <span class="liquid-body">
        <span class="aurora-blob blob-a"></span>
        <span class="aurora-blob blob-b"></span>
      </span>
      <svg class="wave-edge wave-back" viewBox="0 0 20 100" preserveAspectRatio="none">
        <path
          d="M0 0 L10 0 C18 12.5 18 12.5 10 25 C2 37.5 2 37.5 10 50 C18 62.5 18 62.5 10 75 C2 87.5 2 87.5 10 100 L0 100 Z"
          fill="rgba(56, 189, 248, 0.34)"
        />
      </svg>
      <svg class="wave-edge wave-front" viewBox="0 0 20 100" preserveAspectRatio="none">
        <path
          d="M0 0 L8 0 C16 12.5 16 12.5 8 25 C0 37.5 0 37.5 8 50 C16 62.5 16 62.5 8 75 C0 87.5 0 87.5 8 100 L0 100 Z"
          fill="rgba(74, 222, 128, 0.48)"
        />
      </svg>
    </span>

    <!-- 两行轻盈排版：主行已付+百分比，微行总计与待付，不拥挤 -->
    <span class="liquid-content num">
      <span class="liquid-top">
        <span class="liquid-dot"></span>
        <span class="liquid-paid">¥{{ fmtMoney(paid) }}</span>
        <span class="liquid-pct">{{ pct.toFixed(1) }}%</span>
      </span>
      <span class="liquid-sub">
        总 ¥{{ fmtMoney(total) }} · 待 ¥{{ fmtMoney(remaining) }}
      </span>
    </span>
  </button>
</template>

<style scoped>
.liquid-pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  padding: 4px 12px;
  border-radius: 12px;
  border: 1px solid rgba(16, 185, 129, 0.28);
  background: rgba(255, 255, 255, 0.88);
  color: #182230;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 2px 8px -3px rgba(16, 185, 129, 0.14);
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
.liquid-pill:hover {
  border-color: rgba(16, 185, 129, 0.55);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 4px 12px -3px rgba(16, 185, 129, 0.22);
}
.liquid-fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 0;
  pointer-events: none;
  transition: width 0.5s cubic-bezier(0.22, 1, 0.36, 1);
}
.liquid-body {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: linear-gradient(
    90deg,
    rgba(16, 185, 129, 0.12) 0%,
    rgba(52, 211, 153, 0.18) 65%,
    rgba(56, 189, 248, 0.18) 100%
  );
}
.aurora-blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(8px);
  pointer-events: none;
}
.blob-a {
  width: 72%;
  height: 160%;
  left: -15%;
  top: -30%;
  background: rgba(52, 211, 153, 0.28);
  animation: blobOrbitA 6s linear infinite;
}
.blob-b {
  width: 68%;
  height: 150%;
  right: -10%;
  bottom: -40%;
  background: rgba(56, 189, 248, 0.24);
  animation: blobOrbitB 5.2s linear infinite;
}
@keyframes blobOrbitA {
  0%   { transform: translate3d(0%, 0%, 0) scale(1); opacity: 0.65; }
  25%  { transform: translate3d(38%, 10%, 0) scale(1.12); opacity: 0.88; }
  50%  { transform: translate3d(55%, -6%, 0) scale(0.96); opacity: 0.55; }
  75%  { transform: translate3d(18%, -12%, 0) scale(1.08); opacity: 0.8; }
  100% { transform: translate3d(0%, 0%, 0) scale(1); opacity: 0.65; }
}
@keyframes blobOrbitB {
  0%   { transform: translate3d(0%, 0%, 0) scale(1); opacity: 0.6; }
  25%  { transform: translate3d(-32%, -10%, 0) scale(1.14); opacity: 0.85; }
  50%  { transform: translate3d(-50%, 6%, 0) scale(0.95); opacity: 0.5; }
  75%  { transform: translate3d(-15%, 12%, 0) scale(1.08); opacity: 0.78; }
  100% { transform: translate3d(0%, 0%, 0) scale(1); opacity: 0.6; }
}
.wave-edge {
  position: absolute;
  top: -100%;
  right: -12px;
  width: 16px;
  height: 200%;
  display: block;
  filter: drop-shadow(0 0 6px rgba(110, 231, 183, 0.55));
}
.wave-back {
  animation: waveLoopBack 4.2s linear infinite;
}
.wave-front {
  right: -10px;
  animation: waveLoopFront 2.8s linear infinite;
}
@keyframes waveLoopFront {
  0% { transform: translate3d(0, 0%, 0); }
  100% { transform: translate3d(0, 50%, 0); }
}
@keyframes waveLoopBack {
  0% { transform: translate3d(0, 50%, 0); }
  100% { transform: translate3d(0, 0%, 0); }
}
.liquid-content {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  line-height: 1.15;
}
.liquid-top {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.liquid-paid {
  color: #047857;
  font-size: 13px;
  font-weight: 700;
}
.liquid-sub {
  font-size: 10px;
  color: #475569;
  letter-spacing: 0.01em;
}
.liquid-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 6px rgba(16, 185, 129, 0.65);
  animation: dotBreath 2.2s ease-in-out infinite;
}
@keyframes dotBreath {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.45; transform: scale(0.8); }
}
.liquid-pct {
  font-size: 10.5px;
  color: #047857;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid rgba(16, 185, 129, 0.28);
  padding: 0 5px;
  border-radius: 999px;
}
</style>
