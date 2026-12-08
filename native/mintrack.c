// mintrack.c -- native WndProc subclass to force tiny min sizes on the
// frameless Electron window and implement 2px edge drag-resize hot zones
// (WM_NCHITTEST). Since v3 it also intercepts WM_NCLBUTTONDOWN on resize
// edges (HTLEFT..HTBOTTOMRIGHT) and runs its OWN modal resize loop so the
// interactive drag is not limited by the system SC_SIZE min-track floor
// (48x39 for captioned/thickframed windows), which ignores WM_GETMINMAXINFO.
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
  if (!GetWindowRect(hwnd, &rc)) return -1; /* not on this window */
  if (pt.x < rc.left || pt.x > rc.right || pt.y < rc.top || pt.y > rc.bottom) return -1;
  int band = 2; /* fixed 2px hot zone on every edge; corners take 4px */
  int left = (pt.x - rc.left) < band;
  int right = (rc.right - pt.x) <= band; /* right/bottom use <= to keep exact 2px */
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
  return -1; /* not on an edge */
}

/* Own modal resize loop: replaces DefWindowProc's SC_SIZE loop, whose
 * min-track floor (48x39 here) ignores our WM_GETMINMAXINFO override. */
static void RunOwnResizeLoop(HWND hwnd, int ht, int minW, int minH) {
  RECT a;
  if (!GetWindowRect(hwnd, &a)) return;
  int ax = a.left, ay = a.top, ar = a.right, ab = a.bottom;
  dbg("ownloop start ht=%d anchor=(%d,%d,%d,%d)\n", ht, ax, ay, ar, ab);
  DWORD start = GetTickCount();
  for (;;) {
    if (!(GetAsyncKeyState(VK_LBUTTON) & 0x8000)) break;
    if (GetTickCount() - start > 60000) break;
    if (GetAsyncKeyState(VK_ESCAPE) & 0x8000) {
      SetWindowPos(hwnd, 0, ax, ay, ar - ax, ab - ay, SWP_NOZORDER | SWP_NOACTIVATE);
      break;
    }
    POINT pt;
    if (!GetCursorPos(&pt)) break;
    int L = ax, T = ay, R = ar, B = ab;
    switch (ht) {
      case HTLEFT:       L = pt.x; break;
      case HTRIGHT:      R = pt.x + 1; break;
      case HTTOP:        T = pt.y; break;
      case HTBOTTOM:     B = pt.y + 1; break;
      case HTTOPLEFT:    L = pt.x; T = pt.y; break;
      case HTTOPRIGHT:   R = pt.x + 1; T = pt.y; break;
      case HTBOTTOMLEFT: L = pt.x; B = pt.y + 1; break;
      case HTBOTTOMRIGHT:R = pt.x + 1; B = pt.y + 1; break;
      default: return;
    }
    /* clamp to min size, keeping the non-grabbed sides fixed */
    if (R - L < minW) {
      if (ht == HTRIGHT || ht == HTTOPRIGHT || ht == HTBOTTOMRIGHT) R = L + minW;
      else L = R - minW;
    }
    if (B - T < minH) {
      if (ht == HTBOTTOM || ht == HTBOTTOMLEFT || ht == HTBOTTOMRIGHT) B = T + minH;
      else T = B - minH;
    }
    SetWindowPos(hwnd, 0, L, T, R - L, B - T, SWP_NOZORDER | SWP_NOACTIVATE);
    MSG m;
    while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) {
      TranslateMessage(&m);
      DispatchMessageW(&m);
    }
    Sleep(8);
  }
  MSG m;
  while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) {
    TranslateMessage(&m);
    DispatchMessageW(&m);
  }
  RECT f;
  GetWindowRect(hwnd, &f);
  dbg("ownloop end rect=(%d,%d,%d,%d)\n", f.left, f.top, f.right, f.bottom);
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
  if (msg == WM_NCLBUTTONDOWN && idx >= 0 && wp >= HTLEFT && wp <= HTBOTTOMRIGHT) {
    /* fallback: own loop if NC button-down ever reaches us */
    dbg("nclb ht=%d\n", (int)wp);
    RunOwnResizeLoop(hwnd, (int)wp, g_sub[idx].minW, g_sub[idx].minH);
    return 0;
  }
  if (msg == WM_SYSCOMMAND && idx >= 0 && lp != 0 && (wp & 0xFFF0) == SC_SIZE) {
    UINT wmsz = (UINT)(wp & 0xF);
    if (wmsz >= 1 && wmsz <= 8) {
      /* border drag arrives as SC_SIZE|WMSZ without WM_NCLBUTTONDOWN;
       * run own loop instead of the system SC_SIZE loop (no 48x39 floor).
       * HT code = WMSZ + 9 (same 1..8 order). */
      dbg("scsize wmsz=%d\n", (int)wmsz);
      RunOwnResizeLoop(hwnd, (int)wmsz + 9, g_sub[idx].minW, g_sub[idx].minH);
      return 0;
    }
  }
  if (msg == WM_SIZING && idx >= 0 && lp) {
    RECT *rcs = (RECT *)lp;
    dbg("sizing edge=%d rect=(%ld,%ld,%ld,%ld)\n", (int)wp, rcs->left, rcs->top, rcs->right, rcs->bottom);
  }
  if (msg == WM_NCHITTEST && idx >= 0) {
    LRESULT r = CallWindowProcW(orig, hwnd, msg, wp, lp);
    LRESULT res = MinTrackHitTest(hwnd, lp, r);
    if (res < 0) res = (r >= HTLEFT && r <= HTBOTTOMRIGHT) ? HTCAPTION : r; /* suppress native bands outside the 2px zone */
    dbg("ht lp=%llx orig=%lld res=%lld\n", (unsigned long long)lp, (long long)r, (long long)res);
    return res;
  }
  LRESULT r = CallWindowProcW(orig, hwnd, msg, wp, lp);
  if (msg == WM_GETMINMAXINFO && idx >= 0 && lp) {
    MINMAXINFO *mmi = (MINMAXINFO *)lp;
    dbg("mmi wp=%llx pre=(%ld,%ld) max=(%ld,%ld) -> (%d,%d)\n", (unsigned long long)wp,
        mmi->ptMinTrackSize.x, mmi->ptMinTrackSize.y,
        mmi->ptMaxTrackSize.x, mmi->ptMaxTrackSize.y,
        g_sub[idx].minW, g_sub[idx].minH);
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
