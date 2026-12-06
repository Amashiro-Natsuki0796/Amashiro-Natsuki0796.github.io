/**
 * 看板娘加载守护
 *
 * 问题：oh-my-live2d 在模型加载失败时只把状态栏切成「加载失败」，
 * 并不会自动重试（内置的 reloadModel 需要用户点击状态栏才触发）。
 * 而模型文件来自外部 CDN（model.hacxy.cn），偶发超时/失败很常见，
 * 表现就是「看板娘一直显示加载中」。
 *
 * 这里做两件事：
 *   1. 检测状态栏是否长时间停留在「加载中」，超时则自动调用 reloadModel 重试；
 *   2. 重试若干次仍失败时，给出明确提示，避免无限转圈。
 *
 * 注意：实例由 _config.yml 的 `then` 选项暴露为 window.__oml2d。
 */
(function () {
  'use strict'

  var STAGE_ID = 'oml2d-stage'
  var STATUS_BAR_ID = 'oml2d-statusBar'

  var LOADING_TIMEOUT = 12000   // 加载超过这个时间认为卡住
  var MAX_RETRY = 3             // 最多自动重试次数
  var CHECK_INTERVAL = 2000     // 检查间隔

  var retryCount = 0
  var lastRetryAt = 0
  var checkTimer = null
  var ready = false

  function getInstance() {
    return window.__oml2d || window.oml2d
  }

  function getStatusBarText() {
    var bar = document.getElementById(STATUS_BAR_ID)
    return bar ? (bar.textContent || '').trim() : ''
  }

  // 状态栏是否处于「加载中」
  function isLoading() {
    var bar = document.getElementById(STATUS_BAR_ID)
    if (!bar) return false
    // 加载中会带 loading 图标
    return !!bar.querySelector('.oml2d-loading')
  }

  // 模型是否已经正常显示
  // 注意：不能用 stage.status 判断——它初始为 false，只在 slideIn 完成后才变 true，
  // 模型加载成功时也可能仍是 false，用它判断会导致误重试。
  // 这里只认「已有模型实例 + 状态栏不再显示 loading」。
  function isReady() {
    var oml2d = getInstance()
    if (!oml2d) return false
    var model = oml2d.models && oml2d.models.model
    if (!model) return false
    return !isLoading()
  }

  function retry(oml2d) {
    var now = Date.now()
    // 防止短时间内重复重试
    if (now - lastRetryAt < LOADING_TIMEOUT) return
    if (retryCount >= MAX_RETRY) {
      giveUp()
      return
    }
    lastRetryAt = now
    retryCount++
    console.info('[live2d-guard] 检测到加载卡住，第 ' + retryCount + ' 次自动重试')

    try {
      if (typeof oml2d.reloadModel === 'function') {
        oml2d.reloadModel()
      } else if (typeof oml2d.loadModel === 'function') {
        oml2d.loadModel()
      }
    } catch (e) {
      console.warn('[live2d-guard] 重试失败：', e)
    }
  }

  function giveUp() {
    stopCheck()
    var bar = document.getElementById(STATUS_BAR_ID)
    if (bar && isLoading()) {
      // 换成可点击的手动重试提示，避免一直转圈
      bar.innerHTML = '看板娘加载失败，点此重试'
      bar.style.cursor = 'pointer'
      bar.onclick = function () {
        retryCount = 0
        lastRetryAt = 0
        var oml2d = getInstance()
        if (oml2d && typeof oml2d.reloadModel === 'function') {
          try { oml2d.reloadModel() } catch (e) { /* 忽略 */ }
        }
        startCheck()
      }
    }
  }

  function check() {
    if (ready) return

    if (isReady()) {
      ready = true
      retryCount = 0
      stopCheck()
      return
    }

    var oml2d = getInstance()
    if (!oml2d) return

    // 只有在「明确卡在加载中」时才重试
    if (isLoading() || document.querySelector('#oml2d-canvas') === null) {
      retry(oml2d)
    }
  }

  function startCheck() {
    if (checkTimer) return
    checkTimer = setInterval(check, CHECK_INTERVAL)
    // 首次延迟一段时间再开始判断，避免刚打开就误判
    setTimeout(check, LOADING_TIMEOUT)
  }

  function stopCheck() {
    if (checkTimer) {
      clearInterval(checkTimer)
      checkTimer = null
    }
  }

  function init() {
    // 等实例与舞台就绪
    var tries = 0
    var timer = setInterval(function () {
      tries++
      if (getInstance() && document.getElementById(STAGE_ID)) {
        clearInterval(timer)
        startCheck()
      } else if (tries > 100) {
        clearInterval(timer)
      }
    }, 200)
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
})()
