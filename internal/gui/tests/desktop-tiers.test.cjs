// Run with Node's test runner and Playwright on the module path; see README.md.
// Claude Desktop's Code tab runs Claude Code, whose opus/sonnet/haiku/fable
// tiers each take a model of their own from magpie (WilianWeng). In the
// window each has a line under Tiers in the row opened from its link, as
// Claude Code's do: they were a menu behind a square with no words, under New
// sessions. Desktop has no model field here for them to follow: an unset one
// says Not set, its title what it runs on instead, and so does its picker's
// reset entry, not "Same as model". Desktop reads the tiers (and magpie's
// list of its models, a pick's behavesAs with it, moer2831) only as it
// starts, so one line under them says so. Desktop is connected through its
// provider, so a tier put back to Not set never asks to take it off magpie.
// The menu bar's panel, with no room for the lines, keeps the squares. In
// every language at 1100px and 420px. No backend: the API is faked here.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { test } = require("node:test");
const { chromium, webkit } = require("playwright");

const assets = path.resolve(__dirname, "../assets");
const models = [{ value: "magpie/v/glm", label: "GLM", ref: "v/glm" }, { value: "magpie/v/flash", label: "Flash", ref: "v/flash" }];
const tiers = ["opus", "sonnet", "haiku", "fable"];
const fresh = () => ({
  agents: [{
    id: "claude-desktop", name: "Claude Desktop", path: "/test/claude_desktop_config.json", icon: "claude-color", wired: true,
    fields: [
      { key: "provider", label: "provider", wire: true, value: "magpie", options: [{ value: "magpie", label: "magpie" }] },
      ...tiers.map((tier) => ({ key: tier, label: tier, value: tier === "haiku" ? "magpie/v/flash" : "", options: models })),
    ],
  }],
  profiles: [],
});

function server(lang, sets) {
  let cur = fresh();
  return async (route) => {
    const req = route.request(), url = new URL(req.url());
    if (url.pathname === "/boot.js") return route.fulfill({ contentType: "text/javascript", body: `window.bootPrefs = {lang:"${lang}",theme:"light",web:true};` });
    if (url.pathname === "/wails/runtime.js") return route.fulfill({ contentType: "text/javascript", body: "export const Window = {};" });
    if (url.pathname === "/api/state") return route.fulfill({ json: { ...cur, settings: { lang, theme: "light" } } });
    if (url.pathname === "/api/set") {
      const body = req.postDataJSON();
      sets.push(body);
      cur = JSON.parse(JSON.stringify(cur));
      cur.agents.find((a) => a.id === body.agent).fields.find((f) => f.key === body.field).value = body.value;
      return route.fulfill({ json: { ...cur, settings: { lang, theme: "light" } } });
    }
    if (url.pathname === "/api/usage/quotas") return route.fulfill({ json: [] });
    if (url.pathname === "/api/groups") return route.fulfill({ json: { groups: [] } });
    if (url.pathname === "/api/agents/cli") return route.fulfill({ json: { agents: {}, pending: false } });
    if (url.pathname === "/api/providers") return route.fulfill({ json: { providers: [], gateway: { running: true } } });
    if (url.pathname === "/api/plugins") return route.fulfill({ json: { plugins: [] } });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    const file = path.join(assets, url.pathname === "/" ? "index.html" : url.pathname);
    const contentType = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" }[path.extname(file)];
    await route.fulfill({ body: await fs.readFile(file), contentType });
  };
}

const W = {
  en: { tiers: "Tiers", none: "Not set", unset: "the chat's model; for a Claude chat, its provider's model of the tier", haiku: "also for small background tasks", summary: "tiers: haiku", foot: "Claude Desktop reads the tiers as it starts: restart it after a change." },
  zh: { tiers: "档位", none: "未设置", unset: "与会话相同的模型；会话使用 Claude 模型时，使用同一供应商该档位的模型", haiku: "也用于后台小任务", summary: "分档：haiku", foot: "Claude Desktop 在启动时读取分档：改动后请重启它。" },
  "zh-TW": { tiers: "檔位", none: "未設定", unset: "與會話相同的模型；會話使用 Claude 模型時，使用同一供應商該檔位的模型", haiku: "也用於後臺小任務", summary: "分檔：haiku", foot: "Claude Desktop 在啟動時讀取分檔：改動後請重新啟動它。" },
  ja: { tiers: "階層", none: "未設定", unset: "チャットのモデル。Claude モデルのチャットなら、そのプロバイダーのその階層のモデル", haiku: "小さなバックグラウンドタスクにも使用", summary: "階層：haiku", foot: "Claude Desktop は起動時に階層を読み込みます。変更したら再起動してください。" },
  de: { tiers: "Stufen", none: "Nicht festgelegt", unset: "das Modell des Chats; bei einem Claude-Chat ein Modell der Stufe von dessen Anbieter", haiku: "auch für kleine Hintergrundaufgaben", summary: "Stufen: haiku", foot: "Claude Desktop liest die Stufen beim Start: nach einer Änderung neu starten." },
  ko: { tiers: "등급", none: "미설정", unset: "채팅 모델. Claude 채팅이면 그 provider의 해당 등급 모델", haiku: "작은 백그라운드 작업에도 사용", summary: "등급: haiku", foot: "Claude Desktop은 시작할 때 등급을 읽어요. 바꾼 뒤에는 재시작해 주세요." },
};

const cd = '.row.agent[data-id="claude-desktop"]';
const engines = process.env.BROWSER ? [process.env.BROWSER] : ["chromium", "webkit"];
const langs = process.env.LANGS ? process.env.LANGS.split(",") : Object.keys(W);

async function open(t, engine, lang, viewport, url) {
  const browser = await (engine === "webkit" ? webkit.launch() : chromium.launch({ channel: "chromium" }));
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(60000);
  const errors = [], sets = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", server(lang, sets));
  await page.goto(url);
  await page.locator(cd).waitFor();
  return { page, errors, sets };
}

for (const engine of engines) {
  for (const lang of langs) {
    const w = W[lang];
    for (const width of [1100, 420]) {
      test(`${engine} ${lang} ${width}px: Claude Desktop's tiers each have a line in its opened row`, async (t) => {
        const { page, errors, sets } = await open(t, engine, lang, { width, height: 900 }, "http://magpie.test/");
        await page.locator(`${cd} .ag-link`).click();
        // the row opens once its settings and sheet modules are in (expandLink)
        const box = page.locator(`${cd} .ag-exp .ag-kv`).filter({ has: page.locator(".ag-k", { hasText: new RegExp(`^${w.tiers}$`) }) });
        await box.waitFor();
        const pick = (tier) => box.locator(`.field.ag-pick[data-key="${tier}"]`);

        const lines = await box.locator(".ag-vl").evaluateAll((es) => es.map((e) => [...e.children].map((c) => c.matches(".field") ? c.querySelector(".v").textContent : c.textContent)));
        assert.deepEqual(lines, [["Opus", w.none], ["Sonnet", w.none], ["Haiku", "Flash", w.haiku], ["Fable", w.none], [w.foot]]);
        assert.ok((await pick("opus").getAttribute("title")).endsWith("\n" + w.unset), await pick("opus").getAttribute("title"));
        assert.equal(await pick("opus").getAttribute("aria-label"), await pick("opus").getAttribute("title"));
        // said in words, so no square repeats them
        assert.equal(await page.locator(`${cd} .ag-exp .field.extra`).count(), 0, "an unlabelled icon is left");
        const cut = await box.locator(".ag-tier, .ag-hint").evaluateAll((es) => es.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
        assert.deepEqual(cut, [], "words cut off");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page scrolls sideways");

        // each opens the model picker itself: the reset entry, then magpie's
        // models. Opus is the first field listing them, and was taken for
        // what connects Desktop: Not set was marked off magpie, and asked
        const y = await page.evaluate(() => scrollY);
        for (const [tier, to] of [["sonnet", "GLM"], ["opus", "GLM"], ["opus", ""]]) {
          await pick(tier).click();
          await page.locator("#pop:not([hidden]) #list li", { hasText: "GLM" }).first().waitFor();
          const first = page.locator("#list li").first();
          assert.deepEqual(await first.evaluate((e) => [e.querySelector(".v")?.textContent, e.querySelector(".n")?.textContent || ""]), [w.none, w.unset]);
          assert.equal(await first.locator(".badge.path").count(), 0, "Not set is marked off magpie");
          const set = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/set");
          await (to ? page.locator("#list li", { hasText: to }).first() : first).click();
          await set;
          await page.waitForFunction(([tier, v]) => document.querySelector(`.ag-exp .field.ag-pick[data-key="${tier}"] .v`)?.textContent === v, [tier, to || w.none]);
        }
        assert.equal(await page.locator(".leave-ask").count(), 0, "asked to take Desktop off magpie");
        assert.deepEqual(sets, [["sonnet", "magpie/v/glm"], ["opus", "magpie/v/glm"], ["opus", ""]].map(([field, value]) => ({ agent: "claude-desktop", field, value })));
        assert.equal(await page.evaluate(() => scrollY), y, "a click scrolled the page");
        assert.deepEqual(errors, []);
      });
    }

    test(`${engine} ${lang}: the menu bar's panel keeps the tiers' square`, async (t) => {
      const { page, errors } = await open(t, engine, lang, { width: 440, height: 640 }, "http://magpie.test/?mode=panel");
      await page.locator(`${cd} .ag-sum`).click();
      const square = page.locator(`${cd} .ag-open .field.extra[data-key="tiers"]`);
      await square.waitFor();
      assert.ok((await square.getAttribute("aria-label")).startsWith(w.summary), await square.getAttribute("aria-label"));
      await square.click();
      await page.locator("#pop:not([hidden]) #list li").first().waitFor();
      const rows = await page.locator("#list li[data-i]").evaluateAll((es) => es.map((e) => [e.querySelector(".v")?.textContent, e.querySelector(".n")?.textContent || ""]));
      assert.deepEqual(rows, [["opus", w.unset], ["sonnet", w.unset], ["haiku", "Flash"], ["fable", w.unset]]);
      // the restart line, last, whole and not a choice
      const foot = await page.locator("#list li").last().evaluate((e) => ({ cls: e.className, text: e.textContent, i: e.dataset.i, cut: e.scrollWidth > e.clientWidth }));
      assert.deepEqual(foot, { cls: "menu-foot", text: w.foot, i: undefined, cut: false });
      assert.deepEqual(errors, []);
    });
  }
}
