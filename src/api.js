const BASE = '/api'
const TOKEN_KEY = 'reno_auth_token'

let onUnauthorizedHandler = null

export function setOnUnauthorized(fn) {
  onUnauthorizedHandler = fn
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || ''
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

export function fileUrl(url) {
  if (!url) return ''
  if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) return url
  if (url.includes('/share/public/')) return url
  if (/[?&]token=/.test(url)) return url
  const token = getToken()
  if (!token) return url
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`
}

export function downloadUrl(url) {
  const resolved = fileUrl(url)
  if (!resolved) return ''
  if (resolved.includes('/share/public/') && !/[?&]download=/.test(resolved)) {
    return `${resolved}${resolved.includes('?') ? '&' : '?'}download=1`
  }
  return resolved
}

async function request(path, options = {}) {
  const token = getToken()
  const headers = options.body instanceof FormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) }
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetch(BASE + path, { ...options, headers })
  const payload = await res.json().catch(() => null)
  if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) {
    setToken('')
    if (onUnauthorizedHandler) onUnauthorizedHandler()
    throw new Error(payload?.message || '请先登录')
  }
  if (!res.ok || (payload && payload.code !== 0)) {
    throw new Error(payload?.message || `请求失败 (${res.status})`)
  }
  return payload ? payload.data : null
}

function withQuery(path, params = {}) {
  const qs = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') qs.set(k, v)
  })
  const query = qs.toString()
  return `${path}${query ? '?' + query : ''}`
}

export const api = {
  // Auth
  login: (data) => request('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  register: (data) => request('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  me: () => request('/auth/me'),
  logout: () => request('/auth/logout', { method: 'POST' }),
  changePassword: (data) => request('/auth/change-password', { method: 'POST', body: JSON.stringify(data) }),
  listInvites: () => request('/admin/invites'),
  createInvite: (data) => request('/admin/invites', { method: 'POST', body: JSON.stringify(data) }),
  deleteInvite: (id) => request(`/admin/invites/${id}`, { method: 'DELETE' }),
  listUsers: () => request('/admin/users'),

  // Houses & Menus
  listHouses: () => request('/houses'),
  createHouse: (data) => request('/houses', { method: 'POST', body: JSON.stringify(data) }),
  updateHouse: (id, data) => request(`/houses/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateHouseStages: (id, data) => request(`/houses/${id}/stages`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteHouse: (id) => request(`/houses/${id}`, { method: 'DELETE' }),
  getSummary: (houseId) => request(withQuery('/summary', { houseId })),
  listGroups: (houseId) => request(withQuery('/groups', { houseId })),
  createGroup: (data) => request('/groups', { method: 'POST', body: JSON.stringify(data) }),
  updateGroup: (id, data) => request(`/groups/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  reorderGroups: (orderedIds) => request('/groups/reorder', { method: 'PUT', body: JSON.stringify(orderedIds) }),
  deleteGroup: (id) => request(`/groups/${id}`, { method: 'DELETE' }),
  listShares: (houseId) => request(withQuery('/shares', { houseId })),
  createShare: (data) => request('/shares', { method: 'POST', body: JSON.stringify(data) }),
  updateShare: (id, data) => request(`/shares/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteShare: (id) => request(`/shares/${id}`, { method: 'DELETE' }),
  listShareAcks: (shareId) => request(`/shares/${shareId}/acks`),
  getHouseShareViewers: (houseId) => request(withQuery('/shares/viewers', { houseId })),
  getShareViewers: (shareId) => request(`/shares/${shareId}/viewers`),
  listAuditLogs: (params = {}) => request(withQuery('/audit-logs', params)),
  verifyPublicShareAuth: (token, data) => request(`/share/public/${encodeURIComponent(token)}/auth`, { method: 'POST', body: JSON.stringify(data) }),
  getPublicShare: (token, tab = '', auth = '', visitor = '', cid = '') => request(withQuery(`/share/public/${encodeURIComponent(token)}`, { tab, visitor, cid }), auth ? { headers: { 'X-Share-Auth': auth } } : {}),
  getPublicShareVersion: (token, tab = '', auth = '', visitor = '', cid = '') => request(withQuery(`/share/public/${encodeURIComponent(token)}/version`, { tab, visitor, cid }), auth ? { headers: { 'X-Share-Auth': auth } } : {}),
  ackPublicShareItem: (token, data, auth = '') => request(`/share/public/${encodeURIComponent(token)}/ack`, { method: 'POST', body: JSON.stringify(data), ...(auth ? { headers: { 'X-Share-Auth': auth } } : {}) }),
  unackPublicShareItem: (token, itemId, auth = '', visitor = '') => request(withQuery(`/share/public/${encodeURIComponent(token)}/ack/${itemId}`, { visitor }), { method: 'DELETE', ...(auth ? { headers: { 'X-Share-Auth': auth } } : {}) }),
  pinPublicShareItem: (token, data, auth = '') => request(`/share/public/${encodeURIComponent(token)}/pin`, { method: 'POST', body: JSON.stringify(data), ...(auth ? { headers: { 'X-Share-Auth': auth } } : {}) }),
  getPublicShareViewers: (token, auth = '') => request(`/share/public/${encodeURIComponent(token)}/viewers`, auth ? { headers: { 'X-Share-Auth': auth } } : {}),
  getPublicShareAuditLogs: (token, limit = 60, auth = '') => request(withQuery(`/share/public/${encodeURIComponent(token)}/audit-logs`, { limit }), auth ? { headers: { 'X-Share-Auth': auth } } : {}),
  uploadPublicAcceptFiles: (token, itemId, files, caption = '', visitorName = '', auth = '') => {
    const fd = new FormData()
    fd.append('itemId', String(itemId))
    for (const f of files) fd.append('files', f)
    if (caption) fd.append('caption', caption)
    if (visitorName) fd.append('visitorName', visitorName)
    return request(`/share/public/${encodeURIComponent(token)}/accept-files`, { method: 'POST', body: fd, ...(auth ? { headers: { 'X-Share-Auth': auth } } : {}) })
  },
  updatePublicAcceptFile: (token, fileId, data, auth = '') => request(`/share/public/${encodeURIComponent(token)}/accept-files/${fileId}`, { method: 'PUT', body: JSON.stringify(data), ...(auth ? { headers: { 'X-Share-Auth': auth } } : {}) }),
  deletePublicAcceptFile: (token, fileId, visitor = '', auth = '') => request(withQuery(`/share/public/${encodeURIComponent(token)}/accept-files/${fileId}`, { visitor }), { method: 'DELETE', ...(auth ? { headers: { 'X-Share-Auth': auth } } : {}) }),
  uploadOwnerAcceptFiles: (itemId, files, caption = '') => {
    const fd = new FormData()
    for (const f of files) fd.append('files', f)
    if (caption) fd.append('caption', caption)
    return request(`/items/${itemId}/accept-files`, { method: 'POST', body: fd })
  },
  updateOwnerAcceptFile: (fileId, data) => request(`/accept-files/${fileId}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteOwnerAcceptFile: (fileId) => request(`/accept-files/${fileId}`, { method: 'DELETE' }),
  toggleItemCollab: (id, data) => request(`/items/${id}/collab`, { method: 'POST', body: JSON.stringify(data) }),
  clearItemCollab: (id) => request(`/items/${id}/collab`, { method: 'DELETE' }),
  decideItemAcceptance: (id, data) => request(`/items/${id}/acceptance`, { method: 'POST', body: JSON.stringify(data) }),
  setItemPin: (id, pinned) => request(`/items/${id}/pin`, { method: 'POST', body: JSON.stringify({ pinned }) }),
  listTemplates: (houseId) => request(withQuery('/templates', { houseId })),
  createTemplate: (data) => request('/templates', { method: 'POST', body: JSON.stringify(data) }),
  updateTemplate: (id, data) => request(`/templates/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteTemplate: (id) => request(`/templates/${id}`, { method: 'DELETE' }),
  listCategories: (houseId, group) => request(withQuery('/categories', { houseId, group })),
  createCategory: (data) => request('/categories', { method: 'POST', body: JSON.stringify(data) }),
  updateCategory: (id, data) => request(`/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCategory: (id) => request(`/categories/${id}`, { method: 'DELETE' }),
  listItems: (params = {}) => request(withQuery('/items', params)),
  getItem: (id) => request(`/items/${id}`),
  createItem: (data) => request('/items', { method: 'POST', body: JSON.stringify(data) }),
  updateItem: (id, data) => request(`/items/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteItem: (id) => request(`/items/${id}`, { method: 'DELETE' }),
  uploadAttachment: (itemId, file, caption = '') => {
    const fd = new FormData()
    fd.append('file', file)
    if (caption) fd.append('caption', caption)
    return request(`/items/${itemId}/attachments`, { method: 'POST', body: fd })
  },
  uploadAttachmentSmart: async (itemId, file, caption = '', onProgress = null) => {
    const CHUNK_SIZE = 5 * 1024 * 1024 // 5MB
    if (file.size <= CHUNK_SIZE) {
      if (onProgress) onProgress(50, `上传中：${file.name}`)
      const att = await api.uploadAttachment(itemId, file, caption)
      if (onProgress) onProgress(100, `已完成：${file.name}`)
      return att
    }
    const uploadId = `u_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE)
    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE
      const end = Math.min(file.size, start + CHUNK_SIZE)
      const blob = file.slice(start, end)
      const fd = new FormData()
      fd.append('uploadId', uploadId)
      fd.append('chunkIndex', String(i))
      fd.append('file', blob, `${file.name}.part${i}`)
      await request(`/items/${itemId}/attachments/chunk`, { method: 'POST', body: fd })
      const pct = Math.round(((i + 1) / totalChunks) * 90)
      if (onProgress) onProgress(pct, `分片上传 ${i + 1}/${totalChunks} (${pct}%)：${file.name}`)
    }
    if (onProgress) onProgress(95, `正在合并入库 MinIO：${file.name}`)
    const att = await request(`/items/${itemId}/attachments/chunk/merge`, {
      method: 'POST',
      body: JSON.stringify({
        uploadId,
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
        totalChunks,
        caption
      })
    })
    if (onProgress) onProgress(100, `已完成：${file.name}`)
    return att
  },
  deleteAttachment: (attachmentId) => request(`/files/${attachmentId}`, { method: 'DELETE' }),
  listChangeLogs: (houseId) => request(withQuery('/change-logs', { houseId })),
  createChangeLog: (data) => request('/change-logs', { method: 'POST', body: JSON.stringify(data) }),
  deleteChangeLog: (id) => request(`/change-logs/${id}`, { method: 'DELETE' }),

  // Documents
  listDocs: (houseId, docType) => request(withQuery('/docs', { houseId, docType })),
  uploadDoc: (houseId, docType, file, note = '') => {
    const fd = new FormData()
    fd.append('houseId', houseId)
    fd.append('docType', docType)
    if (note) fd.append('note', note)
    fd.append('file', file)
    return request('/docs', { method: 'POST', body: fd })
  },
  createDocLink: (data) => request('/docs/link', { method: 'POST', body: JSON.stringify(data) }),
  updateDoc: (id, data) => request(`/docs/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteDoc: (id) => request(`/docs/${id}`, { method: 'DELETE' }),
  analyzeDoc: (id, prompt = '') => request(`/docs/${id}/analyze`, { method: 'POST', body: JSON.stringify({ prompt }) }),

  // AI
  listAiConfigs: () => request('/ai/configs'),
  createAiConfig: (data) => request('/ai/configs', { method: 'POST', body: JSON.stringify(data) }),
  updateAiConfig: (id, data) => request(`/ai/configs/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  activateAiConfig: (id) => request(`/ai/configs/${id}/activate`, { method: 'POST' }),
  deleteAiConfig: (id) => request(`/ai/configs/${id}`, { method: 'DELETE' }),
  listAiMessages: () => request('/ai/messages'),
  clearAiMessages: () => request('/ai/messages', { method: 'DELETE' }),
  aiChat: (data) => request('/ai/chat', { method: 'POST', body: JSON.stringify(data) }),
  aiChatStream: async (data, handlers = {}, signal = undefined) => {
    const token = getToken()
    const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' }
    if (token) headers['Authorization'] = `Bearer ${token}`

    const res = await fetch(BASE + '/ai/chat/stream', {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
      signal
    })
    if (res.status === 401) {
      setToken('')
      if (onUnauthorizedHandler) onUnauthorizedHandler()
      throw new Error('请先登录')
    }
    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => '')
      throw new Error(errText || `流式请求失败 (${res.status})`)
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''
    let eventName = 'message'

    const dispatch = (ev, rawData) => {
      if (!rawData) return
      let payload = rawData
      try { payload = JSON.parse(rawData) } catch {}
      if (ev === 'delta' && handlers.onDelta) handlers.onDelta(payload?.text || '')
      else if (ev === 'status' && handlers.onStatus) handlers.onStatus(payload?.text || '')
      else if (ev === 'tool' && handlers.onTool) handlers.onTool(payload?.name || '')
      else if (ev === 'actions' && handlers.onActions) handlers.onActions(payload?.pendingActions || [])
      else if (ev === 'done' && handlers.onDone) handlers.onDone(payload)
      else if (ev === 'error' && handlers.onError) handlers.onError(payload?.message || '流式调用失败')
    }

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() || ''
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim()
        } else if (line.startsWith('data:')) {
          dispatch(eventName, line.slice(5).trim())
        } else if (line.trim() === '') {
          eventName = 'message'
        }
      }
    }
  },
  executeAiAction: (action) => request('/ai/execute-action', { method: 'POST', body: JSON.stringify(action) }),
  updateAiActionStatus: (actionId, status) => request('/ai/action-status', { method: 'POST', body: JSON.stringify({ actionId, status }) }),
  listMcpTools: () => request('/mcp/tools')
}

export function fmtMoney(val, allowEmpty = false) {
  if (val === null || val === undefined || val === '') return allowEmpty ? '待报价' : '0'
  const num = Number(val)
  if (Number.isNaN(num)) return allowEmpty ? '待报价' : '0'
  return num.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
}

export function fmtDiff(val) {
  if (val === null || val === undefined || val === '') return '—'
  const num = Number(val)
  if (Number.isNaN(num)) return '—'
  if (num > 0) return '+' + fmtMoney(num)
  return fmtMoney(num)
}
