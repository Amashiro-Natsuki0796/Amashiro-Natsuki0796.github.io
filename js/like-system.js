/**
 * 作者卡片兼容处理
 *
 * 「标签」项已在模板中改为「字数」且不可点击（card_author.pug / sidebar.pug）。
 * 心形按钮的烟花特效见 heart-firework.js。
 *
 * 此文件只做一件事：兼容旧缓存页面。
 * 如果页面上仍渲染出可点击的「标签」项，把它改成不可点击的「字数」。
 */
(function () {
  'use strict'

  function fixWordCount() {
    var siteDataList = document.querySelectorAll('.site-data')
    if (!siteDataList.length) return

    for (var i = 0; i < siteDataList.length; i++) {
      var siteData = siteDataList[i]
      var anchors = siteData.querySelectorAll(':scope > a')
      if (anchors.length < 3) continue

      var second = anchors[1]
      var headline = second.querySelector('.headline')
      if (!headline || headline.textContent.trim() !== '标签') continue

      // 替换为不可点击的展示项
      var staticItem = document.createElement('div')
      staticItem.className = 'site-data-static'

      var h = document.createElement('div')
      h.className = 'headline'
      h.textContent = '字数'

      var num = document.createElement('div')
      num.className = 'length-num'
      num.textContent = (second.querySelector('.length-num') || {}).textContent || '0'

      staticItem.appendChild(h)
      staticItem.appendChild(num)
      siteData.replaceChild(staticItem, second)
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fixWordCount)
  } else {
    fixWordCount()
  }

  document.addEventListener('pjax:complete', function () {
    setTimeout(fixWordCount, 100)
  })
})()
