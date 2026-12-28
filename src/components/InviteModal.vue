<script setup>
import { ref, watch } from 'vue'
import { X, Plus, Trash2, Copy, Users } from 'lucide-vue-next'
import { api } from '../api.js'
import { askConfirm } from '../confirm.js'

const props = defineProps({ visible: Boolean })
const emit = defineEmits(['close', 'notify'])

const invites = ref([])
const users = ref([])
const note = ref('')
const maxUses = ref(1)

async function load() {
  try {
    const [invs, us] = await Promise.all([api.listInvites(), api.listUsers()])
    invites.value = invs
    users.value = us
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

watch(() => props.visible, (v) => { if (v) load() })

async function createCode() {
  try {
    await api.createInvite({ note: note.value.trim(), maxUses: Number(maxUses.value || 1) })
    note.value = ''
    emit('notify', '已生成邀请码', 'success')
    await load()
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text)
    emit('notify', `已复制${label}`, 'success')
  } catch {
    emit('notify', text, 'info')
  }
}

function copyInviteLink(code) {
  const url = `${window.location.origin}/?invite=${code}`
  copyText(url, '注册链接')
}

async function removeInvite(id) {
  if (!(await askConfirm('确定删除该邀请码？', { title: '删除邀请码', danger: true, confirmText: '删除' }))) return
  try {
    await api.deleteInvite(id)
    await load()
  } catch (e) {
    emit('notify', e.message, 'error')
  }
}
</script>

<template>
  <div v-if="visible" class="modal-mask" @click.self="$emit('close')">
    <div class="modal-box" style="max-width: 640px">
      <div class="modal-head">
        <h3>邀请码与用户管理（管理员）</h3>
        <button class="btn btn-sm btn-icon" @click="$emit('close')"><X :size="16" /></button>
      </div>
      <div class="modal-body">
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px; background:var(--surface-alt); padding:10px; border-radius:8px; border:1px solid var(--border)">
          <input v-model="note" placeholder="备注，如：发给装修群朋友" style="flex:1; min-width:160px; padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-size:13px" />
          <select v-model="maxUses" style="padding:7px 10px; border:1px solid var(--border-strong); border-radius:7px; font-size:13px">
            <option :value="1">可用 1 次</option>
            <option :value="5">可用 5 次</option>
            <option :value="10">可用 10 次</option>
            <option :value="50">可用 50 次</option>
          </select>
          <button class="btn btn-primary btn-sm" @click="createCode"><Plus :size="14" /> 生成邀请码</button>
        </div>

        <div class="small bold" style="color:var(--primary); margin-bottom:6px">已生成邀请码</div>
        <div style="display:flex; flex-direction:column; gap:6px; margin-bottom:18px">
          <div v-if="!invites.length" class="small muted">暂无邀请码，点击上方生成即可发给朋友注册。</div>
          <div
            v-for="inv in invites"
            :key="inv.id"
            style="display:flex; align-items:center; gap:8px; padding:8px 10px; border:1px solid var(--border); border-radius:8px; background:#fff; flex-wrap:wrap"
          >
            <code style="font-size:14px; font-weight:700; color:var(--primary); background:var(--primary-soft); padding:2px 8px; border-radius:5px">{{ inv.code }}</code>
            <span class="badge" :class="inv.usedCount < inv.maxUses ? 'badge-green' : 'badge-slate'">
              已用 {{ inv.usedCount }} / {{ inv.maxUses }}
            </span>
            <span class="small muted" style="flex:1">{{ inv.note || '无备注' }}</span>
            <button class="btn btn-sm" @click="copyText(inv.code, '邀请码')"><Copy :size="12" /> 码</button>
            <button class="btn btn-sm" @click="copyInviteLink(inv.code)"><Copy :size="12" /> 链接</button>
            <button class="btn btn-sm btn-icon btn-danger" @click="removeInvite(inv.id)"><Trash2 :size="12" /></button>
          </div>
        </div>

        <div class="small bold" style="color:var(--primary); margin-bottom:6px">
          <Users :size="13" style="vertical-align:middle" /> 已注册用户（{{ users.length }}）
        </div>
        <div class="table-wrap" style="max-height:200px">
          <table>
            <thead>
              <tr><th>用户名</th><th>昵称</th><th class="td-center">角色</th><th class="td-center">房产数</th></tr>
            </thead>
            <tbody>
              <tr v-for="u in users" :key="u.id">
                <td class="bold">{{ u.username }}</td>
                <td>{{ u.displayName }}</td>
                <td class="td-center"><span class="badge" :class="u.role === 'ADMIN' ? 'badge-blue' : 'badge-slate'">{{ u.role }}</span></td>
                <td class="td-center num">{{ u.houseCount }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-primary" @click="$emit('close')">完成</button>
      </div>
    </div>
  </div>
</template>
