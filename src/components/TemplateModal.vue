<script setup>
import { ref, watch } from 'vue'
import { X, Plus, Trash2, Copy, ArrowUp, ArrowDown, LayoutTemplate } from 'lucide-vue-next'
import { api } from '../api.js'
import { askConfirm } from '../confirm.js'
import { COLUMN_TYPES, BUILTIN_FORMULA_VARS, NATIVE_FIELD_PRESETS, isNativeFieldKey, columnTypeLabel } from '../templateUtils.js'

const props = defineProps({
  visible: Boolean,
  houseId: Number,
  templates: { type: Array, default: () => [] }
})
const emit = defineEmits(['close', 'changed', 'notify'])

const editingId = ref(null)
const formName = ref('')
const formBaseMode = ref('TABLE')
const formConfig = ref({ showMoreInfo: true, showSpecs: true, showAttachments: true, showStatus: true })
const formCols = ref([])
const saving = ref(false)
const showEditor = ref(false)

function blankCol(idx = 1) {
  return {
    key: `col_${idx}`,
    label: '',
    type: 'text',
    unit: '',
    required: false,
    showInList: true,
    optionsText: '',
    formula: '',
    section: '',
    isSettlement: false
  }
}

function addPresetCol(preset) {
  if (formCols.value.some(c => c.key === preset.key)) {
    emit('notify', `「${preset.label}」已在列列表中`, 'info')
    return
  }
  formCols.value.push({
    key: preset.key,
    label: preset.label,
    type: preset.type || 'text',
    unit: preset.unit || '',
    required: false,
    showInList: true,
    optionsText: Array.isArray(preset.options) ? preset.options.join('，') : '',
    formula: '',
    section: preset.section || '',
    isSettlement: false
  })
}

function addSizeCombo() {
  for (const preset of NATIVE_FIELD_PRESETS.filter(p => p.section === '尺寸与预留')) {
    if (!formCols.value.some(c => c.key === preset.key)) {
      formCols.value.push({
        key: preset.key,
        label: preset.label,
        type: preset.type || 'text',
        unit: preset.unit || '',
        required: false,
        showInList: true,
        optionsText: '',
        formula: '',
        section: preset.section || '尺寸与预留',
        isSettlement: false
      })
    }
  }
}

function insertVar(col, varKey) {
  const token = `{${varKey}}`
  col.formula = col.formula ? `${col.formula} ${token}` : token
}

function numericVarsFor(excludeIdx) {
  const custom = formCols.value
    .filter((c, i) => i !== excludeIdx && c.label && (c.type === 'number' || c.type === 'money'))
    .map((c, i) => ({ key: (c.key || `col_${i + 1}`).trim(), label: c.label.trim() }))
  return [...BUILTIN_FORMULA_VARS, ...custom]
}

watch(
  () => props.visible,
  (val) => {
    if (val) {
      showEditor.value = false
      editingId.value = null
    }
  }
)

function startCreate() {
  editingId.value = null
  formName.value = ''
  formBaseMode.value = 'TABLE'
  formConfig.value = { showMoreInfo: false, showSpecs: false, showAttachments: true, showStatus: false }
  formCols.value = [blankCol(1)]
  showEditor.value = true
}

function startEdit(tpl) {
  editingId.value = tpl.id
  formName.value = tpl.name
  formBaseMode.value = tpl.baseMode || 'TABLE'
  formConfig.value = {
    showMoreInfo: tpl.config?.showMoreInfo !== false,
    showSpecs: tpl.config?.showSpecs !== false,
    showAttachments: tpl.config?.showAttachments !== false,
    showStatus: tpl.config?.showStatus !== false
  }
  formCols.value = (tpl.columns || []).map(c => ({
    key: c.key || '',
    label: c.label || '',
    type: c.type || 'text',
    unit: c.unit || '',
    required: Boolean(c.required),
    showInList: c.showInList !== false,
    optionsText: Array.isArray(c.options) ? c.options.join('，') : '',
    formula: c.formula || '',
    section: c.section || '',
    isSettlement: Boolean(c.isSettlement)
  }))
  if (!formCols.value.length) formCols.value = [blankCol(1)]
  showEditor.value = true
}

function startCopy(tpl) {
  editingId.value = null
  formName.value = tpl.name + '（副本）'
  formBaseMode.value = tpl.baseMode || 'TABLE'
  formConfig.value = {
    showMoreInfo: tpl.config?.showMoreInfo !== false,
    showSpecs: tpl.config?.showSpecs !== false,
    showAttachments: tpl.config?.showAttachments !== false,
    showStatus: tpl.config?.showStatus !== false
  }
  formCols.value = (tpl.columns || []).map(c => ({
    key: c.key || '',
    label: c.label || '',
    type: c.type || 'text',
    unit: c.unit || '',
    required: Boolean(c.required),
    showInList: c.showInList !== false,
    optionsText: Array.isArray(c.options) ? c.options.join('，') : '',
    formula: c.formula || '',
    section: c.section || '',
    isSettlement: Boolean(c.isSettlement)
  }))
  showEditor.value = true
}

function addCol() {
  formCols.value.push(blankCol(formCols.value.length + 1))
}

function removeCol(idx) {
  formCols.value.splice(idx, 1)
}

function moveCol(idx, dir) {
  const target = idx + dir
  if (target < 0 || target >= formCols.value.length) return
  const arr = [...formCols.value]
  const tmp = arr[idx]
  arr[idx] = arr[target]
  arr[target] = tmp
  formCols.value = arr
}

async function save() {
  if (!formName.value.trim()) {
    emit('notify', '请填写模板名称', 'error')
    return
  }
  const cols = formCols.value
    .filter(c => c.label && c.label.trim())
    .map((c, idx) => ({
      key: (c.key || `col_${idx + 1}`).trim(),
      label: c.label.trim(),
      type: c.type || 'text',
      unit: c.unit ? c.unit.trim() : null,
      required: Boolean(c.required),
      showInList: c.showInList !== false,
      options: c.type === 'select'
        ? String(c.optionsText || '').split(/[,，\n]/).map(s => s.trim()).filter(Boolean)
        : [],
      formula: c.type === 'formula' ? (c.formula || '').trim() : null,
      section: c.section ? c.section.trim() : null,
      isSettlement: Boolean(c.isSettlement) && (c.type === 'money' || c.type === 'formula')
    }))
  saving.value = true
  try {
    const payload = {
      houseId: props.houseId,
      name: formName.value.trim(),
      baseMode: formBaseMode.value,
      columns: cols,
      config: { ...formConfig.value }
    }
    if (editingId.value) {
      await api.updateTemplate(editingId.value, payload)
      emit('notify', '视图模板已更新', 'success')
    } else {
      await api.createTemplate(payload)
      emit('notify', '视图模板已创建', 'success')
    }
    showEditor.value = false
    editingId.value = null
    emit('changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  } finally {
    saving.value = false
  }
}

async function removeTemplate(tpl) {
  if (!(await askConfirm(`确定删除视图模板「${tpl.name}」吗？`, { title: '删除模板', danger: true, confirmText: '删除' }))) return
  try {
    await api.deleteTemplate(tpl.id)
    emit('notify', '已删除模板', 'success')
    emit('changed')
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}
</script>

<template>
  <div v-if="visible" class="modal-mask" @click.self="$emit('close')">
    <div class="modal-box" style="max-width: 780px">
      <div class="modal-head">
        <h3 style="display:flex; align-items:center; gap:6px">
          <LayoutTemplate :size="18" /> 视图模板管理（自定义列）
        </h3>
        <button class="btn btn-sm btn-icon" @click="$emit('close')"><X :size="16" /></button>
      </div>

      <div class="modal-body" style="max-height: 70vh; overflow-y: auto">
        <p class="small muted" style="margin:0 0 12px">
          为不同类型的菜单定制专属字段（支持单行文本、多行文本、数字、金额、日期、下拉选项）。也可以直接在 <strong>AI 助手</strong> 中说「帮我建一个定制柜体模板和菜单」。
        </p>

        <!-- 编辑表单 -->
        <div v-if="showEditor" style="background:var(--surface-alt); border:1px solid var(--border); border-radius:10px; padding:12px; margin-bottom:14px">
          <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:10px">
            <div class="form-field" style="flex:2; min-width:180px">
              <label>模板名称 *</label>
              <input v-model="formName" placeholder="例如：门窗复尺模板、定制柜体模板" />
            </div>
            <div class="form-field" style="flex:1; min-width:130px">
              <label>默认视图模式</label>
              <select v-model="formBaseMode">
                <option value="TABLE">明细表格</option>
                <option value="CARD">卡片参数</option>
              </select>
            </div>
          </div>

          <!-- 附件与状态列开关 -->
          <div style="background:#fff; border:1px solid var(--border); border-radius:8px; padding:9px 10px; margin-bottom:10px">
            <div style="display:flex; gap:14px; flex-wrap:wrap; align-items:center">
              <label class="small" style="display:flex; align-items:center; gap:5px; cursor:pointer">
                <input v-model="formConfig.showAttachments" type="checkbox" /> 显示「附件」上传区与列表附件列
              </label>
              <label v-if="formConfig.showStatus" class="small" style="display:flex; align-items:center; gap:5px; cursor:pointer; color:var(--warn)">
                <input v-model="formConfig.showStatus" type="checkbox" /> 旧版内置「状态」列
              </label>
              <label v-if="formConfig.showMoreInfo" class="small" style="display:flex; align-items:center; gap:5px; cursor:pointer; color:var(--warn)">
                <input v-model="formConfig.showMoreInfo" type="checkbox" /> 旧版内置「型号/渠道/链接/备注」
              </label>
              <label v-if="formConfig.showSpecs" class="small" style="display:flex; align-items:center; gap:5px; cursor:pointer; color:var(--warn)">
                <input v-model="formConfig.showSpecs" type="checkbox" /> 旧版内置「尺寸与水电」
              </label>
            </div>
          </div>

          <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; margin:8px 0 6px">
            <span class="small bold">模板列与组合表单（共 {{ formCols.length }} 列，全部可增删改、排序、分组）</span>
            <div style="display:flex; gap:6px">
              <button type="button" class="btn btn-sm" @click="addSizeCombo">+ 插入「尺寸与预留」4 列</button>
              <button type="button" class="btn btn-sm" @click="addCol"><Plus :size="13" /> 添加自定义列</button>
            </div>
          </div>
          <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center; margin-bottom:8px">
            <span class="small muted">快捷插入常用列：</span>
            <button
              v-for="preset in NATIVE_FIELD_PRESETS"
              :key="preset.key"
              type="button"
              class="chip"
              style="padding:2px 8px; font-size:11.5px"
              @click="addPresetCol(preset)"
            >+ {{ preset.label }}</button>
          </div>

          <div style="display:flex; flex-direction:column; gap:8px">
            <div
              v-for="(col, idx) in formCols"
              :key="idx"
              style="background:#fff; border:1px solid var(--border); border-radius:8px; padding:8px 10px"
            >
              <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center">
                <input v-model="col.label" placeholder="列名称（如 品牌）" style="flex:1.4; min-width:110px; padding:5px 8px; border:1px solid var(--border-strong); border-radius:6px; font-size:12.5px" />
                <span v-if="isNativeFieldKey(col.key)" class="badge badge-blue" style="font-size:10px; padding:1px 6px" title="直接关联原有数据字段，历史数据自动保留">原字段</span>
                <input v-model="col.key" placeholder="英文键（选填）" style="width:105px; padding:5px 8px; border:1px solid var(--border-strong); border-radius:6px; font-size:12px" />
                <select v-model="col.type" style="width:110px; padding:5px 6px; border:1px solid var(--border-strong); border-radius:6px; font-size:12.5px">
                  <option v-for="t in COLUMN_TYPES" :key="t.value" :value="t.value">{{ t.label }}</option>
                </select>
                <input v-model="col.unit" placeholder="单位" style="width:62px; padding:5px 6px; border:1px solid var(--border-strong); border-radius:6px; font-size:12px" />
                <button type="button" class="btn btn-sm btn-icon" title="上移" :disabled="idx === 0" @click="moveCol(idx, -1)"><ArrowUp :size="12" /></button>
                <button type="button" class="btn btn-sm btn-icon" title="下移" :disabled="idx === formCols.length - 1" @click="moveCol(idx, 1)"><ArrowDown :size="12" /></button>
                <button type="button" class="btn btn-sm btn-icon btn-danger" title="删除列" @click="removeCol(idx)"><Trash2 :size="12" /></button>
              </div>
              <div style="display:flex; gap:12px; align-items:center; flex-wrap:wrap; margin-top:6px">
                <input
                  v-model="col.section"
                  placeholder="组合表单分组（选填，同名自动折叠成一组）"
                  style="width:225px; padding:4px 8px; border:1px solid var(--border-strong); border-radius:6px; font-size:12px"
                />
                <label class="small" style="display:flex; align-items:center; gap:4px; cursor:pointer">
                  <input v-model="col.showInList" type="checkbox" /> 列表/卡片中展示
                </label>
                <label class="small" style="display:flex; align-items:center; gap:4px; cursor:pointer">
                  <input v-model="col.required" type="checkbox" /> 必填
                </label>
                <label
                  v-if="col.type === 'money' || col.type === 'formula'"
                  class="small"
                  style="display:flex; align-items:center; gap:4px; cursor:pointer; color:#b45309; font-weight:600"
                  title="勾选后，左下角花费统计会优先按此列数值汇总"
                >
                  <input v-model="col.isSettlement" type="checkbox" /> 结算列
                </label>
                <input
                  v-if="col.type === 'select'"
                  v-model="col.optionsText"
                  placeholder="下拉选项（用逗号分隔，如：实木，多层板，颗粒板）"
                  style="flex:1; min-width:200px; padding:4px 8px; border:1px solid var(--border-strong); border-radius:6px; font-size:12px"
                />
                <span v-if="col.type === 'url'" class="small" style="color:var(--primary)">表格与卡片中会自动渲染为可点击链接</span>
              </div>
              <div v-if="col.type === 'formula'" style="margin-top:7px; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:6px; padding:7px 8px">
                <input
                  v-model="col.formula"
                  placeholder="输入公式，如：{length} * {unitPrice} 或 ({paidAmount} - {budgetTotal})"
                  style="width:100%; padding:5px 8px; border:1px solid var(--border-strong); border-radius:5px; font-size:12.5px; font-family:monospace"
                />
                <div style="display:flex; gap:4px; flex-wrap:wrap; align-items:center; margin-top:5px">
                  <span class="small muted">点选插入变量：</span>
                  <button
                    v-for="v in numericVarsFor(idx)"
                    :key="v.key"
                    type="button"
                    class="chip"
                    style="padding:1px 7px; font-size:11px"
                    @click="insertVar(col, v.key)"
                  >{{ v.label }} ({{"{"}}{{ v.key }}{{"}"}})</button>
                </div>
                <div class="small muted" style="margin-top:3px">支持 + - * / ( ) 及 round(x,2)、min(a,b)、max(a,b)、abs(x)</div>
              </div>
            </div>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:12px">
            <button type="button" class="btn btn-sm" @click="showEditor = false">取消</button>
            <button type="button" class="btn btn-sm btn-primary" :disabled="saving" @click="save">
              {{ saving ? '保存中...' : (editingId ? '保存修改' : '创建模板') }}
            </button>
          </div>
        </div>

        <!-- 模板列表头部 -->
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px">
          <span class="small muted">当前房产共 {{ templates.length }} 个自定义模板</span>
          <button v-if="!showEditor" class="btn btn-sm btn-primary" @click="startCreate">
            <Plus :size="14" /> 新建模板
          </button>
        </div>

        <div v-if="!templates.length" class="small muted" style="text-align:center; padding:26px; border:1px dashed var(--border-strong); border-radius:8px">
          还没有自定义视图模板。点右上角「新建模板」，或让 AI 助手帮你自动设计并绑定菜单。
        </div>

        <div v-else style="display:flex; flex-direction:column; gap:8px">
          <div
            v-for="tpl in templates"
            :key="tpl.id"
            style="border:1px solid var(--border); border-radius:9px; padding:10px 12px; background:#fff"
          >
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap">
              <strong style="font-size:14px">{{ tpl.name }}</strong>
              <span class="badge badge-slate">{{ tpl.baseMode === 'CARD' ? '卡片' : '表格' }}</span>
              <span class="badge badge-blue">{{ (tpl.columns || []).length }} 列</span>
              <span v-if="tpl.boundMenuNames?.length" class="small muted">
                已绑定：{{ tpl.boundMenuNames.join('、') }}
              </span>
              <div style="margin-left:auto; display:flex; gap:6px">
                <button class="btn btn-sm" @click="startEdit(tpl)">编辑</button>
                <button class="btn btn-sm btn-icon" title="复制" @click="startCopy(tpl)"><Copy :size="13" /></button>
                <button class="btn btn-sm btn-icon btn-danger" title="删除" @click="removeTemplate(tpl)"><Trash2 :size="13" /></button>
              </div>
            </div>
            <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:7px">
              <span v-for="c in (tpl.columns || [])" :key="c.key" class="badge badge-teal" style="font-weight:500">
                {{ c.label }} · {{ columnTypeLabel(c.type) }}{{ c.unit ? `(${c.unit})` : '' }}
              </span>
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
