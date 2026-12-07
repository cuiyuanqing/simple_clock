<script setup>
import { ref, onMounted, onUnmounted } from 'vue'

const time = ref('')
let timer = null

// 始终按中国标准时间 (Asia/Shanghai) 显示，不受系统本地时区影响
const fmt = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23'
})

function tick() {
  const parts = fmt.formatToParts(new Date())
  const get = (t) => (parts.find((p) => p.type === t) || {}).value || ''
  const next = `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`
  if (next !== time.value) time.value = next
}

onMounted(() => {
  tick()
  timer = setInterval(tick, 250)
})
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <!-- viewBox + preserveAspectRatio=none + textLength：宽和高两个方向独立拉伸，
       任意窗口比例（4:3 / 16:9 / 2:1 / 3:9 …）都一行铺满整个窗口，允许字形拉长压扁 -->
  <svg class="fill" viewBox="0 0 2000 300" preserveAspectRatio="none">
    <text x="1000" y="300" text-anchor="middle" textLength="2000" lengthAdjust="spacingAndGlyphs"
      font-family="Consolas, 'Segoe UI', monospace" font-size="426" fill="#e8eef4">{{ time }}</text>
  </svg>
</template>

<style>
html, body, #app { margin: 0; height: 100%; }
body {
  background: #101418;
  overflow: hidden;
  user-select: none;
  /* 无边框窗口保持可拖动 */
  -webkit-app-region: drag;
}
.fill { width: 100%; height: 100%; display: block; }
</style>
