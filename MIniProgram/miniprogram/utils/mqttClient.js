const mqtt = require('./mqtt.min.js')

let client = null

const MQTT_URL = 'wxs://broker.emqx.io:8084/mqtt'

const TOPIC_STATUS = 'baby_guard/device01/status'
const TOPIC_EVENT = 'baby_guard/device01/event'
const TOPIC_COMMAND = 'baby_guard/device01/command'

function connectMqtt(callbacks = {}) {
  const {
    onConnect,
    onMessage,
    onError,
    onClose
  } = callbacks

  if (client) {
    try {
      client.end(true)
    } catch (e) {
      console.warn('关闭旧MQTT连接失败', e)
    }
    client = null
  }

  const options = {
    clientId: 'xiaotong_' + Date.now() + '_' + Math.random().toString(16).slice(2, 8),
    clean: true,
    keepalive: 60,
    connectTimeout: 10000,
    reconnectPeriod: 4000,
    protocolVersion: 4
  }

  console.log('[MQTT] 准备连接：', MQTT_URL)
  console.log('[MQTT] 连接参数：', options)

  client = mqtt.connect(MQTT_URL, options)

  client.on('connect', () => {
    console.log('[MQTT] 连接成功')

    client.subscribe(TOPIC_STATUS, { qos: 1 }, (err) => {
      if (err) {
        console.error('[MQTT] 订阅 status 失败：', err)
      } else {
        console.log('[MQTT] 已订阅：', TOPIC_STATUS)
      }
    })

    client.subscribe(TOPIC_EVENT, { qos: 1 }, (err) => {
      if (err) {
        console.error('[MQTT] 订阅 event 失败：', err)
      } else {
        console.log('[MQTT] 已订阅：', TOPIC_EVENT)
      }
    })

    if (typeof onConnect === 'function') {
      onConnect()
    }
  })

  client.on('message', (topic, message) => {
    let text = ''

    try {
      text = message.toString()
    } catch (e) {
      text = String(message)
    }

    console.log('[MQTT] 收到消息：', topic, text)

    if (typeof onMessage === 'function') {
      onMessage(topic, text)
    }
  })

  client.on('error', (err) => {
    console.error('[MQTT] 连接错误：', err)

    if (typeof onError === 'function') {
      onError(err)
    }
  })

  client.on('close', () => {
    console.log('[MQTT] 连接关闭')

    if (typeof onClose === 'function') {
      onClose()
    }
  })

  return client
}

function getClient() {
  return client
}

function isConnected() {
  return !!(client && client.connected)
}

function publishCommand(command) {
  if (!client || !client.connected) {
    console.warn('[MQTT] 未连接，无法发送命令：', command)
    return false
  }

  const payload = {
    command,
    timestamp: Math.floor(Date.now() / 1000)
  }

  client.publish(TOPIC_COMMAND, JSON.stringify(payload), { qos: 1 }, (err) => {
    if (err) {
      console.error('[MQTT] 命令发送失败：', err)
    } else {
      console.log('[MQTT] 命令发送成功：', payload)
    }
  })

  return true
}

module.exports = {
  connectMqtt,
  getClient,
  isConnected,
  publishCommand
}
