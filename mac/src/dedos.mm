// Tells the window when fingers touch the trackpad, how far they move and when they lift. The page only hears how far
// something scrolled, so it cannot know that the fingers are resting. Changes nothing about the events themselves.
// Build: build/dedos.sh
#import <AppKit/AppKit.h>
#include <node_api.h>

struct Ev { int phase; double dx, dy; long win; };
static napi_threadsafe_function go = nullptr;
static id monitor = nil;

static void call(napi_env env, napi_value cb, void *, void *data) {
  Ev *e = (Ev *)data;
  if (env && cb) {
    napi_value a[4], self;
    napi_create_int32(env, e->phase, &a[0]); napi_create_double(env, e->dx, &a[1]); napi_create_double(env, e->dy, &a[2]); napi_create_int64(env, e->win, &a[3]);
    napi_get_undefined(env, &self); napi_call_function(env, self, cb, 4, a, nullptr);
  }
  delete e;
}
static napi_value start(napi_env env, napi_callback_info info) {
  size_t n = 1; napi_value cb, name; napi_get_cb_info(env, info, &n, &cb, nullptr, nullptr);
  if (monitor || n < 1) return nullptr;
  napi_create_string_utf8(env, "fingers", NAPI_AUTO_LENGTH, &name);
  if (napi_create_threadsafe_function(env, cb, nullptr, name, 0, 1, nullptr, nullptr, nullptr, call, &go) != napi_ok) return nullptr;
  napi_unref_threadsafe_function(env, go);
  monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskScrollWheel handler:^NSEvent *(NSEvent *e) {
    if (e.phase != NSEventPhaseNone) {
      Ev *v = new Ev{ (int)e.phase, e.scrollingDeltaX * (e.hasPreciseScrollingDeltas ? 1 : 10), e.scrollingDeltaY, (long)e.windowNumber };
      if (!e.isDirectionInvertedFromDevice) v->dx = -v->dx;   // always the way the fingers go
      if (napi_call_threadsafe_function(go, v, napi_tsfn_nonblocking) != napi_ok) delete v;
    }
    return e;
  }];
  return nullptr;
}
NAPI_MODULE_INIT() { napi_value f; napi_create_function(env, "start", NAPI_AUTO_LENGTH, start, nullptr, &f); napi_set_named_property(env, exports, "start", f); return exports; }
