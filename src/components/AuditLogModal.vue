<script setup>
import { ref, watch } from 'vue'
import { X, ScrollText, Search, RefreshCw, User, Share2 } from 'lucide-vue-next'
import { api } from '../api.js'

const props = defineProps({
  visible: Boolean,
  houseId: Number,
  shareLinkId: { type: Number, default: null },
  shareTitle: { type: String, default: '' }
})
const emit = defineEmits(['close', 'notify'])

const logs = ref([])
const loading = ref(false)
const actorFilter = ref('ALL')
const keyword = ref('')

const ACTION_LABEL = {
  SHARE_AUTH: '授权进入',
  SHARE_AUTH_FAIL: '授权失败',
  ACK: '标记状态',
  UNACK: '取消标记',
  DOC_DOWNLOAD: '下载文档',
  ITEM_CREATE: '新增项目',
  ITEM_UPDATE: '修改项目',
  ITEM_DELETE: '删除项目',
  STAGE_UPDATE: '更新阶段',
  SHARE_CREATE: '新建分享',
  SHARE_UPDATE: '改分享权限',
  SHARE_DELETE: '删除分享'
}

function actionLabel(act) {
  return ACTION_LABEL[act] || act
}

function actionBadgeClass(act) {
  if (act === 'SHARE_AUTH_FAIL' || act === 'ITEM_DELETE' || act === 'SHARE_DELETE') return 'badge-amber'
  if (act === 'ACK' || act === 'ITEM_CREATE' || act === 'SHARE_CREATE') return 'badge-green'
  if (act === 'STAGE_UPDATE' || act === 'ITEM_UPDATE' || act === 'SHARE_UPDATE') return 'badge-blue'
  if (act === 'DOC_DOWNLOAD' || act === 'SHARE_AUTH') return 'badge-teal'
  return 'badge-slate'
}

async function loadLogs() {
  if (!props.houseId) return
  loading.value = true
  try {
    logs.value = await api.listAuditLogs({
      houseId: props.houseId,
      shareLinkId: props.shareLinkId || '',
      actorType: actorFilter.value,
      keyword: keyword.value.trim(),
      limit: 120
    })
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.visible, props.shareLinkId],
  ([vis]) => {
    if (vis) {
      actorFilter.value = props.shareLinkId ? 'VIEWER' : 'ALL'
      keyword.value = ''
      loadLogs()
    }
  }
)
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="modal-mask" style="z-index: 950" @click.self="$emit('close')">
      <div class="modal-box" style="max-width: 820px">
        <div class="modal-head">
          <h3 style="display:flex; align-items:center; gap:7px">
            <ScrollText :size="18" />
            <span>{{ shareTitle ? `操作日志 · ${shareTitle}` : '全员操作日志（甲方 + 分享访客）' }}</span>
          </h3>
          <button class="btn btn-sm btn-icon" @click="$emit('close')"><X :size="16" /></button>
        </div>

        <div class="modal-body" style="max-height: 72vh; overflow-y: auto">
          <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:12px">
            <div class="chips">
              <button type="button" class="chip" :class="{ active: actorFilter === 'ALL' }" @click="actorFilter = 'ALL'; loadLogs()">全部</button>
              <button type="button" class="chip" :class="{ active: actorFilter === 'OWNER' }" @click="actorFilter = 'OWNER'; loadLogs()">甲方操作</button>
              <button type="button" class="chip" :class="{ active: actorFilter === 'VIEWER' }" @click="actorFilter = 'VIEWER'; loadLogs()">分享方操作</button>
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap">
              <div class="search-box" style="min-width:190px; max-width:230px">
                <Search :size="14" class="search-icon" />
                <input v-model="keyword" placeholder="搜操作人 / 项目 / IP..." style="padding:5px 10px 5px 30px; font-size:12.5px" @keyup.enter="loadLogs" />
              </div>
              <button type="button" class="btn btn-sm" :disabled="loading" @click="loadLogs">
                <RefreshCw :size="13" :class="{ 'spin-icon': loading }" /> 刷新
              </button>
            </div>
          </div>

          <div v-if="loading && !logs.length" class="small muted" style="padding:28px; text-align:center">正在加载操作日志...</div>
          <div v-else-if="!logs.length" class="small muted" style="padding:36px; text-align:center; border:1px dashed var(--border-strong); border-radius:10px">
            暂无符合条件的操作记录
          </div>
          <div v-else style="display:flex; flex-direction:column; gap:7px">
            <div v-for="row in logs" :key="row.id" class="audit-row">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex:1; min-width:0">
                <span class="badge" :class="row.actorType === 'VIEWER' ? 'badge-teal' : 'badge-blue'" style="display:inline-flex; align-items:center; gap:3px">
                  <Share2 v-if="row.actorType === 'VIEWER'" :size="10" />
                  <User v-else :size="10" />
                  {{ row.actorType === 'VIEWER' ? '分享方' : '甲方' }}
                </span>
                <strong class="small" style="color:#0f172a">{{ row.actorName }}</strong>
                <span v-if="row.visitorIp" class="small muted num">({{ row.visitorIp }})</span>
                <span class="badge" :class="actionBadgeClass(row.action)">{{ actionLabel(row.action) }}</span>
                <span v-if="row.targetName" class="small bold" style="color:var(--primary)">{{ row.targetName }}</span>
                <span v-if="row.detail" class="small muted" style="word-break:break-word">{{ row.detail }}</span>
              </div>
              <span class="small muted num" style="white-space:nowrap; flex-shrink:0">
                {{ String(row.createdAt || '').replace('T', ' ').slice(5, 19) }}
              </span>
            </div>
          </div>
        </div>

        <div class="modal-foot">
          <span class="small muted" style="margin-right:auto">共显示 {{ logs.length }} 条（最近优先）</span>
          <button class="btn btn-primary" @click="$emit('close')">关闭</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
