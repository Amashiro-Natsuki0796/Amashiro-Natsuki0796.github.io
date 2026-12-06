/**
 * 看板娘交互（休息 / 点击穿透）
 *
 * 「休息」由单击看板娘本体触发：点击身体 → 滑出隐藏 + 状态栏提示，
 * 再点状态栏 → 看板娘回来。
 *
 * ── 为什么需要这个脚本 ────────────────────────────────────────
 * 1) 点击穿透：
 *   插件把 stage/canvas 设为 pointer-events: auto，覆盖整个舞台矩形，
 *   但模型只占其中约 30%，其余透明留白同样拦截点击，
 *   导致页面大片区域点不动（移动端尤其明显）。
 *   做法：stage/canvas 设为 none 让整块穿透，另外叠加一个只覆盖
 *   模型真实轮廓的「命中层」来接收点击。
 *
 * 2) 舞台动画残留：
 *   插件用 animation-fill-mode: forwards 播放滑入/滑出。
 *   滑出终值 translateY(130%) 会被固化到元素上，
 *   导致之后滑入时直接停在偏移位（约 351px），舞台被推出视口，
 *   表现为「看板娘没打开」或「恢复后消失」。
 *   做法：滑入动画结束后用 `animation: none !important` 强制清除，
 *   让元素回到静态基准位置（bottom: 0），与滑入完成态视觉一致。
 *
 * ── 坐标说明 ──────────────────────────────────────────────────
 * model.hitTest(x, y) 接收「相对 canvas 左上角的 CSS 像素」，
 * 不是 canvas 内部像素（实测两者可能相差 2 倍）。
 *
 * 注意：oh-my-live2d 注入的是 `const oml2d = OML2D.loadOml2d({...})`，
 * const 不会挂到 window 上，因此 _config.yml 用 `then` 选项
 * 把实例显式暴露为 window.__oml2d。
 */
(function () {
  'use strict'

  var STAGE_ID = 'oml2d-stage'
  var CANVAS_ID = 'oml2d-canvas'
  var STATUS_BAR_ID = 'oml2d-statusBar'
  var HITLAYER_ID = 'oml2d-hit-layer'

  var bound = false
  var resting = false
  var hitLayer = null
  var lastTapTime = 0
  var lastRestAt = 0

  function getInstance() {
    return window.__oml2d || window.oml2d
  }

  function getRestMessage(oml2d) {
    var statusBar = (oml2d.options && oml2d.options.statusBar) || {}
    return statusBar.restMessage || '看板娘休息中'
  }

  function getTransitionTime(oml2d) {
    return (oml2d && oml2d.options && oml2d.options.transitionTime) || 1000
  }

  // ===== 1. 让舞台整体可穿透 =====
  function makeStageTransparent() {
    var stage = document.getElementById(STAGE_ID)
    var canvas = document.getElementById(CANVAS_ID)
    if (stage) stage.style.pointerEvents = 'none'
    if (canvas) canvas.style.pointerEvents = 'none'
    // 状态栏仍需可点击
    var bar = document.getElementById(STATUS_BAR_ID)
    if (bar) bar.style.pointerEvents = 'auto'
  }

  // ===== 2. 计算模型可见轮廓 =====
  function computeVisibleBox(oml2d) {
    var model = oml2d.models && oml2d.models.model
    var canvas = document.getElementById(CANVAS_ID)
    if (!model || !canvas) return null

    var rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return null

    var minX = Infinity
    var minY = Infinity
    var maxX = -Infinity
    var maxY = -Infinity
    var found = false

    var stepX = Math.max(4, Math.ceil(rect.width / 40))
    var stepY = Math.max(4, Math.ceil(rect.height / 40))

    for (var y = 0; y <= rect.height; y += stepY) {
      for (var x = 0; x <= rect.width; x += stepX) {
        var hits = null
        try { hits = model.hitTest(x, y) } catch (e) { hits = null }
        if (hits && hits.length) {
          found = true
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }

    if (!found) {
      return { x: 0, y: 0, w: rect.width, h: rect.height }
    }

    var pad = 6
    minX = Math.max(0, minX - pad)
    minY = Math.max(0, minY - pad)
    maxX = Math.min(rect.width, maxX + pad)
    maxY = Math.min(rect.height, maxY + pad)

    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
  }

  // ===== 3. 命中层 =====
  function onHitLayerTap(oml2d, e) {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    if (resting) return

    var now = Date.now()
    if (now - lastTapTime < 300) return
    lastTapTime = now

    takeRest(oml2d)
  }

  function attachLayerEvents(oml2d) {
    if (!hitLayer || hitLayer.dataset.tapBound === '1') return
    hitLayer.dataset.tapBound = '1'
    var fn = function (e) { onHitLayerTap(oml2d, e) }
    hitLayer.addEventListener('pointerup', fn)
    hitLayer.addEventListener('touchend', fn)
    hitLayer.addEventListener('click', fn)
  }

  function ensureHitLayer(oml2d) {
    var stage = document.getElementById(STAGE_ID)
    var canvas = document.getElementById(CANVAS_ID)
    if (!stage || !canvas) return

    var box = computeVisibleBox(oml2d)
    if (!box || box.w <= 0 || box.h <= 0) return

    var rect = canvas.getBoundingClientRect()
    var stageRect = stage.getBoundingClientRect()

    if (!hitLayer || !hitLayer.isConnected) {
      hitLayer = document.createElement('div')
      hitLayer.id = HITLAYER_ID
      hitLayer.style.position = 'absolute'
      hitLayer.style.zIndex = '9999'
      hitLayer.style.cursor = 'pointer'
      hitLayer.style.pointerEvents = 'auto'
      stage.appendChild(hitLayer)
    }

    hitLayer.style.left = (rect.left - stageRect.left + box.x) + 'px'
    hitLayer.style.top = (rect.top - stageRect.top + box.y) + 'px'
    hitLayer.style.width = box.w + 'px'
    hitLayer.style.height = box.h + 'px'

    attachLayerEvents(getInstance())
  }

  // ===== 4. 动画残留清理 =====
  /* 插件用 animation-fill-mode: forwards，滑出终值会被固化。
   * 必须用 `animation: none !important` 才能覆盖，
   * 单纯清空 style.animationName 无效。
   * 覆盖后元素回到静态基准（bottom: 0），视觉等于滑入完成态。 */
  function stripAnimation() {
    var stage = document.getElementById(STAGE_ID)
    if (!stage) return
    var o = getInstance()
    // 收起时保留滑出终值（停在视口外），不能清理
    if (o && o.stage && o.stage.status === false) return

    stage.style.setProperty('animation', 'none', 'important')
    stage.style.transform = ''
    stage.style.opacity = ''
  }

  function scheduleStrip(oml2d) {
    var tt = getTransitionTime(oml2d)
    setTimeout(stripAnimation, tt + 60)
    setTimeout(stripAnimation, tt + 300)
    setTimeout(stripAnimation, tt + 800)
    setTimeout(stripAnimation, tt + 1500)
  }

  // ===== 5. 休息 / 恢复 =====
  function takeRest(oml2d) {
    if (resting) return
    resting = true
    lastRestAt = Date.now()

    try {
      if (typeof oml2d.clearTips === 'function') oml2d.clearTips()

      if (typeof oml2d.statusBarOpen === 'function') {
        oml2d.statusBarOpen(getRestMessage(oml2d))
      }
      if (typeof oml2d.setStatusBarClickEvent === 'function') {
        oml2d.setStatusBarClickEvent(function () {
          restore(oml2d)
        })
      }

      if (typeof oml2d.stageSlideOut === 'function') {
        oml2d.stageSlideOut()
      }
    } catch (err) {
      resting = false
      console.warn('[live2d] 触发休息失败：', err)
    }
  }

  function restore(oml2d) {
    try {
      /* 插件 slideOut() 是异步的：动画结束才把 status 置 false。
       * 若滑出未完成就 slideIn，会被插件后续收尾逻辑覆盖。
       * 这里等滑出完全结束再恢复。 */
      var tt = getTransitionTime(oml2d)
      var elapsed = Date.now() - lastRestAt
      if (elapsed < tt + 80) {
        setTimeout(function () { restore(oml2d) }, tt + 100 - elapsed)
        return
      }

      if (typeof oml2d.statusBarClose === 'function') oml2d.statusBarClose()
      if (typeof oml2d.statusBarClearEvents === 'function') {
        oml2d.statusBarClearEvents()
      }

      resting = false

      // 播放前清掉上轮动画终值，否则 slide-in 不会从头播放
      var stage = document.getElementById(STAGE_ID)
      if (stage) {
        stage.style.animationName = 'none'
        void stage.offsetWidth
      }

      if (typeof oml2d.stageSlideIn === 'function') {
        oml2d.stageSlideIn()
      }

      // 滑入结束后强制清除动画残留，确保舞台回到正常位置
      scheduleStrip(oml2d)

      // 命中层位置需要跟着更新
      setTimeout(function () {
        makeStageTransparent()
        ensureHitLayer(oml2d)
      }, tt + 200)
    } catch (err) {
      resting = false
      console.warn('[live2d] 恢复失败：', err)
    }
  }

  // ===== 6. 绑定 =====
  function bind(oml2d) {
    if (bound) return true
    bound = true

    ensureHitLayer(oml2d)
    attachLayerEvents(oml2d)

    // 初始加载同样要清掉滑入动画的残留
    scheduleStrip(oml2d)

    // 模型绘制矩阵需要几帧才稳定，轮廓要重试几次
    var tries = 0
    var retry = setInterval(function () {
      tries += 1
      ensureHitLayer(oml2d)
      if (hitLayer && hitLayer.isConnected && parseFloat(hitLayer.style.width) > 0) {
        clearInterval(retry)
      } else if (tries > 25) {
        clearInterval(retry)
      }
    }, 300)

    // 状态栏点击不冒泡到命中层
    var bar = document.getElementById(STATUS_BAR_ID)
    if (bar) {
      bar.addEventListener('pointerup', function (e) { e.stopPropagation() }, true)
    }

    return true
  }

  function tryBind() {
    if (bound) return true
    var oml2d = getInstance()
    var stage = document.getElementById(STAGE_ID)
    if (!oml2d || !stage) return false
    if (!oml2d.models || !oml2d.models.model) return false

    makeStageTransparent()
    return bind(oml2d)
  }

  function waitForLive2d() {
    if (tryBind()) return

    var tries = 0
    var timer = setInterval(function () {
      tries += 1
      if (tryBind() || tries > 200) clearInterval(timer)
    }, 200)
  }

  // 窗口尺寸变化后轮廓会变，重新计算
  var resizeTimer = null
  window.addEventListener('resize', function () {
    if (resizeTimer) clearTimeout(resizeTimer)
    resizeTimer = setTimeout(function () {
      var oml2d = getInstance()
      if (oml2d && bound) {
        makeStageTransparent()
        ensureHitLayer(oml2d)
      }
    }, 400)
  })

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', waitForLive2d)
  } else {
    waitForLive2d()
  }
})()
