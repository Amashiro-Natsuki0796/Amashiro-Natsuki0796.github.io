/**
 * 心形按钮 → 烟花特效
 *
 * 只由心形按钮触发，不会因为点击页面其它地方而播放。
 * （主题自带的 butterfly-extsrc 烟花库在 document 上注册全局
 *  mousedown 监听，会导致点任意位置都爆炸，因此这里不用它。）
 *
 * 实现：单个 canvas + 请求动画帧，粒子按下标复用，避免频繁分配。
 */
(function () {
  'use strict'

  var HOST_ID = 'heart-firework-layer'

  // ===== 粒子参数 =====
  var COLORS = ['#ff6b9d', '#ff9a3c', '#ffd93d', '#6bcB77', '#4d96ff', '#c77dff', '#ff5d8f']
  var PARTICLES_PER_BURST = 90      // 单次爆炸粒子数
  var GRAVITY = 0.045               // 重力
  var DRAG = 0.972                  // 空气阻力
  var FRICTION = 0.985              // 闪烁衰减

  var canvas = null
  var ctx = null
  var particles = []
  var rafId = 0
  var running = false
  var dpr = 1

  function ensureCanvas() {
    if (canvas) return

    canvas = document.createElement('canvas')
    canvas.id = HOST_ID
    canvas.style.cssText =
      'position:fixed;inset:0;width:100%;height:100%;' +
      'pointer-events:none;z-index:9999;'
    document.body.appendChild(canvas)
    ctx = canvas.getContext('2d')
    resize()
    window.addEventListener('resize', resize)
  }

  function resize() {
    if (!canvas) return
    dpr = window.devicePixelRatio || 1
    canvas.width = Math.floor(window.innerWidth * dpr)
    canvas.height = Math.floor(window.innerHeight * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  // 单个粒子
  function spawn(x, y) {
    var angle = Math.random() * Math.PI * 2
    // 速度分层，让爆炸更有层次
    var speed = 1.6 + Math.random() * 5.2
    var color = COLORS[(Math.random() * COLORS.length) | 0]

    return {
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1,
      // 寿命越短越先消失，形成拖尾层次
      decay: 0.008 + Math.random() * 0.014,
      size: 1 + Math.random() * 1.8,
      color: color,
      // 少量粒子带拖尾
      trail: Math.random() < 0.35
    }
  }

  function burst(x, y) {
    ensureCanvas()

    for (var i = 0; i < PARTICLES_PER_BURST; i++) {
      // 按下标复用，避免持续 create 对象
      var p = spawn(x, y)
      if (particles.length < 600) {
        particles.push(p)
      } else {
        particles[(Math.random() * particles.length) | 0] = p
      }
    }

    if (!running) {
      running = true
      rafId = requestAnimationFrame(loop)
    }
  }

  function loop() {
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr)

    var alive = 0

    for (var i = 0; i < particles.length; i++) {
      var p = particles[i]
      if (!p || p.life <= 0) continue

      // 物理更新
      p.vx *= DRAG
      p.vy = p.vy * DRAG + GRAVITY
      p.x += p.vx
      p.y += p.vy
      p.life -= p.decay

      if (p.life <= 0) {
        p.life = 0
        continue
      }

      alive++

      // 尾部拖线，让动效更细腻
      if (p.trail) {
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(p.x - p.vx * 1.6, p.y - p.vy * 1.6)
        ctx.strokeStyle = p.color
        ctx.globalAlpha = Math.max(0, p.life * 0.55)
        ctx.lineWidth = p.size * 0.7
        ctx.lineCap = 'round'
        ctx.stroke()
      }

      // 主体
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2, false)
      ctx.globalAlpha = p.life
      // 部分粒子发光
      ctx.fillStyle = p.color
      ctx.fill()

      // 最后阶段闪烁
      if (p.life < 0.35) {
        ctx.globalAlpha = p.life * (0.4 + Math.random() * 0.6)
      }
    }

    ctx.globalAlpha = 1

    if (alive > 0) {
      rafId = requestAnimationFrame(loop)
    } else {
      running = false
      particles.length = 0
      ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr)
    }
  }

  // ===== 绑定心形按钮 =====
  function bind() {
    var socialIcons = document.querySelector('.card-info-social-icons')
    if (!socialIcons) return false

    var heartIcon = socialIcons.querySelector('i[class*="fa-heart"]')
    if (!heartIcon) return false

    var button = heartIcon.parentElement
    if (!button || button.dataset.fireworksBound === 'true') return true
    button.dataset.fireworksBound = 'true'

    button.title = '点我放烟花'

    button.addEventListener('click', function (e) {
      e.preventDefault()
      e.stopPropagation()

      heartIcon.classList.add('liked')
      setTimeout(function () { heartIcon.classList.remove('liked') }, 500)

      var rect = button.getBoundingClientRect()
      // 从心形正上方炸开
      burst(rect.left + rect.width / 2, rect.top + rect.height / 2)
    })

    return true
  }

  function init() {
    bind()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }

  // 元素可能延迟渲染
  var timer = setInterval(function () {
    if (bind()) clearInterval(timer)
  }, 200)
  setTimeout(function () { clearInterval(timer) }, 6000)

  document.addEventListener('pjax:complete', function () {
    setTimeout(init, 100)
  })
})()
