<script setup>
import { ref } from 'vue'
import { X, Plus, Trash2, Check, ArrowUp, ArrowDown } from 'lucide-vue-next'
import { api } from '../api.js'
import { askConfirm } from '../confirm.js'
import { MENU_ICONS, resolveMenuIcon } from '../menuIcons.js'

const props = defineProps({
  visible: Boolean,
  houseId: Number,
  groups: { type: Array, default: () => [] },
  templates: { type: Array, default: () => [] }
})
const emit = defineEmits(['close', 'changed', 'notify', 'manage-templates'])

const newName = ref('')
const newIcon = ref('Wrench')
const newViewType = ref('CARD')
const newTemplateId = ref('')
const editingId = ref(null)
const editingName = ref('')
const editingIcon = ref('FolderKanban')
const editingViewType = ref('TABLE')
const editingTemplateId = ref('')

function templateName(tplId) {
  if (!tplId) return ''
  return props.templates.find(t => t.id === tplId)?.name || ''
}

function startEdit(g) {
  editingId.value = g.id
  editingName.value = g.name
  editingIcon.value = g.icon || (g.viewType === 'CARD' ? 'Cpu' : 'Receipt')
  editingViewType.value = g.viewType || 'TABLE'
  editingTemplateId.value = g.templateId ?? ''
}

async function saveEdit(g) {
  if (!editingName.value.trim()) {
    emit('notify', '菜单名称不能为空', 'error')
    return
  }
  try {
    await api.updateGroup(g.id, {
      name: editingName.value.trim(),
      icon: editingIcon.value,
      viewType: editingViewType.value,
      templateId: editingTemplateId.value === '' ? null : Number(editingTemplateId.value),
      sortOrder: g.sortOrder
    })
    editingId.value = null
    emit('notify', '左侧菜单已更新', 'success')
    emit('changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function addGroup() {
  if (!newName.value.trim()) {
    emit('notify', '请输入新菜单名称', 'error')
    return
  }
  try {
    await api.createGroup({
      houseId: props.houseId,
      name: newName.value.trim(),
      icon: newIcon.value,
      viewType: newViewType.value,
      templateId: newTemplateId.value === '' ? null : Number(newTemplateId.value),
      sortOrder: (props.groups.length + 1) * 10
    })
    newName.value = ''
    newTemplateId.value = ''
    emit('notify', '已新增左侧菜单（同时创建了默认子分类）', 'success')
    emit('changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function moveGroup(idx, dir) {
  const target = idx + dir
  if (target < 0 || target >= props.groups.length) return
  const ids = props.groups.map(g => g.id)
  const tmp = ids[idx]
  ids[idx] = ids[target]
  ids[target] = tmp
  try {
    await api.reorderGroups(ids)
    emit('notify', '菜单顺序已更新', 'success')
    emit('changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function removeGroup(g) {
  if (!(await askConfirm(`确定删除左侧菜单「${g.name}」吗？（菜单下有项目时会自动拦截）`, { title: '删除菜单', danger: true, confirmText: '删除' }))) return
  try {
    await api.deleteGroup(g.id)
    emit('notify', '已删除菜单', 'success')
    emit('changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}
</script>

<template>
  <div v-if="visible" class="modal-mask" @click.self="$emit('close')">
    <div class="modal-box" style="max-width: 600px">
      <div class="modal-head">
        <h3>管理左侧自定义菜单（页签 & 图标）</h3>
        <button class="btn btn-sm btn-icon" @click="$emit('close')"><X :size="16" /></button>
      </div>
      <div class="modal-body">
        <p class="small muted" style="margin:0 0 10px">
          可自由新增、重命名左侧菜单、选择图标，并切换「卡片参数视图」或「明细表格视图」。
        </p>

        <!-- 新增菜单 -->
        <div style="background:var(--surface-alt); padding:10px; border-radius:8px; border:1px solid var(--border); margin-bottom:16px">
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px">
            <input
              v-model="newName"
              placeholder="例如：小五金专区、软装灯具、阳台专项..."
              style="flex:1; min-width:160px; padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-family:inherit; font-size:13px"
              @keyup.enter="addGroup"
            />
            <select v-model="newViewType" style="padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-family:inherit; font-size:13px">
              <option value="CARD">卡片视图</option>
              <option value="TABLE">表格视图</option>
            </select>
            <select v-model="newTemplateId" style="padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-family:inherit; font-size:13px; max-width:160px">
              <option value="">不绑定模板（默认）</option>
              <option v-for="t in templates" :key="t.id" :value="t.id">{{ t.name }}</option>
            </select>
            <button class="btn btn-primary btn-sm" @click="addGroup"><Plus :size="14" /> 新增菜单</button>
          </div>
          <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center; justify-content:space-between">
            <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center">
              <span class="small muted" style="margin-right:4px">选图标：</span>
              <button
                v-for="ic in MENU_ICONS"
                :key="ic.name"
                type="button"
                :title="ic.label"
                class="btn btn-sm btn-icon"
                :class="{ 'btn-primary': newIcon === ic.name }"
                @click="newIcon = ic.name"
              >
                <component :is="ic.comp" :size="15" />
              </button>
            </div>
            <button type="button" class="btn btn-sm" @click="$emit('manage-templates')">管理视图模板</button>
          </div>
        </div>

        <!-- 已有菜单列表 -->
        <div style="display:flex; flex-direction:column; gap:8px">
          <div
            v-for="(g, idx) in groups"
            :key="g.id"
            style="padding:8px 10px; border:1px solid var(--border); border-radius:8px; background:#fff"
          >
            <template v-if="editingId === g.id">
              <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px">
                <input
                  v-model="editingName"
                  style="flex:1; padding:5px 8px; border:1px solid var(--primary); border-radius:6px; font-size:13px"
                  @keyup.enter="saveEdit(g)"
                />
                <select v-model="editingViewType" style="padding:5px 6px; border:1px solid var(--border-strong); border-radius:6px; font-size:12px">
                  <option value="TABLE">表格视图</option>
                  <option value="CARD">卡片视图</option>
                </select>
                <select v-model="editingTemplateId" style="padding:5px 6px; border:1px solid var(--border-strong); border-radius:6px; font-size:12px; max-width:140px">
                  <option value="">默认列</option>
                  <option v-for="t in templates" :key="t.id" :value="t.id">{{ t.name }}</option>
                </select>
                <button class="btn btn-sm btn-primary btn-icon" title="保存" @click="saveEdit(g)"><Check :size="14" /></button>
                <button class="btn btn-sm btn-icon" title="取消" @click="editingId = null"><X :size="14" /></button>
              </div>
              <div style="display:flex; gap:4px; flex-wrap:wrap">
                <button
                  v-for="ic in MENU_ICONS"
                  :key="ic.name"
                  type="button"
                  :title="ic.label"
                  class="btn btn-sm btn-icon"
                  :class="{ 'btn-primary': editingIcon === ic.name }"
                  @click="editingIcon = ic.name"
                >
                  <component :is="ic.comp" :size="14" />
                </button>
              </div>
            </template>
            <template v-else>
              <div style="display:flex; align-items:center; gap:8px">
                <span style="width:28px; height:28px; border-radius:7px; background:var(--primary-soft); color:var(--primary); display:flex; align-items:center; justify-content:center">
                  <component :is="resolveMenuIcon(g.icon, g.viewType)" :size="15" />
                </span>
                <span style="flex:1; font-weight:600">{{ g.name }}</span>
                <span v-if="templateName(g.templateId)" class="badge badge-teal">{{ templateName(g.templateId) }}</span>
                <span class="badge badge-slate">{{ g.viewType === 'CARD' ? '卡片' : '表格' }}</span>
                <button class="btn btn-sm btn-icon" title="上移" :disabled="idx === 0" @click="moveGroup(idx, -1)"><ArrowUp :size="13" /></button>
                <button class="btn btn-sm btn-icon" title="下移" :disabled="idx === groups.length - 1" @click="moveGroup(idx, 1)"><ArrowDown :size="13" /></button>
                <button class="btn btn-sm" @click="startEdit(g)">编辑／换图标</button>
                <button class="btn btn-sm btn-icon btn-danger" title="删除" @click="removeGroup(g)"><Trash2 :size="13" /></button>
              </div>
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
