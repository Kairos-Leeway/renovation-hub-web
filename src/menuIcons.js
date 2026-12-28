import {
  Receipt, Cpu, Wrench, Hammer, Sofa, Lamp, Droplets,
  Zap, ShoppingBag, Package, ClipboardList, Paintbrush, FolderKanban, DoorOpen
} from 'lucide-vue-next'

export const MENU_ICONS = [
  { name: 'Receipt', label: '合同/账单', comp: Receipt },
  { name: 'Cpu', label: '家电/设备', comp: Cpu },
  { name: 'Wrench', label: '五金/工具', comp: Wrench },
  { name: 'Hammer', label: '施工/结构', comp: Hammer },
  { name: 'Sofa', label: '家具/软装', comp: Sofa },
  { name: 'Lamp', label: '灯具/照明', comp: Lamp },
  { name: 'Droplets', label: '水路/卫浴', comp: Droplets },
  { name: 'Zap', label: '电路/开关', comp: Zap },
  { name: 'DoorOpen', label: '门窗/定制', comp: DoorOpen },
  { name: 'Paintbrush', label: '油漆/饰面', comp: Paintbrush },
  { name: 'ShoppingBag', label: '采购/自购', comp: ShoppingBag },
  { name: 'Package', label: '辅料/耗材', comp: Package },
  { name: 'ClipboardList', label: '清单/核对', comp: ClipboardList },
  { name: 'FolderKanban', label: '综合/其他', comp: FolderKanban }
]

const ICON_MAP = Object.fromEntries(MENU_ICONS.map(i => [i.name, i.comp]))

export function resolveMenuIcon(name, fallbackViewType = 'TABLE') {
  if (name && ICON_MAP[name]) return ICON_MAP[name]
  return fallbackViewType === 'CARD' ? Cpu : Receipt
}
