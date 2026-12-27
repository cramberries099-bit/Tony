import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";

const out = "/opt/cursor/artifacts";
await mkdir(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
  recordVideo: { dir: out, size: { width: 1440, height: 1100 } },
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (err) => errors.push(String(err)));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

await page.goto("http://127.0.0.1:43123/", { waitUntil: "networkidle", timeout: 60000 });
await page.waitForSelector(".topbar", { timeout: 30000 });
await page.waitForTimeout(1500);
if (!(await page.locator("body").innerText()).includes("agentes en línea")) {
  await page.locator("header.topbar button.ghost").filter({ hasText: /^ES$/ }).click();
  await page.getByText("agentes en línea").waitFor({ timeout: 10000 });
}
await page.getByRole("button", { name: "DEMO", exact: true }).click();
await page.getByRole("button", { name: "$1,000,000.00" }).click();
await page.waitForTimeout(800);

const body = await page.locator("body").innerText();
const checks = {
  agents13: body.includes("13 agentes") || body.includes("13 agents"),
  risk: body.includes("RISK") || body.includes("VETO"),
  demo: body.includes("DEMO"),
  kill: body.includes("KILL SWITCH"),
  orbs: ["CHIEF", "SCOUT", "RUG", "WHALE", "SNIPER", "RISK", "EXIT", "SHILL", "SIGNAL", "JOURNAL", "CASHFLOW", "COMPOUND", "NEWS"].every((id) => body.includes(id)),
  chart: (await page.locator("canvas.chart").count()) === 1,
  book: /libro de órdenes|order book/i.test(body),
  log: body.includes("Grok Bot"),
};
await page.screenshot({ path: `${out}/desk_home_live_lock11.png`, fullPage: true });
checks.botsLocked = body.includes("Bots en Real: BLOQUEADOS") || body.includes("Real bots: LOCKED");

await page.getByRole("button", { name: "COMPOUND" }).click();
await page.waitForSelector(".drawer");
const compoundDrawer = await page.locator(".drawer").innerText();
checks.compoundInspector = compoundDrawer.includes("COMPOUND") && compoundDrawer.includes("Compounding Ladder");
await page.screenshot({ path: `${out}/desk_compound_inspector_lock11.png` });
await page.locator(".drawer").getByRole("button", { name: /Cerrar|Close/ }).click();

await page.getByRole("button", { name: "$25.00" }).click();
await page.getByText("Micro-Capital Guard").waitFor({ timeout: 15000 });
const after25 = await page.locator("body").innerText();
checks.micro25 = after25.includes("$25.00") && after25.includes("Micro-Capital Guard");
await page.screenshot({ path: `${out}/desk_micro_25_lock11.png`, fullPage: true });

await page.getByRole("button", { name: /Flujo de wallet|Wallet flow/ }).click();
await page.waitForTimeout(400);
const wallet = await page.locator(".tabs").innerText();
checks.walletFlow =
  wallet.includes("Working capital") &&
  wallet.includes("Protected vault") &&
  wallet.includes("Compounding Ladder") &&
  wallet.includes("simulation");
await page.screenshot({ path: `${out}/desk_wallet_flow_lock11.png`, fullPage: true });

await page.getByRole("button", { name: /Límites de riesgo|Risk limits/ }).click();
const limits = await page.locator(".tabs").innerText();
checks.limits = limits.includes("Profit skim %") && limits.includes("Hard stop %") && limits.includes("Gas reserve SOL");

await page.getByRole("button", { name: "$1,000,000.00" }).click();
await page.waitForTimeout(800);
await page.getByRole("button", { name: "LIVE", exact: true }).click();
await page.waitForSelector(".modal");
const modal = await page.locator(".modal").innerText();
checks.liveModal = modal.includes("LIVE") && (modal.includes("Confirmar") || modal.includes("Confirm"));
await page.screenshot({ path: `${out}/desk_live_confirm_lock11.png` });
await page.getByRole("button", { name: /Confirmar modo LIVE|Confirm LIVE mode/ }).click();
await page.getByRole("heading", { name: /Pendientes de tu orden|Pending Real Orders/ }).waitFor({ timeout: 10000 });
const liveBody = await page.locator("body").innerText();
checks.liveLocked = liveBody.includes("Bots en Real: BLOQUEADOS") || liveBody.includes("Real bots: LOCKED");
checks.analysisOnly = liveBody.includes("Solo análisis") || liveBody.includes("Analysis only");
await page.locator(".pending-queue").getByRole("button", { name: /Pedir propuesta ahora|Request Live Setup Now/ }).click();
await page.locator(".pending-queue").getByRole("button", { name: /Ejecutar orden real|Approve & Sign/ }).waitFor({ timeout: 12000 });
const queued = await page.locator(".pending-queue").innerText();
checks.pendingQueue = queued.includes("NEWS") && queued.includes("RUG") && (queued.includes("Ejecutar orden real") || queued.includes("Approve & Sign"));
await page.screenshot({ path: `${out}/desk_pending_real_orders_v11.png`, fullPage: true });
await page.locator("header.topbar").getByRole("button", { name: /Bots en Real: BLOQUEADOS|Real bots: LOCKED/ }).click();
await page.waitForSelector(".modal");
const armModal = await page.locator(".modal").innerText();
checks.armModal = armModal.includes("Confirmar autorización") || armModal.includes("Confirm arm");
await page.screenshot({ path: `${out}/desk_arm_confirm_v11.png` });
await page.getByRole("button", { name: /Cancelar|Cancel/ }).click();
await page.locator("header.topbar").getByRole("button", { name: /Bots en Real: BLOQUEADOS|Real bots: LOCKED/ }).click();
await page.getByRole("button", { name: /Confirmar autorización|Confirm arm/ }).click();
await page.locator("header.topbar").getByRole("button", { name: /Bots en Real: AUTORIZADOS|Real bots: ARMED/ }).waitFor({ timeout: 10000 });
checks.armed = true;
await page.locator("header.topbar").getByRole("button", { name: /Bots en Real: AUTORIZADOS|Real bots: ARMED/ }).click();
await page.locator("header.topbar").getByRole("button", { name: /Bots en Real: BLOQUEADOS|Real bots: LOCKED/ }).waitFor({ timeout: 10000 });
checks.disarmed = true;
await page.getByRole("button", { name: "DEMO" }).click();
await page.waitForTimeout(600);

await page.getByRole("button", { name: /Conectar cuentas|Connect Accounts/ }).first().click();
await page.waitForSelector(".hub");
const hub = await page.locator(".hub").innerText();
checks.connectHub =
  hub.includes("Phantom") &&
  hub.includes("Solflare") &&
  hub.includes("Backpack") &&
  hub.includes("Fomo") &&
  hub.includes("pump.fun") &&
  (hub.includes("Probar conexión") || hub.includes("Test connection")) &&
  (hub.includes("Sin conectar") || hub.includes("Solo lectura") || hub.includes("Conectado") || hub.includes("Not connected") || hub.includes("Read only") || hub.includes("Connected"));
await page.locator(".hub").getByRole("button", { name: /Probar conexión|Test connection/ }).nth(3).click();
await page.waitForTimeout(2500);
const rpcProbe = await page.locator(".hub").innerText();
checks.rpcProbe = /slot \d+/.test(rpcProbe);
await page.locator(".hub input[aria-label='Wallet solo lectura'], .hub input[aria-label='Watch-only wallet']").fill("So11111111111111111111111111111111111111112");
await page.getByRole("button", { name: /Conectar solo lectura|Connect read only/ }).click();
await page.waitForTimeout(2500);
const watched = await page.locator(".hub").innerText();
checks.watchOnly = watched.includes("So11") && (watched.includes("Solo lectura") || watched.includes("Read only"));
await page.screenshot({ path: `${out}/desk_connect_hub_lock11.png` });
checks.hubArm = (await page.locator(".hub").innerText()).includes("Autorizar bots") || (await page.locator(".hub").innerText()).includes("Arm bots") || (await page.locator(".hub").innerText()).includes("Bloquear bots") || (await page.locator(".hub").innerText()).includes("Disarm bots");
await page.locator(".hub").getByRole("button", { name: /Cerrar|Close/ }).click();

await page.getByRole("button", { name: "News Intel" }).click();
await page.waitForTimeout(400);
const newsTab = await page.locator(".tabs").innerText();
checks.newsTab = newsTab.includes("Regime") && (newsTab.includes("NEUTRAL") || newsTab.includes("RISK_ON") || newsTab.includes("CAUTION") || newsTab.includes("BLACK_SWAN"));
await page.screenshot({ path: `${out}/desk_news_intel_lock11.png`, fullPage: true });

const localeToggle = page.locator("header.topbar button.ghost").filter({ hasText: /^(EN|ES)$/ });
if ((await page.locator("body").innerText()).includes("agentes en línea")) {
  await localeToggle.click();
  await page.getByText("13 agents online").waitFor({ timeout: 10000 });
}
const english = await page.locator("body").innerText();
checks.english = english.includes("13 agents online");

if ((await page.locator("html").getAttribute("data-theme")) !== "dark") {
  await page.locator("header.topbar button.ghost").filter({ hasText: /^(Dark|Oscuro)$/ }).click();
}
await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "dark", null, { timeout: 10000 });
checks.dark = (await page.locator("html").getAttribute("data-theme")) === "dark";
await page.screenshot({ path: `${out}/desk_dark_mode_lock11.png`, fullPage: true });

await page.getByRole("button", { name: "$1,000,000.00" }).click();
await page.waitForTimeout(800);

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/desk_mobile_lock11.png`, fullPage: true });
const stored = await page.evaluate(() => JSON.stringify(window.localStorage));
checks.noLocalSecrets = !/private|secretKey|phantom/i.test(stored);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 8);
checks.mobileOverflow = overflow;

console.log(JSON.stringify({ checks, errors }, null, 2));
await context.close();
await browser.close();

const failed = Object.entries(checks).filter(([key, value]) => (key === "mobileOverflow" ? value === true : value !== true));
if (failed.length || errors.length) {
  console.error("FAILED", failed, errors);
  process.exit(1);
}
