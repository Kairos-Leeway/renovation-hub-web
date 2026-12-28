<script setup>
import { ref, watch } from 'vue'
import { X, Plus, Trash2, Check } from 'lucide-vue-next'
import { api } from '../api.js'
import { askConfirm } from '../confirm.js'

const props = defineProps({
  visible: Boolean,
  houseId: Number,
  groups: { type: Array, default: () => [] },
  categories: { type: Array, default: () => [] },
  defaultGroup: { type: String, default: 'DEVICE' }
})
const emit = defineEmits(['close', 'changed', 'notify'])

const newName = ref('')
const newGroup = ref('DEVICE')
const editingId = ref(null)
const editingName = ref('')
const editingGroup = ref('DEVICE')

watch(() => [props.visible, props.defaultGroup], () => {
  if (props.visible && props.defaultGroup) {
    newGroup.value = props.defaultGroup
  }
})

function startEdit(cat) {
  editingId.value = cat.id
  editingName.value = cat.name
  editingGroup.value = cat.itemGroup
}

function cancelEdit() {
  editingId.value = null
  editingName.value = ''
}

async function saveEdit(cat) {
  if (!editingName.value.trim()) {
    emit('notify', '分组名称不能为空', 'error')
    return
  }
  try {
    await api.updateCategory(cat.id, {
      itemGroup: editingGroup.value,
      name: editingName.value.trim(),
      sortOrder: cat.sortOrder
    })
    editingId.value = null
    emit('notify', '分组已更新（相关项目已自动同步）', 'success')
    emit('changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function addCategory() {
  if (!newName.value.trim()) {
    emit('notify', '请输入新分组名称', 'error')
    return
  }
  try {
    await api.createCategory({
      houseId: props.houseId,
      itemGroup: newGroup.value,
      name: newName.value.trim(),
      sortOrder: 100
    })
    newName.value = ''
    emit('notify', '已新建分组', 'success')
    emit('changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function removeCategory(cat) {
  if (!(await askConfirm(`确定删除分组「${cat.name}」吗？（分组下有项目时会自动拦截）`, { title: '删除分组', danger: true, confirmText: '删除' }))) return
  try {
    await api.deleteCategory(cat.id)
    emit('notify', '已删除分组', 'success')
    emit('changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}
</script>

<template>
  <div v-if="visible" class="modal-mask" @click.self="$emit('close')">
    <div class="modal-box" style="max-width: 580px">
      <div class="modal-head">
        <h3>管理自定义分组</h3>
        <button class="btn btn-sm btn-icon" @click="$emit('close')"><X :size="16" /></button>
      </div>
      <div class="modal-body">
        <p class="small muted" style="margin:0 0 12px">
          重命名或调整归属页签时，已归入该分组的所有项目会自动同步更新。
        </p>

        <!-- 新增分组 -->
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px; background:var(--surface-alt); padding:10px; border-radius:8px; border:1px solid var(--border)">
          <select v-model="newGroup" style="padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-family:inherit; font-size:13px">
            <option v-for="g in groups" :key="g.code" :value="g.code">{{ g.name }}</option>
          </select>
          <input
            v-model="newName"
            placeholder="例如：小五金、卫浴配件、灯具开关..."
            style="flex:1; min-width:160px; padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-family:inherit; font-size:13px"
            @keyup.enter="addCategory"
          />
          <button class="btn btn-primary btn-sm" @click="addCategory"><Plus :size="14" /> 新增</button>
        </div>

        <div v-for="grp in groups" :key="grp.code" style="margin-bottom:16px">
          <div class="small bold" style="color:var(--primary); margin-bottom:6px">{{ grp.name }}</div>
          <div style="display:flex; flex-direction:column; gap:6px">
            <div
              v-for="cat in categories.filter(c => c.itemGroup === grp.code)"
              :key="cat.id"
              style="display:flex; align-items:center; gap:8px; padding:7px 10px; border:1px solid var(--border); border-radius:8px; background:#fff"
            >
              <template v-if="editingId === cat.id">
                <select v-model="editingGroup" style="padding:4px 6px; border:1px solid var(--border-strong); border-radius:6px; font-size:12px">
                  <option v-for="g in groups" :key="g.code" :value="g.code">{{ g.name }}</option>
                </select>
                <input
                  v-model="editingName"
                  style="flex:1; padding:4px 8px; border:1px solid var(--primary); border-radius:6px; font-size:13px"
                  @keyup.enter="saveEdit(cat)"
                />
                <button class="btn btn-sm btn-primary btn-icon" title="保存" @click="saveEdit(cat)"><Check :size="14" /></button>
                <button class="btn btn-sm btn-icon" title="取消" @click="cancelEdit"><X :size="14" /></button>
              </template>
              <template v-else>
                <span style="flex:1; font-weight:500">{{ cat.name }}</span>
                <button class="btn btn-sm" @click="startEdit(cat)">重命名／调整</button>
                <button class="btn btn-sm btn-icon btn-danger" title="删除" @click="removeCategory(cat)"><Trash2 :size="13" /></button>
              </template>
            </div>
          </div>
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-primary" @click="$emit('close')">完成</button>
      </div>
    </div>
  </div>
</template>
