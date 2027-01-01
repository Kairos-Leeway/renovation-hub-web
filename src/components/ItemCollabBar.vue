<script setup>
import { computed } from 'vue'
import { Check, Eye, Lock, Undo2, Send, ShieldCheck, XCircle, Clock } from 'lucide-vue-next'

const DEFAULT_STATUSES = [
  { key: 'SEEN', label: '已查看', color: 'slate' },
  { key: 'CONFIRMED', label: '已确认', color: 'blue' },
  { key: 'DONE', label: '已实施', color: 'teal' },
  { key: 'ACCEPTED', label: '已验收', color: 'green' }
]

const props = defineProps({
  item: { type: Object, required: true },
  mode: { type: String, default: 'share' }, // 'owner' | 'share'
  ackStatuses: { type: Array, default: () => [] },
  compact: { type: Boolean, default: false },
  pendingKey: { type: String, default: '' }
})

const emit = defineEmits(['toggle', 'clear', 'request-accept', 'cancel-accept', 'approve-accept', 'reject-accept'])

const defs = computed(() => (props.ackStatuses && props.ackStatuses.length ? props.ackStatuses : DEFAULT_STATUSES))
const collabMap = computed(() => props.item?.collabStatuses || {})
const acceptState = computed(() => String(props.item?.acceptState || '').toUpperCase())
const isLocked = computed(() => acceptState.value === 'APPROVED')
const isPending = computed(() => acceptState.value === 'PENDING')
const isRejected = computed(() => acceptState.value === 'REJECTED')
const isSeen = computed(() => Boolean(collabMap.value.SEEN))

const seenDef = computed(() => defs.value.find(d => d.key === 'SEEN') || { key: 'SEEN', label: '已查看', color: 'slate' })
const hasAcceptedDef = computed(() => defs.value.some(d => d.key === 'ACCEPTED'))
const toggleDefs = computed(() => defs.value.filter(d => d.key !== 'SEEN' && d.key !== 'ACCEPTED'))

const hasAnyClearable = computed(() => {
  if (isLocked.value) return false
  const hasCollab = Object.keys(collabMap.value).length > 0
  return hasCollab || isPending.value
})

function hasKey(key) {
  return Boolean(collabMap.value[key])
}
</script>

<template>
  <div class="collab-bar-wrap" :class="{ 'is-compact': compact }" @click.stop>
    <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center; flex:1; min-width:0">
      <!-- 1. 自动「已查看」只读徽章（点击卡片弹窗自动记录，无需手动点按钮） -->
      <span
        class="seen-pill"
        :class="{ 'is-seen': isSeen }"
        :style="compact ? 'padding:1.5px 6px; font-size:10px' : ''"
        :title="isSeen ? `已于 ${String(collabMap.SEEN).replace('T', ' ').slice(0, 16)} 查看` : '打开卡片详情后将自动标记为已查看'"
      >
        <Eye :size="compact ? 10 : 11" />
        <span>{{ isSeen ? seenDef.label : '未查看' }}</span>
      </span>

      <!-- 2. 可同步多选的状态按钮（已确认=蓝，已实施=青，自定义状态保留各自色系） -->
      <button
        v-for="st in toggleDefs"
        :key="st.key"
        type="button"
        class="ack-tag-btn"
        :class="[
          'ack-c-' + (st.color || 'blue'),
          { 'is-active': hasKey(st.key), 'is-xs': compact }
        ]"
        :disabled="isLocked || pendingKey === `${item.id}:${st.key}`"
        :title="isLocked ? '已验收通过并锁定，无法修改' : (hasKey(st.key) ? `已标记「${st.label}」，点击取消` : `点击标记「${st.label}」`)"
        @click="emit('toggle', item, st.key, !hasKey(st.key))"
      >
        <Check v-if="hasKey(st.key)" :size="compact ? 10 : 11" />
        <span>{{ st.label }}</span>
      </button>

      <!-- 3. 最终验收流程（申请 -> 甲方通过/不通过 -> 通过后全局锁定） -->
      <template v-if="hasAcceptedDef || acceptState">
        <span
          v-if="isLocked"
          class="accept-lock-pill"
          :style="compact ? 'padding:1.5px 7px; font-size:10px' : ''"
          :title="item.acceptUpdatedBy ? `${item.acceptUpdatedBy} 已验收通过并锁定` : '已验收通过并锁定，任何人都无法修改状态'"
        >
          <Lock :size="compact ? 10 : 11" /> 已验收通过
        </span>

        <template v-else-if="isPending">
          <span
            class="accept-pending-pill"
            :style="compact ? 'padding:1.5px 7px; font-size:10px' : ''"
            :title="item.acceptNote || '施工方已提交验收申请，等待甲方审核'"
          >
            <Clock :size="compact ? 10 : 11" /> {{ mode === 'owner' ? '待验收审批' : '验收审批中' }}
          </span>
          <template v-if="mode === 'owner'">
            <button
              type="button"
              class="ack-tag-btn ack-c-green is-active"
              :class="{ 'is-xs': compact }"
              :disabled="pendingKey === `${item.id}:APPROVE`"
              @click="emit('approve-accept', item)"
            >
              <ShieldCheck :size="compact ? 10 : 11" /> 通过
            </button>
            <button
              type="button"
              class="ack-tag-btn ack-c-rose"
              :class="{ 'is-xs': compact }"
              :disabled="pendingKey === `${item.id}:REJECT`"
              @click="emit('reject-accept', item)"
            >
              <XCircle :size="compact ? 10 : 11" /> 不通过
            </button>
          </template>
          <template v-else>
            <button
              type="button"
              class="ack-tag-btn ack-c-amber"
              :class="{ 'is-xs': compact }"
              title="补充/修改验收单据或批量上传验收照片"
              @click="emit('request-accept', item)"
            >
              单据/照片<template v-if="item.acceptFiles?.length"> ({{ item.acceptFiles.length }})</template>
            </button>
            <button
              type="button"
              class="ack-undo-btn"
              :disabled="pendingKey === `${item.id}:ACCEPTED`"
              @click="emit('cancel-accept', item)"
            >
              撤回
            </button>
          </template>
        </template>

        <template v-else-if="isRejected">
          <span
            class="accept-rejected-pill"
            :style="compact ? 'padding:1.5px 7px; font-size:10px' : ''"
            :title="item.acceptNote || '验收未通过'"
          >
            <XCircle :size="compact ? 10 : 11" /> 验收未通过
          </span>
          <button
            v-if="mode === 'share'"
            type="button"
            class="ack-tag-btn ack-c-amber"
            :class="{ 'is-xs': compact }"
            :disabled="pendingKey === `${item.id}:ACCEPTED`"
            @click="emit('request-accept', item)"
          >
            <Send :size="compact ? 10 : 11" /> 重新申请验收
          </button>
          <button
            v-else
            type="button"
            class="ack-tag-btn ack-c-green"
            :class="{ 'is-xs': compact }"
            :disabled="pendingKey === `${item.id}:APPROVE`"
            @click="emit('approve-accept', item)"
          >
            <ShieldCheck :size="compact ? 10 : 11" /> 通过验收
          </button>
        </template>

        <template v-else>
          <button
            v-if="mode === 'share'"
            type="button"
            class="ack-tag-btn ack-c-amber"
            :class="{ 'is-xs': compact }"
            :disabled="pendingKey === `${item.id}:ACCEPTED`"
            title="提交验收申请，需甲方审批通过后正式锁定"
            @click="emit('request-accept', item)"
          >
            <Send :size="compact ? 10 : 11" /> 申请验收
          </button>
          <button
            v-else
            type="button"
            class="ack-tag-btn ack-c-green"
            :class="{ 'is-xs': compact }"
            :disabled="pendingKey === `${item.id}:APPROVE`"
            title="甲方可直接验收通过并锁定该事项状态"
            @click="emit('approve-accept', item)"
          >
            <ShieldCheck :size="compact ? 10 : 11" /> 通过验收
          </button>
        </template>
      </template>
    </div>

    <button
      v-if="hasAnyClearable"
      type="button"
      class="ack-undo-btn"
      :disabled="Boolean(pendingKey)"
      title="清空该项协作状态标记"
      @click="emit('clear', item)"
    >
      <Undo2 :size="11" /> 清空
    </button>

    <div
      v-if="isRejected && item.acceptNote && !compact"
      style="width:100%; font-size:11px; color:#be123c; background:#fff1f2; border:1px solid #fecdd3; border-radius:6px; padding:4px 8px; margin-top:3px"
    >
      驳回原因：{{ item.acceptNote }}
    </div>
    <div
      v-else-if="isPending && item.acceptNote && !compact"
      style="width:100%; font-size:11px; color:#b45309; background:#fffbeb; border:1px solid #fde68a; border-radius:6px; padding:4px 8px; margin-top:3px"
    >
      验收申请说明：{{ item.acceptNote }}
    </div>
  </div>
</template>
