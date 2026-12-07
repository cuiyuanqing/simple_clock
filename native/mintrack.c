// mintrack.c — 原生 WndProc 子类化：突破 Chromium 对无边框窗口强加的最小尺寸。
// Chromium 在 WM_WINDOWPOSCHANGING 里把窗口尺寸钳到含原生边框内边距的值（实测高约 39px、宽约 32px），
// 同时 WM_GETMINMAXINFO 的 ptMinTrackSize 也被同样钳制。这里在转发后把两个尺寸字段还原为
// 调用方请求值，让 minWidth/minHeight (10x10) 真正生效。纯 C 实现，不回调 JS。
#include <windows.h>
#include <stdio.h>

#define MAX_SUBCLASS 4

static struct {
  HWND hwnd;
  WNDPROC orig;
  int minW;
  int minH;
} g_sub[MAX_SUBCLASS];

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
      if (reqW >= g_sub[idx].minW) pos->cx = reqW;
      if (reqH >= g_sub[idx].minH) pos->cy = reqH;
    }
    return r;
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