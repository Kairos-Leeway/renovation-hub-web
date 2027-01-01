export const DEFAULT_STAGES = [
  { key: 'design', name: '量房设计', desc: '量房、平面/水电施工图、预算确认与方案定稿' },
  { key: 'contract', name: '签约报备', desc: '签合同、办物业装修手续、开工交底' },
  { key: 'demolition', name: '拆改砌墙', desc: '墙体拆除、垃圾清运、新砌墙体与钢结构' },
  { key: 'mep', name: '水电改造', desc: '水电点位定位、开槽布管、强弱电与水路打压' },
  { key: 'masonry', name: '防水泥瓦', desc: '防水涂刷与闭水试验、找平、贴砖与美缝' },
  { key: 'woodwork', name: '木作吊顶', desc: '吊顶龙骨、石膏线/造型基层、背景墙木作' },
  { key: 'painting', name: '油漆涂料', desc: '墙顶面找平挂网、腻子打磨、乳胶漆底面漆' },
  { key: 'installation', name: '主材安装', desc: '门窗入户、橱柜定制、地板踢脚线、卫浴五金灯具' },
  { key: 'appliance', name: '家电软装', desc: '大件家电进场调试、家具、窗帘与全屋保洁' },
  { key: 'handover', name: '验收通风', desc: '竣工验收、空气治理通风、软装摆场与乔迁入住' }
]

export function cloneDefaultStages() {
  return DEFAULT_STAGES.map(s => ({ ...s }))
}

export function parseStages(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) {
    return raw
      .filter(s => s && String(s.name || '').trim())
      .map((s, i) => ({
        key: s.key ? String(s.key) : `stage_${i + 1}`,
        name: String(s.name).trim(),
        desc: s.desc ? String(s.desc).trim() : ''
      }))
  }
  try {
    const parsed = JSON.parse(raw)
    return parseStages(parsed)
  } catch {
    return []
  }
}

export function resolveCurrentStageIndex(stages, currentStage) {
  if (!stages?.length || !currentStage) return -1
  const target = String(currentStage).trim()
  return stages.findIndex(s => s.key === target || s.name === target)
}

export function formatStagesTemplateText(stages = DEFAULT_STAGES) {
  return stages
    .map((s, i) => `${i + 1}. ${s.name}${s.desc ? `（${s.desc}）` : ''}`)
    .join('\n')
}
