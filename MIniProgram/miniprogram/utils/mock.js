/**
 * Mock 数据 — 第一版演示用，后续替换为 MQTT / 云端接口
 */

const { RISK_LEVEL, RISK_LEVEL_NUM, HANDLE_STATUS } = require('./constants')

const DEFAULT_DEVICE_STATE = {
  deviceId: 'device01',
  deviceStatus: 'online',
  childStatus: 'quiet',
  temperature: 24.5,
  humidity: 55,
  risk_level: RISK_LEVEL_NUM.NORMAL,
  risk_score: 12,
  privacyMode: false,
  lastUpdateTime: '',
  videoUrl: '',
  mqttConnected: false,
  mqttStatus: 'idle',
}

const MOCK_ALERTS = [
  {
    id: 'alert_001',
    type: 'fall',
    riskLevel: RISK_LEVEL.EMERGENCY,
    time: '2026-05-26 14:32:18',
    confidence: 0.92,
    message: '检测到剧烈晃动，疑似跌倒，请立即查看',
    handleStatus: HANDLE_STATUS.PENDING,
  },
  {
    id: 'alert_002',
    type: 'cry',
    riskLevel: RISK_LEVEL.WARNING,
    time: '2026-05-26 13:15:42',
    confidence: 0.85,
    message: '检测到持续哭闹，持续时间约 3 分钟',
    handleStatus: HANDLE_STATUS.HANDLED,
  },
  {
    id: 'alert_003',
    type: 'leave',
    riskLevel: RISK_LEVEL.FOLLOW,
    time: '2026-05-26 11:08:05',
    confidence: 0.78,
    message: '儿童离开安全区域边界',
    handleStatus: HANDLE_STATUS.HANDLED,
  },
  {
    id: 'alert_004',
    type: 'temperature',
    riskLevel: RISK_LEVEL.FOLLOW,
    time: '2026-05-26 09:22:33',
    confidence: 0.71,
    message: '室温偏高，当前 28.5°C',
    handleStatus: HANDLE_STATUS.IGNORED,
  },
  {
    id: 'alert_005',
    type: 'stranger',
    riskLevel: RISK_LEVEL.WARNING,
    time: '2026-05-25 18:45:12',
    confidence: 0.88,
    message: '检测到未登记人员进入监控区域',
    handleStatus: HANDLE_STATUS.HANDLED,
  },
  {
    id: 'alert_006',
    type: 'humidity',
    riskLevel: RISK_LEVEL.NORMAL,
    time: '2026-05-25 16:30:00',
    confidence: 0.65,
    message: '湿度略低，建议开启加湿器',
    handleStatus: HANDLE_STATUS.IGNORED,
  },
]

module.exports = {
  DEFAULT_DEVICE_STATE,
  MOCK_ALERTS,
}
