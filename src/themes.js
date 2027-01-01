export const THEME_STORE_KEY = 'reno_theme'

export const THEMES = [
  {
    id: 'cloud',
    name: '云雾磨砂',
    desc: 'Apple / Linear 浅白玻璃',
    swatches: ['#f2f4f8', '#ffffff', '#223a5e']
  },
  {
    id: 'japandi',
    name: '暖沙原木',
    desc: '象牙亚麻 · 胡桃棕',
    swatches: ['#f6f2eb', '#fbf8f3', '#5c4033']
  },
  {
    id: 'sage',
    name: '鼠尾草青',
    desc: '侘寂松针绿 · 清雅自然',
    swatches: ['#f0f5f2', '#f7faf8', '#234c43']
  },
  {
    id: 'sky',
    name: '晴空蔚蓝',
    desc: '海盐冰蓝 · 通透清爽',
    swatches: ['#eef4fb', '#f8fbff', '#1a4d8f']
  },
  {
    id: 'slate',
    name: '雾面深海',
    desc: '蓝灰缎面顶栏 · 浅色画布',
    swatches: ['#f2f5f9', '#1e3554', '#38bdf8']
  },
  {
    id: 'obsidian',
    name: '暗夜极光',
    desc: '深石墨护眼 · 夜间模式',
    swatches: ['#0f141c', '#18202c', '#38bdf8']
  }
]

const VALID_IDS = new Set(THEMES.map(t => t.id))

export function getSavedTheme() {
  try {
    const v = localStorage.getItem(THEME_STORE_KEY)
    return v && VALID_IDS.has(v) ? v : 'cloud'
  } catch {
    return 'cloud'
  }
}

export function applyTheme(id) {
  const safe = VALID_IDS.has(id) ? id : 'cloud'
  document.documentElement.setAttribute('data-theme', safe)
  try {
    localStorage.setItem(THEME_STORE_KEY, safe)
  } catch {}
  return safe
}
