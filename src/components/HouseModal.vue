<script setup>
import { ref } from 'vue'
import { X, Plus, Trash2, Check, Home } from 'lucide-vue-next'
import { api } from '../api.js'
import { askConfirm } from '../confirm.js'

const props = defineProps({
  visible: Boolean,
  houses: { type: Array, default: () => [] },
  activeHouseId: Number
})
const emit = defineEmits(['close', 'changed', 'select', 'notify'])

const newName = ref('')
const newSub = ref('')
const editingId = ref(null)
const editingName = ref('')
const editingSub = ref('')

function startEdit(h) {
  editingId.value = h.id
  editingName.value = h.name
  editingSub.value = h.subtitle || ''
}

async function saveEdit(h) {
  if (!editingName.value.trim()) {
    emit('notify', '房子名称不能为空', 'error')
    return
  }
  try {
    await api.updateHouse(h.id, {
      name: editingName.value.trim(),
      subtitle: editingSub.value.trim(),
      sortOrder: h.sortOrder
    })
    editingId.value = null
    emit('notify', '房产信息已更新', 'success')
    emit('changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function addHouse() {
  if (!newName.value.trim()) {
    emit('notify', '请输入新房子名称', 'error')
    return
  }
  try {
    const created = await api.createHouse({
      name: newName.value.trim(),
      subtitle: newSub.value.trim() || '装修预算 · 参数 · AI 助手',
      sortOrder: (props.houses.length + 1) * 10
    })
    newName.value = ''
    newSub.value = ''
    emit('notify', `已新建房产「${created.name}」并初始化默认菜单`, 'success')
    emit('changed', created.id)
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function removeHouse(h) {
  if (!(await askConfirm(`确定删除房产「${h.name}」吗？（下有项目时会自动拦截）`, { title: '删除房产', danger: true, confirmText: '删除' }))) return
  try {
    await api.deleteHouse(h.id)
    emit('notify', '已删除房产', 'success')
    emit('changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}
</script>

<template>
  <div v-if="visible" class="modal-mask" @click.self="$emit('close')">
    <div class="modal-box" style="max-width: 560px">
      <div class="modal-head">
        <h3><Home :size="16" style="vertical-align:middle; margin-right:6px" />管理多套房产</h3>
        <button class="btn btn-sm btn-icon" @click="$emit('close')"><X :size="16" /></button>
      </div>
      <div class="modal-body">
        <p class="small muted" style="margin:0 0 12px">
          每套房子的数据（合同、增项、自定义左侧菜单、子分类、家电与参数图）完全独立隔离，左上角下拉即可一键切换。
        </p>

        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px; background:var(--surface-alt); padding:10px; border-radius:8px; border:1px solid var(--border)">
          <input
            v-model="newName"
            placeholder="新房子名称，如 汤逊湖 2 栋 1102"
            style="flex:1; min-width:160px; padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-family:inherit; font-size:13px"
            @keyup.enter="addHouse"
          />
          <input
            v-model="newSub"
            placeholder="备注（如 120㎡ 简欧）"
            style="width:140px; padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-family:inherit; font-size:13px"
            @keyup.enter="addHouse"
          />
          <button class="btn btn-primary btn-sm" @click="addHouse"><Plus :size="14" /> 新增</button>
        </div>

        <div style="display:flex; flex-direction:column; gap:8px">
          <div
            v-for="h in houses"
            :key="h.id"
            style="display:flex; align-items:center; gap:8px; padding:9px 10px; border:1px solid var(--border); border-radius:8px; background:#fff"
          >
            <template v-if="editingId === h.id">
              <input v-model="editingName" style="flex:1; padding:5px 8px; border:1px solid var(--primary); border-radius:6px; font-size:13px" />
              <input v-model="editingSub" placeholder="副标题" style="width:130px; padding:5px 8px; border:1px solid var(--border-strong); border-radius:6px; font-size:12px" />
              <button class="btn btn-sm btn-primary btn-icon" @click="saveEdit(h)"><Check :size="14" /></button>
              <button class="btn btn-sm btn-icon" @click="editingId = null"><X :size="14" /></button>
            </template>
            <template v-else>
              <div style="flex:1">
                <div style="font-weight:600">{{ h.name }}</div>
                <div class="small muted">{{ h.subtitle }}</div>
              </div>
              <span v-if="h.id === activeHouseId" class="badge badge-green">当前</span>
              <button v-else class="btn btn-sm" @click="$emit('select', h.id); $emit('close')">切换</button>
              <button class="btn btn-sm" @click="startEdit(h)">改名</button>
              <button class="btn btn-sm btn-icon btn-danger" title="删除" @click="removeHouse(h)"><Trash2 :size="13" /></button>
            </template>
          </div>
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-primary" @click="$emit('close')">完成</button>
      </div>
    </div>
  </div>
</template>
