#!/usr/bin/env node
// Browser test for walkthrough.html. Run from the project folder:
//   node tests/run-tests.js
// It builds the file, opens it in headless Chromium, and checks the core features.
// It temporarily adds a test step to steps.json and always restores the original.

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");

const root = path.join(__dirname, "..");
const stepsPath = path.join(root, "steps.json");
const fileUrl = "file://" + path.join(root, "walkthrough.html");
const shotsDir = process.env.SHOTS_DIR || path.join(os.tmpdir(), "walkthrough-shots");
fs.mkdirSync(shotsDir, { recursive: true });

const results = [];
function check(name, cond, extra) {
  results.push({ name, ok: !!cond, extra });
  console.log((cond ? "PASS " : "FAIL ") + name + (extra ? "  (" + extra + ")" : ""));
}
async function answer(page, sel) {
  await page.click(sel);
  await page.waitForFunction(() => !document.getElementById("askDialog").open);
  await page.waitForTimeout(150);
}
const build = () => execFileSync("node", [path.join(root, "build.js")], { stdio: "pipe" }).toString().trim();

(async () => {
  const original = fs.readFileSync(stepsPath, "utf8");
  const steps = JSON.parse(original).steps;
  build();

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("dialog", async (d) => { errors.push("A browser pop-up appeared: " + d.message()); await d.accept(); });

  try {
    await page.goto(fileUrl);

    // First run
    check("First run shows the create-a-book screen", await page.locator("#welcomeForm").isVisible());
    await page.fill("#welcomeName", "Test Book A");
    await page.click("#welcomeForm button[type=submit]");
    check("Home shows the book title", (await page.textContent("main h1")) === "Test Book A");
    const cards = await page.locator(".path .step-card").count();
    check("Home lists every step", cards === steps.length, cards + " of " + steps.length);
    check("All steps start as Not started", (await page.locator(".path .badge-not").count()) === steps.length);
    check("Progress starts at 0%", (await page.textContent("#pctText")) === "0%");
    await page.screenshot({ path: path.join(shotsDir, "home-phone.png"), fullPage: true });

    // Every step loads, walking with Next
    await page.click(".path .step-card >> nth=0");
    for (let i = 0; i < steps.length; i++) {
      await page.waitForFunction((t) => { const h = document.getElementById("stepTitle"); return h && h.textContent === t; }, steps[i].title, { timeout: 3000 }).catch(() => {});
      const title = await page.textContent("#stepTitle");
      const items = await page.locator("[data-check]").count();
      check(`Step ${i + 1} loads: ${steps[i].title}`, title === steps[i].title && items === steps[i].checklist.length, items + " checklist items");
      if (i === 0) await page.screenshot({ path: path.join(shotsDir, "step1-phone.png"), fullPage: true });
      if (i < steps.length - 1) await page.click(".nav a.btn-primary");
    }
    for (let i = steps.length - 1; i > 0; i--) {
      await page.click(".nav a.btn-ghost");
      await page.waitForFunction((t) => { const h = document.getElementById("stepTitle"); return h && h.textContent === t; }, steps[i - 1].title, { timeout: 3000 }).catch(() => {});
    }
    check("Back button returns to Step 1", (await page.textContent("#stepTitle")) === steps[0].title);

    // Draft tags visible
    const drafts = await page.locator(".badge-draft").count();
    check("Draft tags are shown on Step 1", drafts > 0, drafts + " tags");

    // Copy button
    await page.click("[data-copy] >> nth=0");
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    const firstPrompt = steps[0].checklist.flatMap((c) => c.prompts)[0];
    check("Copy button copies the full prompt", clip === firstPrompt.text, clip.length + " characters");

    // Checklist + notes persist
    await page.click(`label[for="chk-${steps[0].checklist[0].id}"]`);
    await page.click(`label[for="chk-${steps[0].checklist[1].id}"]`);
    await page.fill("#notes", "Niche idea: retirement planning for couples over 50.");
    await page.waitForTimeout(500);
    check("Status changes to In progress", (await page.textContent("#statusRow")).includes("In progress"));
    await page.reload();
    await page.waitForSelector("#stepTitle");
    const c0 = await page.isChecked(`#chk-${steps[0].checklist[0].id}`);
    const c1 = await page.isChecked(`#chk-${steps[0].checklist[1].id}`);
    const c2 = await page.isChecked(`#chk-${steps[0].checklist[2].id}`);
    check("Checked items survive a page refresh", c0 && c1 && !c2);
    check("Notes survive a page refresh", (await page.inputValue("#notes")).startsWith("Niche idea"));
    check("The same step reopens after refresh", (await page.textContent("#stepTitle")) === steps[0].title);

    // Mark done (with unchecked items, confirm accepted)
    await page.click("#doneBtn");
    await answer(page, "#askOk");
    check("Step can be marked done", (await page.textContent("#statusRow")).includes("Done"));
    await page.goto(fileUrl + "#/");
    const pct = await page.textContent("#pctText");
    const expectPct = Math.round(100 / steps.length) + "%";
    check("Overall progress updates", pct === expectPct, pct);

    // Second project is independent
    await page.click("#manageBtn");
    await page.fill("#newProjectName", "Test Book B");
    await page.click("#addProjectBtn");
    await page.click("#projectsForm button[type=submit]");
    check("New project starts at 0%", (await page.textContent("#pctText")) === "0%" && (await page.textContent("main h1")) === "Test Book B");
    const projectA = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("bwps-progress-v1")); return s.projects[0].id; });
    await page.selectOption("#projectSelect", projectA);
    check("Switching back restores Book A progress", (await page.textContent("#pctText")) === expectPct);

    // Rename
    await page.click("#manageBtn");
    await page.click('#projectList li >> nth=0 >> [data-act="rename"]');
    await page.fill("#askInput", "Renamed Book");
    await page.press("#askInput", "Enter");
    await page.waitForTimeout(150);
    await page.click("#projectsForm button[type=submit]");
    check("Project can be renamed", (await page.textContent("main h1")) === "Renamed Book");

    // Delete: cancel keeps it, confirm removes it
    await page.click("#manageBtn");
    await page.fill("#newProjectName", "Throwaway Book");
    await page.click("#addProjectBtn");
    await page.click('#projectList li >> nth=2 >> [data-act="delete"]');
    await answer(page, "#askCancel");
    const keptCount = await page.locator("#projectList li").count();
    await page.click('#projectList li >> nth=2 >> [data-act="delete"]');
    await answer(page, "#askOk");
    const afterDelete = await page.locator("#projectList li").count();
    check("Delete asks first, and Cancel keeps the book", keptCount === 3 && afterDelete === 2, keptCount + " then " + afterDelete);
    await page.click("#projectsForm button[type=submit]");
    await page.selectOption("#projectSelect", projectA);

    // Export
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#exportBtn")]);
    const exportPath = path.join(shotsDir, "export.json");
    await download.saveAs(exportPath);
    const exported = JSON.parse(fs.readFileSync(exportPath, "utf8"));
    check("Export downloads a backup file", exported.data && exported.data.projects.length === 2, download.suggestedFilename());

    // Wipe, then import
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    check("After clearing the browser, the welcome screen returns", await page.locator("#welcomeForm").isVisible());
    await page.setInputFiles("#importFile", exportPath);
    await answer(page, "#askOk");
    await page.waitForSelector("#pctText");
    const projCount = await page.locator("#projectSelect option").count();
    check("Import restores both projects", projCount === 2);
    check("Import restores progress", (await page.textContent("#pctText")) === expectPct);
    await page.goto(fileUrl + "#/step/" + steps[0].id);
    check("Import restores checks and notes",
      (await page.isChecked(`#chk-${steps[0].checklist[0].id}`)) && (await page.inputValue("#notes")).startsWith("Niche idea"));

    // Add a test step at the front plus a coming-soon step, rebuild, confirm nothing is lost
    const modified = JSON.parse(original);
    modified.steps.unshift({
      id: "test-step", status: "ready", title: "Test Step",
      why: { text: "Test.", draft: true }, before: { text: "Test.", draft: true }, doneWhen: { text: "Test.", draft: true },
      checklist: [{ id: "test-item", number: "0.1", title: "Test item", detail: null, prompts: [], next: null }],
      callouts: [], tools: []
    });
    modified.steps.push({ id: "test-coming-soon", status: "coming-soon", title: "Test Coming Soon" });
    fs.writeFileSync(stepsPath, JSON.stringify(modified, null, 2));
    build();
    await page.goto(fileUrl + "#/");
    await page.reload();
    const cards2 = await page.locator(".path .step-card").count();
    check("Test steps appear after rebuild", cards2 === steps.length + 2, cards2 + " cards");
    check("Coming soon step is shown", (await page.locator(".path .badge-soon").count()) === 1);
    const pct2 = await page.textContent("#pctText");
    check("Coming soon step does not count against progress", pct2 === Math.round(100 / (steps.length + 1)) + "%", pct2 + " with 1 of " + (steps.length + 1) + " ready steps done");
    await page.goto(fileUrl + "#/step/" + steps[0].id);
    check("Original Step 1 is now numbered Step 2", (await page.textContent(".eyebrow")).startsWith("Step 2"));
    check("Saved checks and notes survive the new step",
      (await page.isChecked(`#chk-${steps[0].checklist[0].id}`)) && (await page.isChecked(`#chk-${steps[0].checklist[1].id}`)) &&
      (await page.inputValue("#notes")).startsWith("Niche idea") && (await page.textContent("#statusRow")).includes("Done"));
    await page.goto(fileUrl + "#/step/test-coming-soon");
    check("Coming soon step page opens", (await page.textContent("main")).includes("not built yet"));

    // Restore and confirm progress still intact
    fs.writeFileSync(stepsPath, original);
    build();
    await page.goto(fileUrl + "#/");
    await page.reload();
    check("Test steps removed after restore", (await page.locator(".path .step-card").count()) === steps.length);
    check("Progress intact after removing the test step", (await page.textContent("#pctText")) === expectPct);

    // Layout checks
    const overflowPhone = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check("No sideways scrolling on a phone (390px)", !overflowPhone);
    const small = await page.evaluate(() => [...document.querySelectorAll("button, a.btn, .step-card, select")]
      .filter((el) => el.offsetParent !== null).map((el) => el.getBoundingClientRect().height).filter((h) => h < 40).length);
    check("Buttons and links are large enough to tap", small === 0, small + " under 40px");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: path.join(shotsDir, "home-desktop.png"), fullPage: true });
    await page.goto(fileUrl + "#/step/" + steps[0].id);
    await page.screenshot({ path: path.join(shotsDir, "step1-desktop.png"), fullPage: true });
    const overflowDesk = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check("No sideways scrolling on desktop", !overflowDesk);

    check("No JavaScript errors", errors.length === 0, errors.join(" | "));
  } catch (e) {
    check("Test run finished without crashing", false, e.message);
  } finally {
    fs.writeFileSync(stepsPath, original);
    build();
    await browser.close();
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed. Screenshots: ${shotsDir}`);
  process.exit(failed ? 1 : 0);
})();
