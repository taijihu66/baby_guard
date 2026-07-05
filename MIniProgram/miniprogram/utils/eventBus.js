/**
 * 轻量事件总线 — 用于 MQTT 消息与页面间通信
 */

var listeners = {}

function on(event, handler) {
  if (!listeners[event]) listeners[event] = []
  listeners[event].push(handler)
}

function off(event, handler) {
  if (!listeners[event]) return
  if (!handler) {
    listeners[event] = []
    return
  }
  listeners[event] = listeners[event].filter(function (fn) {
    return fn !== handler
  })
}

function emit(event, data) {
  var handlers = listeners[event] || []
  handlers.forEach(function (fn) {
    try {
      fn(data)
    } catch (e) {
      console.error('[eventBus]', event, e)
    }
  })
}

module.exports = {
  on: on,
  off: off,
  emit: emit,
}
