/**
 * 全局常量 — 后续 MQTT / 云端接口可在此扩展 topic、API 路径等
 */

const COLORS = {
  primary: '#3A8DFF',
  background: '#F6F9FC',
  card: '#FFFFFF',
  normal: '#36CFC9',
  warning: '#FA8C16',
  emergency: '#FF4D4F',
  text: '#1F3A5F',
  textSecondary: '#5A7184',
  border: '#E8EEF4',
  offline: '#BFBFBF',
  follow: '#3A8DFF',
}

const DEVICE_STATUS = {
  ONLINE: 'online',
  OFFLINE: 'offline',
}

const CHILD_STATUS = {
  ACTIVE: 'active',
  QUIET: 'quiet',
  SLEEP: 'sleep',
  AWAY: 'away',
}

/** 设备上报数值 risk_level：0 正常 / 1 关注 / 2 警告 / 3 紧急 */
const RISK_LEVEL_NUM = {
  NORMAL: 0,
  FOLLOW: 1,
  WARNING: 2,
  EMERGENCY: 3,
}

/** 展示用字符串等级（由评分区间推导） */
const RISK_LEVEL = {
  NORMAL: 'normal',
  FOLLOW: 'follow',
  WARNING: 'warning',
  EMERGENCY: 'emergency',
}

/** risk_level → 风险评分 */
const RISK_SCORE_BY_LEVEL = {
  0: 12,
  1: 40,
  2: 70,
  3: 92,
}

const RISK_LABELS = {
  normal: '正常',
  follow: '关注',
  warning: '警告',
  emergency: '紧急',
}

const CHILD_LABELS = {
  active: '活跃',
  quiet: '安静',
  sleep: '睡眠',
  away: '离开',
}

const DEVICE_LABELS = {
  online: '在线',
  offline: '离线',
}

const ALERT_TYPE_LABELS = {
  fall: '晃动异常',
  cry: '疑似哭闹',
  leave: '离开区域',
  temperature: '温度异常',
  humidity: '湿度异常',
  stranger: '陌生人检测',
}

/** MQTT event_type → 中文名 */
const EVENT_TYPE_LABELS = {
  fall_detected: '晃动异常',
  fall: '晃动异常',
  cry_detected: '疑似哭闹',
  cry: '疑似哭闹',
  sound_abnormal: '声音异常',
  leave_detected: '离开区域',
  leave_area: '离开区域',
  leave: '离开区域',
  temperature_abnormal: '温度异常',
  temperature: '温度异常',
  humidity_abnormal: '湿度异常',
  humidity: '湿度异常',
  stranger_detected: '陌生人检测',
  stranger: '陌生人检测',
}

/** 会触发弹窗的 MQTT event_type */
const ALERT_EVENT_TYPES = [
  'fall_detected',
  'fall',
  'temperature_abnormal',
  'temperature',
  'humidity_abnormal',
  'humidity',
  'cry_detected',
  'cry',
  'sound_abnormal',
]

function isMqttAlertEvent(eventType) {
  return ALERT_EVENT_TYPES.indexOf(eventType) >= 0
}

const MQTT_STATUS = {
  IDLE: 'idle',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  DISCONNECTED: 'disconnected',
}

const MQTT_STATUS_LABELS = {
  idle: '未连接',
  connecting: '连接中',
  connected: '已连接',
  disconnected: '已断开',
}

const MQTT_STATUS_TAG = {
  idle: 'tag-offline',
  connecting: 'tag-follow',
  connected: 'tag-online',
  disconnected: 'tag-warning',
}

const HANDLE_STATUS = {
  PENDING: 'pending',
  HANDLED: 'handled',
  IGNORED: 'ignored',
}

const HANDLE_LABELS = {
  pending: '待处理',
  handled: '已处理',
  ignored: '已忽略',
}

function getRiskColor(level) {
  const map = {
    normal: COLORS.normal,
    follow: COLORS.follow,
    warning: COLORS.warning,
    emergency: COLORS.emergency,
  }
  return map[level] || COLORS.textSecondary
}

/** 根据设备 risk_level 获取风险评分 */
function getRiskScoreByLevel(riskLevel) {
  var level = Number(riskLevel)
  if (RISK_SCORE_BY_LEVEL[level] !== undefined) {
    return RISK_SCORE_BY_LEVEL[level]
  }
  return RISK_SCORE_BY_LEVEL[0]
}

/** 根据评分 0~100 推导展示等级 */
function getDisplayLevelByScore(score) {
  var s = Number(score)
  if (s <= 30) return RISK_LEVEL.NORMAL
  if (s <= 60) return RISK_LEVEL.FOLLOW
  if (s <= 80) return RISK_LEVEL.WARNING
  return RISK_LEVEL.EMERGENCY
}

/** 数值 risk_level → 展示用字符串（报警记录等兼容） */
function riskLevelNumToKey(level) {
  var map = {
    0: RISK_LEVEL.NORMAL,
    1: RISK_LEVEL.FOLLOW,
    2: RISK_LEVEL.WARNING,
    3: RISK_LEVEL.EMERGENCY,
  }
  var n = Number(level)
  if (map[n] !== undefined) return map[n]
  if (typeof level === 'string' && RISK_LABELS[level]) return level
  return RISK_LEVEL.NORMAL
}

/**
 * 汇总首页风险展示：评分、等级文案、颜色、卡片样式类
 */
function resolveRiskPresentation(riskLevel, riskScoreOverride) {
  var score
  if (riskScoreOverride !== undefined && riskScoreOverride !== null && riskScoreOverride !== '') {
    score = Number(riskScoreOverride)
    if (isNaN(score)) score = getRiskScoreByLevel(riskLevel)
  } else {
    score = getRiskScoreByLevel(riskLevel)
  }
  var displayLevel = getDisplayLevelByScore(score)
  var isEmergency = displayLevel === RISK_LEVEL.EMERGENCY
  var isWarning = displayLevel === RISK_LEVEL.WARNING
  var isFollow = displayLevel === RISK_LEVEL.FOLLOW

  var guardianStatus = '安全守护中'
  var guardianSub = '小范围监测中 · 补全家长看护空档'
  if (isFollow) {
    guardianStatus = '关注监测中'
    guardianSub = '存在轻微异常信号，请留意儿童状态'
  } else if (isWarning) {
    guardianStatus = '异常警报中'
    guardianSub = '检测到风险升高，请尽快查看儿童'
  } else if (isEmergency) {
    guardianStatus = '紧急警报中'
    guardianSub = '高风险！请立即查看儿童状态'
  }

  return {
    riskScore: score,
    displayLevel: displayLevel,
    riskLevelLabel: RISK_LABELS[displayLevel],
    riskTagClass: 'tag-' + displayLevel,
    scoreColor: getRiskColor(displayLevel),
    heroCardClass: 'hero-card--' + displayLevel,
    isEmergency: isEmergency,
    isWarning: isWarning,
    isFollow: isFollow,
    guardianStatus: guardianStatus,
    guardianSub: guardianSub,
    shieldEmoji: isEmergency ? '🚨' : isWarning ? '⚠️' : isFollow ? '👁️' : '🛡️',
  }
}

function isAlertState(displayLevel) {
  return displayLevel === RISK_LEVEL.WARNING || displayLevel === RISK_LEVEL.EMERGENCY
}

function getChildEmoji(status) {
  const map = {
    active: '🏃',
    quiet: '🧒',
    sleep: '😴',
    away: '🚶',
  }
  return map[status] || '🧒'
}

/** 环境舒适度（演示规则，后续可接传感器融合算法） */
function getComfortLevel(temperature, humidity) {
  var temp = Number(temperature)
  var humid = Number(humidity)
  if (temp >= 20 && temp <= 26 && humid >= 45 && humid <= 60) {
    return { label: '舒适', level: 'good', icon: '✨' }
  }
  if (temp > 26) {
    return { label: '偏热', level: 'warn', icon: '🌡️' }
  }
  if (temp < 20) {
    return { label: '偏冷', level: 'warn', icon: '❄️' }
  }
  if (humid > 60) {
    return { label: '潮湿', level: 'warn', icon: '💧' }
  }
  if (humid < 45) {
    return { label: '干燥', level: 'warn', icon: '🏜️' }
  }
  return { label: '良好', level: 'mid', icon: '🌤️' }
}

module.exports = {
  COLORS,
  DEVICE_STATUS,
  CHILD_STATUS,
  RISK_LEVEL_NUM,
  RISK_LEVEL,
  RISK_LABELS,
  RISK_SCORE_BY_LEVEL,
  CHILD_LABELS,
  DEVICE_LABELS,
  ALERT_TYPE_LABELS,
  EVENT_TYPE_LABELS,
  ALERT_EVENT_TYPES,
  isMqttAlertEvent,
  MQTT_STATUS,
  MQTT_STATUS_LABELS,
  MQTT_STATUS_TAG,
  HANDLE_STATUS,
  HANDLE_LABELS,
  getRiskColor,
  getRiskScoreByLevel,
  getDisplayLevelByScore,
  riskLevelNumToKey,
  resolveRiskPresentation,
  isAlertState,
  getChildEmoji,
  getComfortLevel,
}
