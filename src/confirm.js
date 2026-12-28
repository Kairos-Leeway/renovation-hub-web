import { reactive } from 'vue'

export const confirmState = reactive({
  visible: false,
  title: '请确认',
  message: '',
  confirmText: '确定',
  cancelText: '取消',
  danger: false
})

let resolver = null

export function askConfirm(message, options = {}) {
  confirmState.title = options.title || (options.danger ? '危险操作确认' : '请确认操作')
  confirmState.message = message
  confirmState.confirmText = options.confirmText || '确定'
  confirmState.cancelText = options.cancelText || '取消'
  confirmState.danger = Boolean(options.danger)
  confirmState.visible = true
  return new Promise((resolve) => {
    resolver = resolve
  })
}

export function resolveConfirm(result) {
  confirmState.visible = false
  if (resolver) {
    const fn = resolver
    resolver = null
    fn(result)
  }
}
