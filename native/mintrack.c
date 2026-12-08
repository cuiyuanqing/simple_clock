// mintrack.c — 原生 WndProc 子类化：突破 Chromium 对无边框窗口强加的最小尺寸，
// 并为无边框窗口实现 2px 边缘拖拽缩放热区（WM_NCHITTEST）。
#include <windows.h>
#include <stdio.h>

#define MAX_SUBCLASS 4
#define DEBUG_LOG 1

static struct {
  HWND hwnd;
  WNDPROC orig;
  int minW;
  int minH;
} g_sub[MAX_SUBCLASS];

static void dbg(const char *fmt, ...) {
#ifdef DEBUG_LOG
  FILE *f = fopen("D:\\workspace\\simple_clock\\native\\ht-debug.log", "a");
  if (f) { va_list ap; va_start(ap, fmt); vfprintf(f, fmt, ap); va_end(ap); fclose(f); }
#endif
}

static LRESULT MinTrackHitTest(HWND hwnd, LPARAM lp, LRESULT fallback) {
  POINT pt;
  pt.x = (short)(lp & 0xFFFF);
  pt.y = (short)((lp >> 16) & 0xFFFF);
  RECT rc;
  if (!GetWindowRect(hwnd, &rc)) return -1; /* 未命中热区 */
  if (pt.x < rc.left || pt.x > rc.right || pt.y < rc.top || pt.y > rc.bottom) return -1; /* 未命中热区 */
  int w = rc.right - rc.left;
  int h = rc.bottom - rc.top;
  int band = 2; /* 固定 2px 热区（每边 2px，四角合计最多占 4px）*/
  int left = (pt.x - rc.left) < band;
  int right = (rc.right - pt.x) <= band; /* 右/下边外沿坐标差 1，<= 才是精确 2px */
  int top = (pt.y - rc.top) < band;
  int bottom = (rc.bottom - pt.y) <= band;
  if (left && top) return HTTOPLEFT;
  if (right && top) return HTTOPRIGHT;
  if (left && bottom) return HTBOTTOMLEFT;
  if (right && bottom) return HTBOTTOMRIGHT;
  if (left) return HTLEFT;
  if (right) return HTRIGHT;
  if (top) return HTTOP;
  if (bottom) return HTBOTTOM;
  return -1; /* 未命中热区 */
}

static LRESULT CALLBACK MinTrackWndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
  int idx = -1;
  for (int i = 0; i < MAX_SUBCLASS; i++) {
    if (g_sub[i].hwnd == hwnd) { idx = i; break; }
  }
  WNDPROC orig = (idx >= 0) ? g_sub[idx].orig : DefWindowProcW;
  if (msg == WM_WINDOWPOSCHANGING && idx >= 0 && lp) {
    WINDOWPOS *pos = (WINDOWPOS *)lp;
    int reqW = pos->cx, reqH = pos->cy;
    LRESULT r = CallWindowProcW(orig, hwnd, msg, wp, lp);
    if (!(pos->flags & SWP_NOSIZE)) {
      pos->cx = (reqW >= g_sub[idx].minW) ? reqW : g_sub[idx].minW;
      pos->cy = (reqH >= g_sub[idx].minH) ? reqH : g_sub[idx].minH;
    }
    return r;
  }
  if (msg == WM_NCHITTEST && idx >= 0) {
    LRESULT r = CallWindowProcW(orig, hwnd, msg, wp, lp);
    LRESULT res = MinTrackHitTest(hwnd, lp, r);
    if (res < 0) res = (r >= HTLEFT && r <= HTBOTTOMRIGHT) ? HTCAPTION : r; /* 超出 2px 热区：压掉原生缩放带，其余保持原值 */
    dbg("ht lp=%llx orig=%lld res=%lld\n", (unsigned long long)lp, (long long)r, (long long)res);
    return res;
  }
  LRESULT r = CallWindowProcW(orig, hwnd, msg, wp, lp);
  if (msg == WM_GETMINMAXINFO && idx >= 0 && lp) {
    MINMAXINFO *mmi = (MINMAXINFO *)lp;
    mmi->ptMinTrackSize.x = g_sub[idx].minW;
    mmi->ptMinTrackSize.y = g_sub[idx].minH;
  }
  return r;
}

__declspec(dllexport) void __stdcall InstallMinTrackFix(HWND hwnd, int minW, int minH) {
  for (int i = 0; i < MAX_SUBCLASS; i++) {
    if (g_sub[i].hwnd == NULL) {
      g_sub[i].hwnd = hwnd;
      g_sub[i].minW = minW;
      g_sub[i].minH = minH;
      g_sub[i].orig = (WNDPROC)SetWindowLongPtrW(hwnd, GWLP_WNDPROC, (LONG_PTR)MinTrackWndProc);
      dbg("install hwnd=%p orig=%p\n", (void *)hwnd, (void *)g_sub[i].orig);
      return;
    }
  }
}

__declspec(dllexport) void __stdcall RemoveMinTrackFix(HWND hwnd) {
  for (int i = 0; i < MAX_SUBCLASS; i++) {
    if (g_sub[i].hwnd == hwnd) {
      SetWindowLongPtrW(hwnd, GWLP_WNDPROC, (LONG_PTR)g_sub[i].orig);
      g_sub[i].hwnd = NULL;
      return;
    }
  }
}

__declspec(dllexport) int __stdcall IsInstalled(HWND hwnd) {
  for (int i = 0; i < MAX_SUBCLASS; i++) {
    if (g_sub[i].hwnd == hwnd) return 1;
  }
  return -1;
}

BOOL WINAPI DllMain(HINSTANCE inst, DWORD reason, LPVOID reserved) {
  (void)inst; (void)reserved;
  if (reason == DLL_PROCESS_DETACH) {
    for (int i = 0; i < MAX_SUBCLASS; i++) {
      if (g_sub[i].hwnd) SetWindowLongPtrW(g_sub[i].hwnd, GWLP_WNDPROC, (LONG_PTR)g_sub[i].orig);
    }
  }
  return TRUE;
}
