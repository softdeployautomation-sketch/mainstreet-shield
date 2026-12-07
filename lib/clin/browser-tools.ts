import "server-only";

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { AgentTool } from "@cline/shared";

type AnyPage = import("playwright").Page;
type AnyBrowser = import("playwright").Browser;
type AnyContext = import("playwright").BrowserContext;

interface BrowserState {
  browser: AnyBrowser;
  context: AnyContext;
  page: AnyPage;
  dir: string;
  lastUsed: number;
}

const states = new Map<string, BrowserState>();

const sweep = setInterval(() => {
  const cutoff = Date.now() - 15 * 60_000;
  for (const [id, state] of states) {
    if (state.lastUsed < cutoff) {
      states.delete(id);
      void state.browser.close().catch(() => {});
    }
  }
}, 5 * 60_000);
if (typeof sweep.unref === "function") sweep.unref();

function chromiumPath(): string | undefined {
  const candidates = [
    process.env.MSS_CHROMIUM_PATH,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean) as string[];
  return candidates.find((p) => existsSync(p));
}

function safeName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "page";
}

function stateDir(sessionId: string): string {
  const dir = join(process.env.MSS_BROWSER_DIR || join(tmpdir(), "mss-browser"), safeName(sessionId));
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function getState(sessionId: string, viewport?: { width?: number; height?: number }): Promise<BrowserState> {
  const existing = states.get(sessionId);
  if (existing) {
    existing.lastUsed = Date.now();
    if (viewport?.width && viewport?.height) {
      await existing.page.setViewportSize({
        width: Math.max(240, Math.min(4096, viewport.width)),
        height: Math.max(240, Math.min(4096, viewport.height)),
      });
    }
    return existing;
  }

  const { chromium } = await import("playwright");
  const executablePath = chromiumPath();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext({
    viewport: {
      width: Math.max(240, Math.min(4096, viewport?.width || 1440)),
      height: Math.max(240, Math.min(4096, viewport?.height || 900)),
    },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const state = { browser, context, page, dir: stateDir(sessionId), lastUsed: Date.now() };
  states.set(sessionId, state);
  return state;
}

async function closeState(sessionId: string): Promise<boolean> {
  const state = states.get(sessionId);
  if (!state) return false;
  states.delete(sessionId);
  await state.browser.close().catch(() => {});
  return true;
}

function pngSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length >= 24 && buf.toString("ascii", 1, 4) === "PNG") {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xc3) {
        return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
  }
  return null;
}

export function browserTools(sessionId: string): AgentTool[] {
  return [
    {
      name: "browser_open",
      description:
        "Open a URL in a real headless Chromium page and return the title, final URL, visible text, and a screenshot path. The page stays alive for later click/fill/screenshot calls in this chat.",
      inputSchema: {
        type: "object",
        properties: {
          url: { type: "string" },
          width: { type: "number", description: "Viewport width (default 1440)." },
          height: { type: "number", description: "Viewport height (default 900)." },
          screenshot: { type: "boolean", description: "Save an initial screenshot (default true)." },
        },
        required: ["url"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { url, width, height, screenshot = true } = input as {
          url: string; width?: number; height?: number; screenshot?: boolean;
        };
        const state = await getState(sessionId, { width, height });
        await state.page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
        await state.page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
        const path = join(state.dir, `open-${Date.now()}.png`);
        if (screenshot) await state.page.screenshot({ path });
        return {
          ok: true,
          title: await state.page.title(),
          url: state.page.url(),
          text: (await state.page.locator("body").innerText().catch(() => "")).slice(0, 12_000),
          screenshot: screenshot ? path : null,
        };
      },
    },
    {
      name: "browser_navigate",
      description: "Navigate the existing headless browser page to a new URL.",
      inputSchema: {
        type: "object",
        properties: { url: { type: "string" } },
        required: ["url"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { url } = input as { url: string };
        const state = await getState(sessionId);
        await state.page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
        await state.page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
        return { ok: true, title: await state.page.title(), url: state.page.url() };
      },
    },
    {
      name: "browser_click",
      description:
        "Click by CSS selector, by visible text, or by viewport pixel coordinates. Use browser_measure first when reproducing an image hotspot.",
      inputSchema: {
        type: "object",
        properties: {
          selector: { type: "string" },
          text: { type: "string" },
          x: { type: "number" },
          y: { type: "number" },
        },
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { selector, text, x, y } = input as { selector?: string; text?: string; x?: number; y?: number };
        const state = await getState(sessionId);
        if (selector) await state.page.locator(selector).first().click({ timeout: 15_000 });
        else if (text) await state.page.getByText(text, { exact: false }).first().click({ timeout: 15_000 });
        else if (typeof x === "number" && typeof y === "number") await state.page.mouse.click(x, y);
        else return { ok: false, error: "pass selector, text, or x/y" };
        await state.page.waitForTimeout(250);
        return { ok: true, url: state.page.url(), title: await state.page.title() };
      },
    },
    {
      name: "browser_fill",
      description: "Fill a form field. Optionally press Enter after filling.",
      inputSchema: {
        type: "object",
        properties: {
          selector: { type: "string" },
          text: { type: "string" },
          pressEnter: { type: "boolean" },
        },
        required: ["selector", "text"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { selector, text, pressEnter } = input as { selector: string; text: string; pressEnter?: boolean };
        const state = await getState(sessionId);
        await state.page.locator(selector).first().fill(text, { timeout: 15_000 });
        if (pressEnter) await state.page.locator(selector).first().press("Enter");
        await state.page.waitForTimeout(300);
        return { ok: true, url: state.page.url() };
      },
    },
    {
      name: "browser_press",
      description: "Press a keyboard key on the current page (e.g. Enter, Tab, Escape).",
      inputSchema: {
        type: "object",
        properties: { key: { type: "string" } },
        required: ["key"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { key } = input as { key: string };
        const state = await getState(sessionId);
        await state.page.keyboard.press(key);
        await state.page.waitForTimeout(250);
        return { ok: true, url: state.page.url() };
      },
    },
    {
      name: "browser_screenshot",
      description:
        "Capture the current page. Returns an absolute PNG path and the screenshot dimensions. Use viewport=true for exact hotspot work, fullPage=true for the whole document.",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string" },
          fullPage: { type: "boolean" },
          selector: { type: "string", description: "Optional element to clip to." },
        },
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { name, fullPage, selector } = input as { name?: string; fullPage?: boolean; selector?: string };
        const state = await getState(sessionId);
        const file = join(state.dir, `${safeName(name || "shot")}-${Date.now()}.png`);
        if (selector) await state.page.locator(selector).first().screenshot({ path: file });
        else await state.page.screenshot({ path: file, fullPage: !!fullPage });
        const size = pngSize(readFileSync(file));
        return { ok: true, path: file, width: size?.width ?? null, height: size?.height ?? null, url: state.page.url() };
      },
    },
    {
      name: "browser_measure",
      description:
        "Measure elements in page pixels. Returns viewport size plus each selector's bounding rect (x/y/w/h) in page coordinates. This is the hotspot step for converting a screenshot into an image-stage draft.",
      inputSchema: {
        type: "object",
        properties: {
          selectors: {
            type: "object",
            description: "Map of hotspot name -> CSS selector, e.g. {email:'#identifierId', next:'#identifierNext'}.",
            additionalProperties: { type: "string" },
          },
        },
        required: ["selectors"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { selectors } = input as { selectors: Record<string, string> };
        const state = await getState(sessionId);
        const measurements = await state.page.evaluate((map) => {
          const out: Record<string, unknown> = {};
          for (const [name, selector] of Object.entries(map || {})) {
            const el = document.querySelector(selector);
            if (!el) { out[name] = null; continue; }
            const r = el.getBoundingClientRect();
            out[name] = {
              x: Math.round(r.left + window.scrollX),
              y: Math.round(r.top + window.scrollY),
              w: Math.round(r.width),
              h: Math.round(r.height),
            };
          }
          return out;
        }, selectors || {});
        return {
          ok: true,
          viewport: await state.page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })),
          scroll: await state.page.evaluate(() => ({ x: scrollX, y: scrollY })),
          rects: measurements,
        };
      },
    },
    {
      name: "browser_hotspots",
      description:
        "One-shot oldspacemail-style image-stage workflow: set the viewport, open a URL, screenshot it, and measure the named selectors in the same pass. Use the returned screenshot as the draft asset and copy rects into step.config.stage.rects.",
      inputSchema: {
        type: "object",
        properties: {
          url: { type: "string" },
          selectors: {
            type: "object",
            additionalProperties: { type: "string" },
            description: "Map of hotspot name -> CSS selector.",
          },
          width: { type: "number" },
          height: { type: "number" },
          name: { type: "string" },
        },
        required: ["url", "selectors"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { url, selectors, width = 1440, height = 900, name = "hotspots" } = input as {
          url: string; selectors: Record<string, string>; width?: number; height?: number; name?: string;
        };
        const state = await getState(sessionId, { width, height });
        await state.page.setViewportSize({ width, height });
        await state.page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
        await state.page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
        const file = join(state.dir, `${safeName(name)}-${Date.now()}.png`);
        await state.page.screenshot({ path: file });
        const rects = await state.page.evaluate((map) => {
          const out: Record<string, unknown> = {};
          for (const [key, selector] of Object.entries(map || {})) {
            const el = document.querySelector(selector);
            if (!el) { out[key] = null; continue; }
            const r = el.getBoundingClientRect();
            out[key] = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
          }
          return out;
        }, selectors || {});
        const size = pngSize(readFileSync(file));
        return {
          ok: true,
          screenshot: file,
          image: { w: size?.width ?? width, h: size?.height ?? height },
          rects,
          url: state.page.url(),
          title: await state.page.title(),
        };
      },
    },
    {
      name: "browser_text",
      description: "Return visible text, links, and form controls from the current page.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => {
        const state = await getState(sessionId);
        return {
          ok: true,
          url: state.page.url(),
          title: await state.page.title(),
          text: (await state.page.locator("body").innerText().catch(() => "")).slice(0, 20_000),
          links: await state.page.evaluate(() =>
            Array.from(document.querySelectorAll("a[href]")).slice(0, 120).map((a) => ({
              text: (a.textContent || "").trim().slice(0, 120),
              href: (a as HTMLAnchorElement).href,
            })),
          ),
          fields: await state.page.evaluate(() =>
            Array.from(document.querySelectorAll("input,textarea,select,button")).slice(0, 120).map((el) => ({
              tag: el.tagName.toLowerCase(),
              type: (el as HTMLInputElement).type || "",
              name: (el as HTMLInputElement).name || "",
              id: (el as HTMLElement).id || "",
              placeholder: (el as HTMLInputElement).placeholder || "",
              text: (el.textContent || "").trim().slice(0, 80),
            })),
          ),
        };
      },
    },
    {
      name: "browser_evaluate",
      description: "Evaluate a JavaScript expression in the page and return its JSON result. Use for reading state, not for bypassing the browser tools.",
      inputSchema: {
        type: "object",
        properties: { script: { type: "string" } },
        required: ["script"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { script } = input as { script: string };
        const state = await getState(sessionId);
        const result = await state.page.evaluate((src) => {
          const fn = new Function(`return (${src});`);
          return fn();
        }, script);
        return { ok: true, result };
      },
    },
    {
      name: "browser_scroll",
      description: "Scroll the current page by pixels or to an element.",
      inputSchema: {
        type: "object",
        properties: {
          x: { type: "number" },
          y: { type: "number" },
          selector: { type: "string" },
        },
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { x = 0, y = 0, selector } = input as { x?: number; y?: number; selector?: string };
        const state = await getState(sessionId);
        if (selector) await state.page.locator(selector).first().scrollIntoViewIfNeeded();
        else await state.page.evaluate(([dx, dy]) => window.scrollBy(dx, dy), [x, y]);
        await state.page.waitForTimeout(200);
        return { ok: true, scroll: await state.page.evaluate(() => ({ x: scrollX, y: scrollY })) };
      },
    },
    {
      name: "browser_download_image",
      description:
        "Fetch an image URL through the browser context and save it to disk. Use this to collect website assets without asking the user to upload screenshots.",
      inputSchema: {
        type: "object",
        properties: { url: { type: "string" }, name: { type: "string" } },
        required: ["url"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { url, name = "image" } = input as { url: string; name?: string };
        const state = await getState(sessionId);
        const res = await state.context.request.get(url, { timeout: 30_000 });
        if (!res.ok()) return { ok: false, error: `http_${res.status()}` };
        const buf = Buffer.from(await res.body());
        const ext = (url.split("?")[0].match(/\.(png|jpe?g|webp|gif|svg)$/i)?.[1] || "png").toLowerCase().replace("jpeg", "jpg");
        const file = join(state.dir, `${safeName(name)}-${Date.now()}.${ext}`);
        const { writeFileSync } = await import("node:fs");
        writeFileSync(file, buf);
        return { ok: true, path: file, bytes: buf.length, size: pngSize(buf) };
      },
    },
    {
      name: "image_inspect",
      description: "Read PNG or JPEG dimensions from a local image path.",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { path } = input as { path: string };
        try {
          const buf = readFileSync(path);
          return { ok: true, path, bytes: buf.length, size: pngSize(buf) };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
      },
    },
    {
      name: "browser_close",
      description: "Close the headless browser for this chat.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => ({ ok: await closeState(sessionId) }),
    },
  ];
}
