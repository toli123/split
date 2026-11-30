#!/usr/bin/env python3
"""End-to-end smoke test: drives the real app in headless Firefox.

Usage: python3 tests/smoke.py [screenshot_dir]
Starts its own static server on port 8765.
"""
import http.server
import os
import socketserver
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from marionette import Browser  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "tests", "shots")
os.makedirs(OUT, exist_ok=True)
PORT = 8765


class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass


socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), Quiet)
threading.Thread(target=srv.serve_forever, daemon=True).start()

b = Browser()
fails = []


def check(cond, msg):
    print(("  ok   " if cond else "  FAIL ") + msg)
    if not cond:
        fails.append(msg)


def wait(expr, timeout=8):
    end = time.time() + timeout
    while time.time() < end:
        if b.js(f"return !!({expr})"):
            return True
        time.sleep(0.1)
    return False


def go(h):
    b.js("location.hash = arguments[0]", h)
    time.sleep(0.25)


def click(sel, nth=0):
    ok = b.js("""const els = document.querySelectorAll(arguments[0]); const el = els[arguments[1]];
      if (!el) return false; el.click(); return true;""", sel, nth)
    if not ok:
        fails.append(f"click: no element {sel} [{nth}]")
        print(f"  FAIL click {sel} [{nth}]")
    time.sleep(0.3)
    return ok


def fill(sel, value, nth=0):
    ok = b.js("""const el = document.querySelectorAll(arguments[0])[arguments[2]]; if (!el) return false;
      el.value = arguments[1]; el.dispatchEvent(new Event('input', {bubbles: true}));
      el.dispatchEvent(new Event('change', {bubbles: true})); return true;""", sel, str(value), nth)
    if not ok:
        fails.append(f"fill: no element {sel}")
        print(f"  FAIL fill {sel}")
    return ok


def submit(sel):
    b.js("document.querySelector(arguments[0]).requestSubmit()", sel)
    time.sleep(0.4)


def text(sel="#view"):
    return b.js("const e = document.querySelector(arguments[0]); return e ? e.innerText : ''", sel) or ""


def page(code):
    """Run async JS inside the page itself (same module instances as the app) and return its value."""
    b.js("""delete document.documentElement.dataset.r;
      const s = document.createElement('script'); s.type = 'module';
      s.textContent = `try { const r = await (async () => { ${arguments[0]} })();
          document.documentElement.dataset.r = JSON.stringify({v: r ?? null}); }
        catch (e) { document.documentElement.dataset.r = JSON.stringify({e: String(e && e.stack || e)}); }`;
      document.head.append(s); s.remove();""", code)
    if not wait("document.documentElement.dataset.r", 15):
        raise RuntimeError("page script did not finish")
    import json
    res = json.loads(b.js("return document.documentElement.dataset.r"))
    if "e" in res:
        raise RuntimeError("page script failed: " + res["e"])
    return res["v"]


def hook_errors():
    b.js("""const s = document.createElement('script');
      s.textContent = `window.__errs = []; const push = (m) => { window.__errs.push(m); document.documentElement.dataset.errs = JSON.stringify(window.__errs); };
        window.addEventListener('error', e => push(String(e.message)));
        window.addEventListener('unhandledrejection', e => push('rejection: ' + (e.reason && e.reason.message || e.reason)));
        const ce = console.error; console.error = (...a) => { push(a.map(x => x && x.stack || String(x)).join(' ')); ce(...a); };`;
      document.head.append(s); s.remove();""")


all_errors = []


def errors():
    import json
    all_errors.extend(json.loads(b.js("return document.documentElement.dataset.errs || '[]'")))
    return all_errors


def shot(name):
    time.sleep(0.25)
    b.shot(os.path.join(OUT, name + ".png"))


try:
    b.get(f"http://127.0.0.1:{PORT}/index.html")
    hook_errors()
    print("boot")
    check(wait("document.querySelector('#tabs a')"), "app boots and renders tabs")
    check("Training" in text(), "today screen shows training card")
    shot("01-today-empty")

    print("settings / targets")
    go("#/settings")
    fill("[name=age]", 21); fill("[name=heightCm]", 180); fill("[name=weight]", 78)
    b.js("document.querySelector('[name=goalType]').value = 'bulk'")
    submit("form[data-submit=profile-save]")
    goals = page("return (await import('./js/ui.js')).settings().goals")
    check(goals["kcal"] > 2400 and goals["protein"] == 140, f"targets calculated: {goals}")
    shot("02-settings")

    print("seed history (three earlier weeks)")
    seeded = page("""
        const [st, u, lib] = await Promise.all([import('./js/store.js'), import('./js/util.js'), import('./js/views/library.js')]);
        const today = u.todayStr(), ws = u.weekStart(today);
        const mk = (id, date, dayType, items, start, end) => st.put('workouts', {id, date, dayType, start, end, notes: '', finished: true, items});
        const s = (w, r) => ({w, r, done: true});
        const upperA = ['Barbell_Bench_Press_-_Medium_Grip', 'Wide-Grip_Lat_Pulldown', 'Dumbbell_Shoulder_Press', 'Seated_Cable_Rows', 'Barbell_Curl', 'Triceps_Pushdown'];
        const lower = ['Barbell_Squat', 'Romanian_Deadlift', 'Leg_Press', 'Lying_Leg_Curls', 'Standing_Calf_Raises'];
        const base = {Barbell_Squat: 80, Romanian_Deadlift: 70, Leg_Press: 140, 'Barbell_Bench_Press_-_Medium_Grip': 60, 'Wide-Grip_Lat_Pulldown': 55};
        for (let k = 3; k >= 1; k--) {
          const mon = u.addDays(ws, -7 * k), bump = (3 - k) * 2.5;
          mk('sa' + k, mon, 'upperA', upperA.map(e => ({exId: e, sets: [s((base[e] || 20) + bump, 8), s((base[e] || 20) + bump, 8), s((base[e] || 20) + bump, 6 + (3 - k))]})), '18:00', '19:05');
          mk('sl' + k, u.addDays(mon, 2), 'lower', lower.map(e => ({exId: e, sets: [s((base[e] || 40) + bump * 2, 8), s((base[e] || 40) + bump * 2, 7)]})), '18:10', '19:00');
          mk('sb' + k, u.addDays(mon, 4), 'upperB', upperA.slice(0, 4).map(e => ({exId: e, sets: [s((base[e] || 20) + bump, 10), s((base[e] || 20) + bump, 9)]})), null, null);
        }
        lib.setPlan('lower', lower.map(e => ({exId: e, sets: 3})));
        for (let i = 1; i <= 20; i++) {
          const d = u.addDays(today, -i);
          st.setDay(d, {steps: 4000 + ((i * 2731) % 7000), ...(i % 2 ? {weight: +(78 - i * 0.12).toFixed(1)} : {})});
          st.put('food', {id: 'f' + i, date: d, meal: 'lunch', foodId: null, name: 'Seed', brand: '', grams: null, kcal: 2100 + ((i * 397) % 700), p: 110 + ((i * 13) % 50), c: 250, f: 70, t: i});
        }
        return st.all('workouts').length;""")
    check(seeded == 9, f"seeded {seeded} workouts")

    print("train")
    go("#/train")
    check("This week" in text() and "Upper A" in text(), "train home lists the split")
    check("history" in text().lower() and "Bench" in text(), "history shows seeded workouts")
    shot("03-train")
    click("[data-act=w-start][data-day=upperA]")
    check(wait("location.hash.startsWith('#/w/')"), "starting Upper A opens a workout")
    check("No exercises yet" in text(), "empty workout prompts to add exercises")
    click("[data-act=w-add]")
    check(wait("document.querySelector('.group-card')"), "picker shows muscle groups")
    order = b.js("return [...document.querySelectorAll('.group-card b')].map(e => e.textContent)")
    check(order[-1] == "Legs" and order[0] == "Chest", f"upper day lists upper groups first: {order}")
    shot("04-pick-groups")
    click(".group-card", 0)  # chest -> direct list
    check(wait("document.querySelector('.ex-row')"), "chest opens straight to exercises")
    check("Incline Barbell Bench Press" in text(), "chest list has bench variants")
    shot("05-pick-chest")
    click("[data-act=pick-sub][data-s=mid]")
    check(b.js("return document.querySelector('.ex-row b').textContent") == "Barbell Bench Press", "mid chest filter")
    click("[data-act=pick-add]", 0)
    click("[data-act=pick-equip][data-e=machine]")
    check("Pec Deck" in text() and "Dumbbell Fly" not in text(), "equipment filter works")
    click("[data-act=nav-back]")
    check(wait("document.querySelector('.group-card')"), "back returns to groups")
    click("a.group-card[href='#/pick/arms']")
    check(wait("document.querySelector('.sub-card')"), "arms shows sub-muscles")
    check("Biceps" in text() and "Triceps" in text() and "Forearms" in text(), "arms subs listed")
    shot("06-pick-arms")
    click("a.sub-card[href='#/pick/arms/biceps']")
    wait("document.querySelector('.ex-row')")
    click("[data-act=pick-add][data-id=Barbell_Curl]")
    click(".ex-row a.ex-main", 2)
    check(wait("document.querySelector('.flip')"), "exercise detail opens with photos")
    check("How to do it" in text() and "Equipment" in text(), "detail shows equipment and instructions")
    shot("07-exercise")
    click("[data-act=ex-add]")
    check(wait("location.hash.startsWith('#/w/')"), "add from detail returns to the workout")
    n_items = b.js("return document.querySelectorAll('.exc').length")
    check(n_items == 3, f"workout now has 3 exercises ({n_items})")
    check("Last time" in text() and "Stay at" in text() or "Go up" in text(), "shows last performance and progression hint")

    print("log sets")
    ph = b.js("return document.querySelector('.set-row:not(.set-head) input').placeholder")
    check(ph not in ("", "–"), f"weight placeholder comes from history ({ph})")
    click("[data-act=set-done]", 0)  # accept placeholder values
    check(b.js("return document.querySelector('.set-row.done') !== null"), "tick marks set done with last values")
    check(b.js("return document.querySelector('#rest').classList.contains('show')"), "rest timer starts")
    shot("08-workout")
    click("[data-act=rest-skip]")
    fill("[data-input=set-w][data-i='0'][data-j='1']", 65); fill("[data-input=set-r][data-i='0'][data-j='1']", 7)
    click("[data-act=set-done][data-i='0'][data-j='1']")
    click("[data-act=rest-skip]")
    fill("[data-input=set-w][data-i='1'][data-j='0']", 25); fill("[data-input=set-r][data-i='1'][data-j='0']", 12)
    click("[data-act=set-add][data-i='1']")
    n_sets = b.js("return document.querySelectorAll('.exc:nth-of-type(2) .set-row:not(.set-head)').length")
    click("[data-act=set-del][data-i='1'][data-j='3']")
    check("sets" in text("#w-sum"), "summary line updates: " + text("#w-sum"))
    click("[data-act=w-edit]", 0)
    check(wait("document.querySelector('#sheet-root.open [name=start]')"), "details sheet opens with optional times")
    shot("09-workout-details")
    click("[data-act=sheet-close]")
    wait("!document.querySelector('#sheet-root.open')")
    click("[data-act=w-finish]")
    check(wait("document.querySelector('.finish')"), "finish sheet opens")
    check("forgot to tick" in text(".finish") and "plan" in text(".finish"), "finish offers to count unticked sets and save plan")
    shot("10-finish")
    click("[data-act=w-finish-ok]")
    check(wait("location.hash === '#/train'"), "finishing returns to Train")
    plan = page("return (await import('./js/views/library.js')).getPlan('upperA').length")
    check(plan == 3, f"plan saved from workout ({plan} exercises)")
    check("done Today" in text(), "week list shows Upper A done today")
    shot("11-train-after")

    print("plans")
    go("#/plan")
    check("Barbell Bench Press" in text(), "plans overview lists the saved plan")
    go("#/plan/lower")
    check(wait("document.querySelector('.plan-row')"), "lower plan opens")
    click("[data-act=plan-sets][data-i='0'][data-d='1']")
    check("4 sets" in text(), "set stepper changes planned sets")
    shot("12-plan")
    go("#/train")
    click("[data-act=w-start][data-day=lower]")
    wait("location.hash.startsWith('#/w/')")
    check(b.js("return document.querySelectorAll('.exc').length") == 5, "starting Lower loads the plan")
    check(b.js("return document.querySelectorAll('.exc:first-of-type .set-row:not(.set-head)').length") == 4, "planned set count respected")
    shot("13-lower-loaded")
    click("[data-act=w-menu]")
    wait("document.querySelector('#sheet-root.open')")
    click("[data-act=w-delete]")
    wait("document.querySelector('[data-act=confirm-ok]')")
    click("[data-act=confirm-ok]")
    check(wait("location.hash === '#/train'"), "deleting a workout returns to Train")

    print("library browse + custom exercise")
    click("[data-act=lib-open]")
    wait("document.querySelector('.group-card')")
    fill("[data-input=pick-search]", "leg press")
    check("Leg Press" in text("#pick-results"), "search finds exercises")
    fill("[data-input=pick-search]", "")
    click("[data-act=custom-new]")
    wait("document.querySelector('#sheet-root.open [name=name]')")
    fill("#sheet-root [name=name]", "Lateral raise machine")
    b.js("document.querySelector('#sheet-root [name=tag]').value = 'shoulders/side'")
    submit("form[data-submit=custom-save]")
    go("#/pick/shoulders/side")
    check("Lateral raise machine" in text(), "custom exercise appears in its muscle list")
    go("#/pick/legs")
    shot("14-legs-subs")

    print("food")
    go("#/food")
    check("Breakfast" in text() and "kcal left" in text(), "food diary renders")
    click("a.add-food", 0)
    check(wait("document.querySelector('#food-q')"), "add food screen opens")
    shot("15-food-add")
    fill("#food-q", "chicken")
    check("Chicken breast" in text("#food-results"), "local food search")
    click("#food-results [data-act=food-pick]", 0)
    check(wait("document.querySelector('#sheet-root.open [name=grams]')"), "portion sheet opens")
    fill("#sheet-root [name=grams]", 200)
    check("330" in text("#portion-prev"), "portion preview recalculates: " + text("#portion-prev"))
    shot("16-portion")
    submit("form[data-submit=food-add]")
    check(wait("location.hash.startsWith('#/food') && !location.hash.includes('add')"), "adding food returns to the diary")
    check("Chicken breast" in text() and "330" in text(), "entry listed with calories")
    check("Fill the gap" in text(), "fill-the-gap suggestions appear")
    go("#/food-add/" + b.js("return new Date().toLocaleDateString('sv')") + "/lunch")
    wait("document.querySelector('#food-q')")
    click("[data-act=quick-open]")
    wait("document.querySelector('#sheet-root.open [name=kcal]')")
    fill("#sheet-root [name=kcal]", 650); fill("#sheet-root [name=p]", 35)
    submit("form[data-submit=quick-save]")
    wait("!location.hash.includes('add')")
    click("[data-act=water][data-d='1']"); click("[data-act=water][data-d='1']")
    check("2 / 8 glasses" in text(), "water counter")
    shot("17-food")
    click("[data-act=entry-edit]", 0)
    wait("document.querySelector('#sheet-root.open')")
    shot("18-entry-edit")
    click("[data-act=sheet-close]")
    wait("!document.querySelector('#sheet-root.open')")
    click("[data-act=food-day][data-d='-1']")
    check("Yesterday" in text(), "date navigation")

    print("move")
    go("#/move")
    fill("[name=steps]", 9200); submit("form[data-submit=steps-set]")
    check("9,200" in text(), "steps saved")
    click("[data-act=steps-add][data-n='1000']")
    check("10,200" in text(), "quick-add steps")
    click("[data-act=cardio-new]")
    wait("document.querySelector('#sheet-root.open [name=minutes]')")
    fill("#sheet-root [name=minutes]", 25)
    b.js("const s = document.querySelector('#sheet-root [name=type]'); s.value = 'run'; s.dispatchEvent(new Event('input', {bubbles: true}))")
    est = b.js("return document.querySelector('#sheet-root [name=kcal]').placeholder")
    check(est.startswith("≈"), f"cardio calories estimated ({est})")
    fill("#sheet-root [name=dist]", 4.2)
    shot("19-cardio-sheet")
    submit("form[data-submit=cardio-save]")
    check("Run" in text() and "4.2 km" in text(), "cardio session listed")
    fill("[name=weight]", 78.4); submit("form[data-submit=weight-set]")
    check("latest 78.4" in text(), "body weight saved")
    shot("20-move")

    print("stats + today")
    go("#/stats")
    check(wait("document.querySelector('.cal-cell')"), "calendar renders")
    check(b.js("return document.querySelectorAll('.chart svg').length") >= 4, "charts render")
    check("Sets per muscle group" in text(), "muscle volume section")
    shot("21-stats")
    b.js("document.querySelector('#view').scrollTop = 620")
    shot("22-stats-charts")
    b.js("document.querySelector('#view').scrollTop = 1500")
    shot("23-stats-charts2")
    go("#/today")
    check("done" in text() and "10,200" in text(), "today summarises training and steps")
    shot("24-today")
    go("#/ex/Barbell_Bench_Press_-_Medium_Grip")
    wait("document.querySelector('.flip')")
    check("Your progress" in text(), "exercise detail shows progress history")
    b.js("document.querySelector('#view').scrollTop = 99999")
    shot("25-exercise-progress")

    print("persistence + backup")
    errors()
    b.get(f"http://127.0.0.1:{PORT}/index.html?reload=1#/train")
    hook_errors()
    check(wait("document.querySelector('#tabs a')"), "app reloads")
    check("done Today" in text(), "data survives a reload (IndexedDB)")
    counts = page("""const st = await import('./js/store.js');
        const dump = JSON.parse(JSON.stringify(st.exportAll()));
        const before = st.all('workouts').length;
        await st.wipeAll(); const mid = st.all('workouts').length;
        await st.importAll(dump); return [before, mid, st.all('workouts').length, st.all('food').length];""")
    check(counts[0] == 10 and counts[1] == 0 and counts[2] == 10 and counts[3] >= 22, f"export / wipe / import round-trip {counts}")

    print("offline shell")
    sw = page("""await navigator.serviceWorker.ready;
        for (let i = 0; i < 50; i++) { if ((await caches.keys()).some(k => k.startsWith('split-shell-'))) break; await new Promise(r => setTimeout(r, 200)); }
        const key = (await caches.keys()).find(k => k.startsWith('split-shell-'));
        if (!key) return {n: 0};
        const keys = await (await caches.open(key)).keys();
        const sw = await (await fetch('sw.js')).text();
        const want = [...sw.matchAll(/'((?:js|css|data|icons)\\/[^']+)'/g)].map(m => m[1]);
        const have = keys.map(r => new URL(r.url).pathname.slice(1));
        const onDisk = [...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(e => new URL(e.src || e.href).pathname.slice(1));
        return {n: keys.length, missing: want.filter(w => !have.includes(w)), unlisted: onDisk.filter(f => !want.includes(f))};""")
    check(sw["n"] >= 20 and not sw.get("missing") and not sw.get("unlisted"), f"service worker cached the whole app shell: {sw}")
    img = page("const o = await import('./js/offline.js'); const ok = await o.cacheImages(); const st = await o.imageCacheStatus(); return [ok, st.have, st.total];")
    check(img[0] and img[1] == img[2] == 573, f"all exercise photos cache for offline use: {img}")

    print("rest alert notification")
    count = "const r = await navigator.serviceWorker.ready; return (await r.getNotifications({tag: 'rest'})).length;"
    post = "(await navigator.serviceWorker.ready).active.postMessage({type: %s, at: Date.now() + 1200}); return true;"
    go("#/settings")
    check(wait("document.querySelector('[data-act=rest-alert-test]')"), "settings shows the alert test button when notifications are allowed")
    page(post % "'rest'")
    page("await new Promise(r => setTimeout(r, 2500)); return true;")
    check(page(count) == 0, "no notification while the app is on screen (the page beeps instead)")
    page(post % "'rest'")
    app_tab = b.cmd("WebDriver:GetWindowHandle")["value"]
    tab = b.cmd("WebDriver:NewWindow", {"type": "tab"})["handle"]
    b.cmd("WebDriver:SwitchToWindow", {"handle": tab})
    page_hidden_wait = b.js_async("setTimeout(() => arguments[0](true), 3000)")
    b.cmd("WebDriver:CloseWindow")
    b.cmd("WebDriver:SwitchToWindow", {"handle": app_tab})
    check(page(count) == 1, "notification shown when rest ends with the app in the background")
    page("(await navigator.serviceWorker.ready).active.postMessage({type: 'rest-cancel'}); await new Promise(r => setTimeout(r, 500)); return true;")
    check(page(count) == 0, "starting/skipping the timer clears the old notification")

    errs = errors()
    check(not errs, f"no JavaScript errors: {errs[:5]}")
finally:
    b.close()
    srv.shutdown()

print(f"\n{'ALL PASSED' if not fails else str(len(fails)) + ' FAILED'}")
for f in fails:
    print(" -", f)
sys.exit(1 if fails else 0)
