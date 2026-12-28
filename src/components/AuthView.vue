<script setup>
import { ref, onMounted } from 'vue'
import { Home, KeyRound, UserPlus } from 'lucide-vue-next'
import { api, setToken } from '../api.js'

const emit = defineEmits(['authenticated'])

const mode = ref('login') // login | register
const loading = ref(false)
const error = ref('')

const form = ref({
  username: '',
  password: '',
  displayName: '',
  inviteCode: ''
})

onMounted(() => {
  const params = new URLSearchParams(window.location.search)
  const invite = params.get('invite')
  if (invite) {
    mode.value = 'register'
    form.value.inviteCode = invite.toUpperCase()
  }
})

async function submit() {
  error.value = ''
  if (!form.value.username.trim() || !form.value.password) {
    error.value = '请输入用户名和密码'
    return
  }
  if (mode.value === 'register' && !form.value.inviteCode.trim()) {
    error.value = '请填写管理员提供的邀请码'
    return
  }
  loading.value = true
  try {
    const resp = mode.value === 'login'
      ? await api.login({ username: form.value.username.trim(), password: form.value.password })
      : await api.register({
          username: form.value.username.trim(),
          password: form.value.password,
          displayName: form.value.displayName.trim(),
          inviteCode: form.value.inviteCode.trim()
        })
    setToken(resp.token)
    if (window.location.search.includes('invite=')) {
      window.history.replaceState({}, '', window.location.pathname)
    }
    emit('authenticated', resp.user)
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div style="min-height:100vh; display:flex; align-items:center; justify-content:center; padding:20px; background:linear-gradient(135deg,#1e3a5f 0%,#0f172a 100%)">
    <div style="width:100%; max-width:400px; background:#fff; border-radius:16px; padding:28px; box-shadow:0 20px 50px rgba(0,0,0,0.28)">
      <div style="display:flex; align-items:center; gap:10px; margin-bottom:6px">
        <div style="width:38px; height:38px; border-radius:10px; background:var(--primary); color:#fff; display:flex; align-items:center; justify-content:center">
          <Home :size="20" />
        </div>
        <div>
          <h1 style="margin:0; font-size:19px; color:var(--primary)">装修管家</h1>
          <div class="small muted">多套房产 · 预算与参数 · 文档 AI 分析</div>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; background:var(--surface-alt); padding:4px; border-radius:9px; margin:18px 0">
        <button class="btn btn-sm" :class="{ 'btn-primary': mode === 'login' }" style="border:none" @click="mode = 'login'; error = ''">
          <KeyRound :size="14" /> 账号登录
        </button>
        <button class="btn btn-sm" :class="{ 'btn-primary': mode === 'register' }" style="border:none" @click="mode = 'register'; error = ''">
          <UserPlus :size="14" /> 邀请码注册
        </button>
      </div>

      <div style="display:flex; flex-direction:column; gap:12px">
        <div class="form-field">
          <label>用户名</label>
          <input v-model="form.username" placeholder="3～32 位字母或数字" @keyup.enter="submit" />
        </div>
        <div v-if="mode === 'register'" class="form-field">
          <label>昵称（选填）</label>
          <input v-model="form.displayName" placeholder="如：王先生 / 装修业主" />
        </div>
        <div class="form-field">
          <label>密码</label>
          <input v-model="form.password" type="password" placeholder="至少 6 位" @keyup.enter="submit" />
        </div>
        <div v-if="mode === 'register'" class="form-field">
          <label>邀请码 *</label>
          <input v-model="form.inviteCode" placeholder="RENO-XXXXXX" style="text-transform:uppercase; font-weight:700; letter-spacing:1px" @keyup.enter="submit" />
        </div>

        <div v-if="error" style="background:var(--danger-soft); color:var(--danger); padding:8px 10px; border-radius:7px; font-size:12.5px">
          {{ error }}
        </div>

        <button class="btn btn-primary" :disabled="loading" style="padding:10px; font-size:14px; margin-top:4px" @click="submit">
          {{ loading ? '请稍候...' : (mode === 'login' ? '登录进入' : '使用邀请码注册并进入') }}
        </button>
      </div>

      <div class="small muted" style="text-align:center; margin-top:16px">
        每个账号的数据、房产、文档与 AI 密钥完全独立隔离
      </div>
    </div>
  </div>
</template>
