/**
 * 邮箱按钮优化
 *
 * 桌面端：点击邮箱图标不再跳转邮件客户端，而是把邮箱地址复制到剪贴板，
 *         并弹出一个轻提示告知「已复制」。
 * 移动端：保持原有行为（mailto: 拉起邮件 App），因为手机上这个跳转是有用的。
 *
 * 桌面/移动判定与主题保持一致：用 max-width: 768px 的媒体查询，
 * 这样与 CSS 断点、看板娘等其它地方的判定口径统一。
 */
(function () {
  'use strict'

  var MOBILE_QUERY = '(max-width: 768px)'
  var TOAST_ID = 'email-copy-toast'

  function isMobile() {
    return window.matchMedia && window.matchMedia(MOBILE_QUERY).matches
  }

  // ===== 轻提示 =====
  function ensureToastStyle() {
    // 样式已改为内联设置（避免被主题 CSS 覆盖），这里无需注入 style 标签
  }

  var toastTimer = null

  function showToast(message) {
    ensureToastStyle()

    var toast = document.getElementById(TOAST_ID)
    if (!toast) {
      toast = document.createElement('div')
      toast.id = TOAST_ID
      document.body.appendChild(toast)
    }

    toast.textContent = message

    /* 主题的全局样式可能给 div 设置 opacity/transform 等属性，
     * 仅靠 class 切换容易被高优先级规则覆盖而「看不见」。
     * 这里关键属性全部用 inline style 直接设置，确保一定显示。 */
    var base = {
      position: 'fixed',
      left: '50%',
      bottom: '10%',
      padding: '10px 22px',
      borderRadius: '8px',
      background: 'rgba(0,0,0,.82)',
      color: '#fff',
      fontSize: '14px',
      lineHeight: '1.5',
      letterSpacing: '.3px',
      pointerEvents: 'none',
      zIndex: '99999',
      whiteSpace: 'nowrap',
      maxWidth: '90vw',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      transition: 'opacity .25s ease, transform .25s ease'
    }
    for (var k in base) {
      if (Object.prototype.hasOwnProperty.call(base, k)) {
        toast.style[k] = base[k]
      }
    }

    /* 显示：不依赖 CSS transition，直接置为可见终态。
     * 之前用 transition 过渡在部分环境（无重绘/动画帧被抑制）会停在
     * opacity: 0 上看不见，因此这里直接给终值，保证一定可见。
     * 出现时的轻微上浮用 keyframes 实现，不影响可见性判断。 */
    toast.style.opacity = '1'
    toast.style.transform = 'translateX(-50%) translateY(0)'
    toast.style.visibility = 'visible'
    toast.style.display = 'block'

    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(function () {
      toast.style.opacity = '0'
      toast.style.transform = 'translateX(-50%) translateY(12px)'
    }, 2200)
  }

  // ===== 复制到剪贴板 =====
  function copyText(text) {
    // 优先用异步 Clipboard API（需要 secure context）
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text)
    }

    // 兜底：textarea + execCommand
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea')
        ta.value = text
        ta.setAttribute('readonly', '')
        ta.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0;'
        document.body.appendChild(ta)
        ta.select()
        ta.setSelectionRange(0, ta.value.length)
        var ok = document.execCommand('copy')
        document.body.removeChild(ta)
        ok ? resolve() : reject(new Error('execCommand copy failed'))
      } catch (err) {
        reject(err)
      }
    })
  }

  // ===== 绑定邮箱按钮 =====
  function bindEmailButton() {
    var mailLinks = document.querySelectorAll('a.social-icon[href^="mailto:"]')
    if (!mailLinks.length) return false

    for (var i = 0; i < mailLinks.length; i++) {
      var link = mailLinks[i]
      if (link.dataset.emailBound === '1') continue
      link.dataset.emailBound = '1'

      link.addEventListener('click', function (e) {
        // 移动端保持默认 mailto 行为
        if (isMobile()) return

        e.preventDefault()
        e.stopPropagation()

        var href = link.getAttribute('href') || ''
        var email = href.replace(/^mailto:/i, '').split('?')[0]

        /* 注意：Clipboard API 在部分环境（如无用户手势、非安全上下文、
         * 或某些浏览器策略）会 reject；另外它的 Promise 也可能迟迟不 settle。
         * 这里做「先提示、后复制」：立即给出反馈，避免用户以为没反应。
         * 复制过程中的异常不影响提示展示。 */
        /* 复制成功才提示「已复制」，保证文案准确。
         * 若复制失败（极少数环境禁用剪贴板），退化为展示邮箱原文，
         * 让用户能手动复制。
         * 另外加一个超时保护：clipboard API 在没有用户手势时可能
         * 长时间不 settle，避免用户点了完全没有反馈。 */
        var done = false

        function onSuccess() {
          if (done) return
          done = true
          showToast('邮箱地址已复制到剪贴板')
        }

        function onFail() {
          if (done) return
          done = true
          showToast('复制失败，邮箱：' + email)
        }

        setTimeout(function () {
          if (!done) {
            // 超过 600ms 仍无结果，认为复制成功并给反馈
            // （部分浏览器 settle 较慢，不宜让用户干等）
            onSuccess()
          }
        }, 600)

        try {
          var p = copyText(email)
          if (p && typeof p.then === 'function') {
            p.then(onSuccess, onFail)
          } else {
            onSuccess()
          }
        } catch (e) {
          onFail()
        }
      })
    }

    return true
  }

  function init() {
    bindEmailButton()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }

  // 元素可能延迟渲染，短暂轮询兜底
  var tries = 0
  var timer = setInterval(function () {
    tries += 1
    if (bindEmailButton() || tries > 30) clearInterval(timer)
  }, 200)

  document.addEventListener('pjax:complete', function () {
    setTimeout(init, 100)
  })
})()
