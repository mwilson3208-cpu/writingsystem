(function () {
  "use strict";

  var APP = JSON.parse(document.getElementById("appData").textContent);
  var SETTINGS = APP.settings;
  var STEPS = APP.steps;
  var KEY = SETTINGS.storageKey || "bwps-progress-v1";
  var main = document.getElementById("main");
  var storageOk = true;

  // ---------- Storage ----------
  // Progress is keyed by permanent step and checklist ids, never by position.
  // Data for steps that no longer exist is kept, so it returns if a step comes back.
  function emptyState() { return { version: 1, activeProjectId: null, projects: [] }; }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return emptyState();
      var s = JSON.parse(raw);
      return isValidState(s) ? s : emptyState();
    } catch (e) {
      storageOk = false;
      return emptyState();
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      if (storageOk) toast("This browser is not saving your progress. Use Export to keep a copy.");
      storageOk = false;
    }
  }

  function isValidState(s) {
    return s && typeof s === "object" && Array.isArray(s.projects) &&
      s.projects.every(function (p) { return p && typeof p.id === "string" && typeof p.title === "string"; });
  }

  var state = load();

  function activeProject() {
    var p = state.projects.filter(function (x) { return x.id === state.activeProjectId; })[0];
    if (!p && state.projects.length) { p = state.projects[0]; state.activeProjectId = p.id; }
    return p || null;
  }

  function stepRecord(project, stepId) {
    if (!project.steps) project.steps = {};
    if (!project.steps[stepId]) project.steps[stepId] = { checks: {}, notes: "", done: false };
    var r = project.steps[stepId];
    if (!r.checks) r.checks = {};
    return r;
  }

  function newId() { return "p-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7); }

  function createProject(title) {
    var p = { id: newId(), title: title, createdAt: new Date().toISOString(), steps: {} };
    state.projects.push(p);
    state.activeProjectId = p.id;
    save();
    return p;
  }

  // ---------- Helpers ----------
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function paras(text) {
    return String(text).split(/\n\s*\n/).map(function (t) { return "<p>" + esc(t).replace(/\n/g, "<br>") + "</p>"; }).join("");
  }
  function draftBadge(flag) { return flag ? ' <span class="badge badge-draft">Draft, needs review</span>' : ""; }
  function readySteps() { return STEPS.filter(function (s) { return s.status === "ready"; }); }
  function stepIndex(id) { for (var i = 0; i < STEPS.length; i++) if (STEPS[i].id === id) return i; return -1; }

  function stepStatus(project, step) {
    if (step.status !== "ready") return "soon";
    var r = project && project.steps && project.steps[step.id];
    if (!r) return "not";
    if (r.done) return "done";
    var anyCheck = step.checklist.some(function (c) { return r.checks && r.checks[c.id]; });
    if (anyCheck || (r.notes && r.notes.trim())) return "progress";
    return "not";
  }
  var STATUS_LABEL = { not: "Not started", progress: "In progress", done: "Done", soon: "Coming soon" };
  var STATUS_BADGE = { not: "badge-not", progress: "badge-progress", done: "badge-done", soon: "badge-soon" };
  function statusBadge(st) { return '<span class="badge ' + STATUS_BADGE[st] + '">' + STATUS_LABEL[st] + "</span>"; }

  function countChecked(project, step) {
    var r = project && project.steps && project.steps[step.id];
    if (!r || !r.checks) return 0;
    return step.checklist.filter(function (c) { return r.checks[c.id]; }).length;
  }

  var toastTimer;
  function toast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  // ---------- In-page confirm and text boxes ----------
  // Used instead of the browser's built-in pop-ups, which some hosting frames block.
  function ask(opts) {
    var d = document.getElementById("askDialog");
    if (!d.showModal) {
      return Promise.resolve(opts.input ? window.prompt(opts.message, opts.value || "") : window.confirm(opts.message));
    }
    document.getElementById("askTitle").textContent = opts.title || "Are you sure?";
    document.getElementById("askMsg").textContent = opts.message || "";
    document.getElementById("askOk").textContent = opts.ok || "OK";
    var okBtn = document.getElementById("askOk");
    okBtn.className = "btn " + (opts.danger ? "btn-danger" : "btn-primary");
    var field = document.getElementById("askField");
    var input = document.getElementById("askInput");
    field.hidden = !opts.input;
    input.value = opts.value || "";
    d.returnValue = "";
    return new Promise(function (resolve) {
      d.addEventListener("close", function () {
        var yes = d.returnValue === "ok";
        resolve(opts.input ? (yes ? input.value : null) : yes);
      }, { once: true });
      d.showModal();
      if (opts.input) { input.focus(); input.select(); } else { okBtn.focus(); }
    });
  }
  document.getElementById("askInput").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); document.getElementById("askDialog").close("ok"); }
  });

  // ---------- Project switcher ----------
  function renderProjectSelect() {
    var sel = document.getElementById("projectSelect");
    var p = activeProject();
    if (!state.projects.length) {
      sel.innerHTML = "<option>No book yet</option>";
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    sel.innerHTML = state.projects.map(function (x) {
      return '<option value="' + esc(x.id) + '"' + (p && x.id === p.id ? " selected" : "") + ">" + esc(x.title) + "</option>";
    }).join("");
  }

  document.getElementById("projectSelect").addEventListener("change", function (e) {
    state.activeProjectId = e.target.value;
    save();
    render();
    toast("Switched to " + activeProject().title);
  });

  // ---------- Home ----------
  function renderWelcome() {
    main.innerHTML =
      '<section class="hero"><h1>' + esc(SETTINGS.title) + "</h1><p>" + esc(SETTINGS.tagline) + "</p></section>" +
      '<section class="welcome"><h2>Start with your first book</h2>' +
      "<p>Create a project for the book you are working on. You can add more books later, and each one keeps its own progress and notes.</p>" +
      '<form id="welcomeForm" class="field"><label for="welcomeName">Working title</label>' +
      '<div class="row"><input id="welcomeName" type="text" autocomplete="off" placeholder="For example: The Retirement Couple\'s Playbook" required>' +
      '<button class="btn btn-primary" type="submit">Create</button></div></form></section>';
    document.getElementById("welcomeForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = document.getElementById("welcomeName").value.trim();
      if (!v) return;
      createProject(v);
      render();
    });
  }

  function renderHome() {
    var p = activeProject();
    if (!p) return renderWelcome();
    var ready = readySteps();
    var done = ready.filter(function (s) { return stepStatus(p, s) === "done"; }).length;
    var totalTasks = 0, checked = 0;
    ready.forEach(function (s) { totalTasks += s.checklist.length; checked += countChecked(p, s); });
    var pct = ready.length ? Math.round((done / ready.length) * 100) : 0;
    var nextStep = STEPS.filter(function (s) { return s.status === "ready" && stepStatus(p, s) !== "done"; })[0];

    var html = '<section class="hero"><h1>' + esc(p.title) + "</h1><p>" + esc(SETTINGS.tagline) + "</p></section>";
    html += '<section class="progress-card" aria-label="Overall progress">' +
      '<div class="progress-label"><span>Overall progress</span><span id="pctText">' + pct + "%</span></div>" +
      '<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div>' +
      '<p class="progress-sub" id="progressSub">' + done + " of " + ready.length + " steps done. " + checked + " of " + totalTasks + " tasks checked.</p>" +
      (nextStep ? '<p style="margin:14px 0 0"><a class="btn btn-primary" href="#/step/' + esc(nextStep.id) + '">' +
        (stepStatus(p, nextStep) === "not" && done === 0 ? "Start" : "Continue") + " with Step " + (stepIndex(nextStep.id) + 1) + "</a></p>" :
        '<p style="margin:14px 0 0;font-weight:600;color:var(--done)">Every available step is done. New steps will appear here as the system grows.</p>') +
      "</section>";

    html += '<h2>Your path</h2><ol class="path">';
    STEPS.forEach(function (s, i) {
      var st = stepStatus(p, s);
      var meta = s.status === "ready" ? countChecked(p, s) + " of " + s.checklist.length + " tasks" : "Not built yet";
      var inner = '<span class="step-num" aria-hidden="true">' + (st === "done" ? "&#10003;" : (i + 1)) + "</span>" +
        '<span class="step-main"><span class="step-title">Step ' + (i + 1) + ": " + esc(s.title) + "</span>" +
        '<span class="step-meta">' + statusBadge(st) + " " + meta + "</span></span>";
      if (s.status === "ready") {
        html += '<li><a class="step-card status-' + st + '" href="#/step/' + esc(s.id) + '" data-step="' + esc(s.id) + '">' + inner + '<span class="chev" aria-hidden="true">&rsaquo;</span></a></li>';
      } else {
        html += '<li><div class="step-card soon" data-step="' + esc(s.id) + '">' + inner + "</div></li>";
      }
    });
    html += "</ol>";
    html += '<p class="more-soon">More steps are coming soon. They will appear here as the system grows.</p>';
    main.innerHTML = html;
  }

  // ---------- Step screen ----------
  function promptHtml(pr) {
    var body = esc(pr.text).replace(/\[[^\]\n]+\]/g, function (m) { return "<mark>" + m + "</mark>"; });
    return '<div class="prompt">' +
      '<div class="prompt-head"><h3>' + esc(pr.title) + draftBadge(pr.draft) + "</h3>" + (pr.intro ? "<p>" + esc(pr.intro) + "</p>" : "") + "</div>" +
      '<div class="prompt-actions">' +
      '<button type="button" class="btn btn-primary btn-small" data-copy="' + esc(pr.id) + '">Copy prompt</button>' +
      (pr.link ? '<a class="btn btn-ghost btn-small" href="' + esc(pr.link.url) + '" target="_blank" rel="noopener">' + esc(pr.link.label) + "</a>" : "") +
      "</div><pre>" + body + "</pre></div>";
  }

  function renderStep(id) {
    var p = activeProject();
    if (!p) return renderWelcome();
    var i = stepIndex(id);
    if (i < 0) { location.hash = "#/"; return; }
    var s = STEPS[i];
    var prev = STEPS[i - 1], next = STEPS[i + 1];
    var navHtml = '<nav class="nav" aria-label="Step navigation">' +
      (prev ? '<a class="btn btn-ghost" href="#/step/' + esc(prev.id) + '">&lsaquo; Back</a>' : '<a class="btn btn-ghost" href="#/">&lsaquo; All steps</a>') +
      (next ? '<a class="btn btn-primary" href="#/step/' + esc(next.id) + '">Next &rsaquo;</a>' : '<a class="btn btn-primary" href="#/">Finish &rsaquo;</a>') +
      "</nav>";

    var head = '<div class="crumbs"><a href="#/">&lsaquo; All steps</a></div>' +
      '<header class="step-head"><div class="eyebrow">Step ' + (i + 1) + " of " + STEPS.length + "</div>" +
      '<h1 id="stepTitle" tabindex="-1">' + esc(s.title) + "</h1>";

    if (s.status !== "ready") {
      main.innerHTML = head + '<div class="head-row">' + statusBadge("soon") + "</div></header>" +
        '<section class="section"><p>This step is not built yet. It will appear here once it is added to the system. It does not count against your progress.</p></section>' + navHtml;
      focusTitle();
      return;
    }

    var r = stepRecord(p, s.id);
    var st = stepStatus(p, s);
    var html = head + '<div class="head-row" id="statusRow">' + statusBadge(st) + "</div></header>";

    html += '<section class="section"><h2>Why this matters' + draftBadge(s.why.draft) + "</h2>" + paras(s.why.text) + "</section>";
    html += '<section class="section"><h2>What you need before you start' + draftBadge(s.before.draft) + "</h2>" + paras(s.before.text) + "</section>";

    html += '<section class="section"><h2>Action checklist</h2><ul class="checklist">';
    s.checklist.forEach(function (c) {
      var cid = "chk-" + c.id;
      html += '<li class="check-item"><label class="check-row" for="' + esc(cid) + '">' +
        '<input type="checkbox" id="' + esc(cid) + '" data-check="' + esc(c.id) + '"' + (r.checks[c.id] ? " checked" : "") + ">" +
        '<span class="check-text"><span class="check-title">' + esc((c.number ? c.number + " " : "") + c.title) + "</span>" +
        (c.detail && c.detail.draft ? draftBadge(true) : "") + "</span></label>";
      var body = "";
      if (c.detail) body += paras(c.detail.text);
      (c.prompts || []).forEach(function (pr) { body += promptHtml(pr); });
      if (c.next) body += '<p class="next-note">Next: ' + esc(c.next.text) + draftBadge(c.next.draft) + "</p>";
      if (body) html += '<div class="check-body">' + body + "</div>";
      html += "</li>";
    });
    html += "</ul></section>";

    (s.callouts || []).forEach(function (co) {
      html += '<section class="section callout"><h2>' + esc(co.label) + draftBadge(co.draft) + "</h2>" + paras(co.text) + "</section>";
    });

    if (s.tools && s.tools.length) {
      html += '<section class="section"><h2>Tools and links</h2><ul class="tools">';
      s.tools.forEach(function (t) {
        html += "<li>" + (t.url ? '<a href="' + esc(t.url) + '" target="_blank" rel="noopener">' + esc(t.label) + " &#8599;</a>" : '<span class="tool-label">' + esc(t.label) + "</span>") +
          draftBadge(t.draft) + (t.note ? '<span class="tool-note">' + esc(t.note) + "</span>" : "") + "</li>";
      });
      html += "</ul></section>";
    }

    html += '<section class="section section-done"><h2>Done when' + draftBadge(s.doneWhen.draft) + "</h2>" + paras(s.doneWhen.text) +
      '<div class="mark-done"><p class="ready-hint" id="readyHint"></p>' +
      '<button type="button" class="btn ' + (r.done ? "btn-ghost" : "btn-primary") + '" id="doneBtn">' + (r.done ? "Mark as not done" : "Mark this step done") + "</button></div></section>";

    html += '<section class="section"><h2><label for="notes">Your notes</label></h2>' +
      '<textarea id="notes" placeholder="Decisions, links, numbers, and ideas for this book.">' + esc(r.notes || "") + "</textarea>" +
      '<div class="saved-note" id="savedNote" aria-live="polite"></div></section>';

    html += navHtml;
    main.innerHTML = html;
    updateReadyHint(p, s);
    focusTitle();
  }

  function updateReadyHint(p, s) {
    var r = stepRecord(p, s.id);
    var hint = document.getElementById("readyHint");
    var row = document.getElementById("statusRow");
    if (row) row.innerHTML = statusBadge(stepStatus(p, s));
    if (!hint) return;
    var all = countChecked(p, s) === s.checklist.length;
    hint.textContent = r.done ? "Nice work. This step is done." : (all ? "Every task is checked. Confirm the result above, then mark this step done." : "");
  }

  function focusTitle() {
    window.scrollTo(0, 0);
    var t = document.getElementById("stepTitle");
    if (t) t.focus({ preventScroll: true });
  }

  // ---------- Step interactions (event delegation) ----------
  main.addEventListener("change", function (e) {
    var id = e.target.getAttribute("data-check");
    if (!id) return;
    var p = activeProject();
    var s = STEPS[stepIndex(currentStepId())];
    var r = stepRecord(p, s.id);
    if (e.target.checked) r.checks[id] = true; else delete r.checks[id];
    save();
    updateReadyHint(p, s);
  });

  var savedTimer;
  main.addEventListener("input", function (e) {
    if (e.target.id !== "notes") return;
    var p = activeProject();
    var s = STEPS[stepIndex(currentStepId())];
    stepRecord(p, s.id).notes = e.target.value;
    save();
    updateReadyHint(p, s);
    var n = document.getElementById("savedNote");
    n.textContent = "Saving...";
    clearTimeout(savedTimer);
    savedTimer = setTimeout(function () { n.textContent = storageOk ? "Saved" : "Not saved. Use Export to keep a copy."; }, 400);
  });

  main.addEventListener("click", function (e) {
    var copyBtn = e.target.closest("[data-copy]");
    if (copyBtn) {
      var pid = copyBtn.getAttribute("data-copy");
      var pr = null;
      STEPS.forEach(function (s) { (s.checklist || []).forEach(function (c) { (c.prompts || []).forEach(function (x) { if (x.id === pid) pr = x; }); }); });
      if (pr) copyText(pr.text, copyBtn);
      return;
    }
    if (e.target.id === "doneBtn") {
      var p = activeProject();
      var s = STEPS[stepIndex(currentStepId())];
      var r = stepRecord(p, s.id);
      var finish = function () {
        r.done = !r.done;
        save();
        toast(r.done ? "Step " + (stepIndex(s.id) + 1) + " marked done" : "Step marked as not done");
        renderStep(s.id);
      };
      if (!r.done && countChecked(p, s) < s.checklist.length) {
        ask({ title: "Some tasks are not checked", message: "Mark this step done anyway?", ok: "Mark done" })
          .then(function (yes) { if (yes) finish(); });
      } else {
        finish();
      }
    }
  });

  function copyText(text, btn) {
    function ok() {
      var old = btn.textContent;
      btn.textContent = "Copied";
      toast("Prompt copied. Paste it into Claude.");
      setTimeout(function () { btn.textContent = old; }, 1800);
    }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.top = "-1000px";
      document.body.appendChild(ta);
      ta.select();
      var done = false;
      try { done = document.execCommand("copy"); } catch (e) { done = false; }
      document.body.removeChild(ta);
      if (done) ok(); else toast("Copy did not work here. Select the prompt text and copy it by hand.");
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(ok, fallback);
    } else {
      fallback();
    }
  }

  // ---------- Projects dialog ----------
  var dlg = document.getElementById("projectsDialog");
  function renderProjectList() {
    var list = document.getElementById("projectList");
    if (!state.projects.length) { list.innerHTML = '<li class="muted">No book projects yet.</li>'; return; }
    list.innerHTML = state.projects.map(function (x) {
      var isActive = x.id === state.activeProjectId;
      return '<li data-pid="' + esc(x.id) + '"><span class="pname">' + esc(x.title) +
        (isActive ? ' <span class="pactive">Open now</span>' : "") + "</span>" +
        (isActive ? "" : '<button type="button" class="btn btn-ghost btn-small" data-act="open">Open</button>') +
        '<button type="button" class="btn btn-ghost btn-small" data-act="rename">Rename</button>' +
        '<button type="button" class="btn btn-danger btn-small" data-act="delete">Delete</button></li>';
    }).join("");
  }
  document.getElementById("manageBtn").addEventListener("click", function () {
    renderProjectList();
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  });
  document.getElementById("projectList").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]");
    if (!btn) return;
    var pid = btn.closest("li").getAttribute("data-pid");
    var proj = state.projects.filter(function (x) { return x.id === pid; })[0];
    if (!proj) return;
    var act = btn.getAttribute("data-act");
    var after = function () { save(); renderProjectList(); render(); };
    if (act === "open") {
      state.activeProjectId = pid;
      after();
    } else if (act === "rename") {
      ask({ title: "Rename book", message: "New title for this book:", input: true, value: proj.title, ok: "Save" }).then(function (v) {
        if (!v || !v.trim()) return;
        proj.title = v.trim();
        after();
      });
    } else if (act === "delete") {
      ask({ title: "Delete this book?", message: 'This removes "' + proj.title + '" and all its progress and notes. Export first if you want a backup.', ok: "Delete", danger: true }).then(function (yes) {
        if (!yes) return;
        state.projects = state.projects.filter(function (x) { return x.id !== pid; });
        if (state.activeProjectId === pid) state.activeProjectId = state.projects[0] ? state.projects[0].id : null;
        after();
      });
    }
  });
  function addProjectFromDialog() {
    var input = document.getElementById("newProjectName");
    var v = input.value.trim();
    if (!v) { input.focus(); return; }
    createProject(v);
    input.value = "";
    renderProjectList();
    render();
    toast("Created " + v);
  }
  document.getElementById("addProjectBtn").addEventListener("click", addProjectFromDialog);
  document.getElementById("newProjectName").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); addProjectFromDialog(); }
  });

  // ---------- Export / Import ----------
  // When the walkthrough runs as a hosted page on claude.ai, files must be saved
  // through the host's save feature. When opened as a plain file, use a normal download.
  var hostDownloads = null;
  if (window.claude && typeof window.claude.use === "function") {
    window.claude.use("downloads").then(function (d) { hostDownloads = d; }, function () {});
  }

  document.getElementById("exportBtn").addEventListener("click", function () {
    var payload = { app: "book-writing-profit-system", exportVersion: 1, exportedAt: new Date().toISOString(), data: state };
    var json = JSON.stringify(payload, null, 2);
    var filename = "book-writing-progress-" + new Date().toISOString().slice(0, 10) + ".json";
    if (hostDownloads) {
      hostDownloads.save({ filename: filename, data: json }).then(function () {
        toast("Backup saved");
      }, function (err) {
        var code = err && err.code;
        if (code === "declined") toast("Backup not saved");
        else if (code === "rate_limited") toast("A save is already waiting. Try again in a moment.");
        else toast("Saving files is not available here. Download the walkthrough file to export.");
      });
      return;
    }
    var blob = new Blob([json], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast("Backup downloaded");
  });

  var fileInput = document.getElementById("importFile");
  document.getElementById("importBtn").addEventListener("click", function () { fileInput.value = ""; fileInput.click(); });
  fileInput.addEventListener("change", function () {
    var f = fileInput.files && fileInput.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      var incoming;
      try {
        var parsed = JSON.parse(reader.result);
        incoming = parsed && parsed.data ? parsed.data : parsed;
      } catch (e) { incoming = null; }
      if (!isValidState(incoming)) { toast("That file is not a progress backup from this walkthrough."); return; }
      var names = incoming.projects.map(function (x) { return x.title; }).join(", ");
      ask({ title: "Import progress?", message: "Book projects in this file: " + names + ".\n\nA book that is already here will be replaced by the version in the file. Other books stay as they are.", ok: "Import" }).then(function (yes) {
        if (yes) applyImport(incoming);
      });
    };
    reader.readAsText(f);
  });

  function applyImport(incoming) {
      incoming.projects.forEach(function (ip) {
        var idx = -1;
        state.projects.forEach(function (x, k) { if (x.id === ip.id) idx = k; });
        if (idx >= 0) state.projects[idx] = ip; else state.projects.push(ip);
      });
      if (incoming.activeProjectId && state.projects.some(function (x) { return x.id === incoming.activeProjectId; })) {
        state.activeProjectId = incoming.activeProjectId;
      } else if (!state.activeProjectId && state.projects[0]) {
        state.activeProjectId = state.projects[0].id;
      }
      save();
      render();
      toast("Progress imported");
  }

  // ---------- Router ----------
  function currentStepId() {
    var m = location.hash.match(/^#\/step\/([a-z0-9-]+)/);
    return m ? m[1] : null;
  }
  function render() {
    activeProject();
    renderProjectSelect();
    var id = currentStepId();
    if (id) renderStep(id); else renderHome();
    document.title = (id && stepIndex(id) >= 0 ? STEPS[stepIndex(id)].title + " | " : "") + SETTINGS.title;
  }
  window.addEventListener("hashchange", render);
  render();
  if (!storageOk) toast("This browser is not saving your progress. Use Export to keep a copy.");
})();
