<script setup>
import { ref, onMounted, onUnmounted } from 'vue'

const time = ref('')      // HH:mm:ss
const date = ref('')      // YYYY-MM-DD
const wrap = ref(false)   // 两行显示开关
const bgColor = ref('#101418')
const fColor = ref('#e8eef4')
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
  const d = `${get('year')}-${get('month')}-${get('day')}`
  const t = `${get('hour')}:${get('minute')}:${get('second')}`
  if (t !== time.value) time.value = t
  if (d !== date.value) date.value = d
}

function applyDisplay(s) {
  if (!s) return
  if (typeof s.wrap === 'boolean') wrap.value = s.wrap
  if (typeof s.bgColor === 'string' && s.bgColor) bgColor.value = s.bgColor
  if (typeof s.fColor === 'string' && s.fColor) fColor.value = s.fColor
}

onMounted(async () => {
  tick()
  timer = setInterval(tick, 250)
  try {
    if (window.clock && window.clock.getSettings) applyDisplay(await window.clock.getSettings())
    if (window.clock && window.clock.onDisplayChanged) window.clock.onDisplayChanged(applyDisplay)
  } catch (e) {}
})
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <!-- 内部固定边距 2px：铺满计算基于去掉边距后的内容区域 -->
  <div class="stage" :style="{ background: bgColor }">
    <!-- 单行：YYYY-MM-DD HH:mm:ss 一行铺满 -->
    <svg v-if="!wrap" class="fill" viewBox="0 0 2000 300" preserveAspectRatio="none">
      <text x="1000" y="300" text-anchor="middle" textLength="2000" lengthAdjust="spacingAndGlyphs"
        font-family="Consolas, 'Segoe UI', monospace" font-size="426" :fill="fColor">{{ date }} {{ time }}</text>
    </svg>
    <!-- 两行：HH:mm:ss 一行、YYYY-MM-DD 一行，各自铺满自己所在的半区，互不影响 -->
    <template v-else>
      <svg class="fill" viewBox="0 0 2000 300" preserveAspectRatio="none">
        <text x="1000" y="300" text-anchor="middle" textLength="2000" lengthAdjust="spacingAndGlyphs"
          font-family="Consolas, 'Segoe UI', monospace" font-size="426" :fill="fColor">{{ time }}</text>
      </svg>
      <svg class="fill" viewBox="0 0 2000 300" preserveAspectRatio="none">
        <text x="1000" y="300" text-anchor="middle" textLength="2000" lengthAdjust="spacingAndGlyphs"
          font-family="Consolas, 'Segoe UI', monospace" font-size="426" :fill="fColor">{{ date }}</text>
      </svg>
    </template>
  </div>
</template>

<style>
html, body, #app { margin: 0; height: 100%; }
body {
  overflow: hidden;
  user-select: none;
  /* 无边框窗口保持可拖动 */
  -webkit-app-region: drag;
}
.stage {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding: 2px 3px 2px 2px;   /* 内边距：上2 右3 下2 左2，防文字截断 */
  display: flex;
  flex-direction: column;
  background: #101418;
}
/* 每一行独立占据一份高度（单行=全部，两行=各半），宽高两维独立拉伸铺满自己所在区域 */
.fill { flex: 1 1 0; min-height: 0; width: 100%; display: block; }
</style>
