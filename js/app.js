/* MetWith — voice-activated meeting records. Data lives on this device only. */
(function () {
  "use strict";

  const STORE_KEY = "metwith.records.v1";
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const viewList = $("view-list");
  const viewForm = $("view-form");
  const recordsEl = $("records");
  const emptyState = $("empty-state");
  const searchEl = $("search");
  const form = $("record-form");
  const overlay = $("voice-overlay");
  const heardEl = $("heard");
  const listeningLabel = $("listening-label");
  const toastEl = $("toast");

  // ---------- Storage ----------
  function load() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY)) || [];
    } catch (e) {
      return [];
    }
  }
  function save(records) {
    localStorage.setItem(STORE_KEY, JSON.stringify(records));
  }
  let records = load();

  // ---------- Helpers ----------
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function nowLocalInput() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }
  function fmtWhen(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    return d.toLocaleString(undefined, {
      weekday: "short", year: "numeric", month: "short",
      day: "numeric", hour: "2-digit", minute: "2-digit",
    });
  }
  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toastEl.classList.add("hidden"), 2600);
  }

  // ---------- Rendering ----------
  function render() {
    const q = searchEl.value.trim().toLowerCase();
    const list = records
      .slice()
      .sort((a, b) => (b.when || "").localeCompare(a.when || ""))
      .filter((r) => {
        if (!q) return true;
        return [r.name, r.place, r.contact, r.notes]
          .join(" ").toLowerCase().includes(q);
      });

    recordsEl.innerHTML = "";
    emptyState.classList.toggle("hidden", records.length !== 0);

    list.forEach((r) => {
      const card = document.createElement("div");
      card.className = "record-card";
      card.tabIndex = 0;
      card.innerHTML =
        `<div class="rc-name">${esc(r.name) || "(no name)"}</div>` +
        `<div class="rc-meta">${esc(fmtWhen(r.when))}${r.place ? " · " + esc(r.place) : ""}</div>` +
        (r.contact ? `<div class="rc-line"><span class="lbl">Contact:</span> ${esc(r.contact)}</div>` : "") +
        (r.notes ? `<div class="rc-line">${esc(r.notes)}</div>` : "");
      card.addEventListener("click", () => openForm(r.id));
      recordsEl.appendChild(card);
    });
  }

  // ---------- Views ----------
  function showList() {
    viewForm.classList.add("hidden");
    viewList.classList.remove("hidden");
    render();
  }
  function openForm(id) {
    const r = id ? records.find((x) => x.id === id) : null;
    $("record-id").value = r ? r.id : "";
    $("f-name").value = r ? r.name || "" : "";
    $("f-when").value = r ? r.when || nowLocalInput() : nowLocalInput();
    $("f-place").value = r ? r.place || "" : "";
    $("f-contact").value = r ? r.contact || "" : "";
    $("f-notes").value = r ? r.notes || "" : "";

    // (re)build the delete button only when editing
    const actions = form.querySelector(".form-actions");
    const existing = $("delete-btn");
    if (existing) existing.remove();
    if (r) {
      const del = document.createElement("button");
      del.type = "button";
      del.id = "delete-btn";
      del.className = "btn danger";
      del.textContent = "Delete";
      del.addEventListener("click", () => {
        if (confirm("Delete this record?")) {
          records = records.filter((x) => x.id !== r.id);
          save(records);
          toast("Deleted");
          showList();
        }
      });
      actions.appendChild(del);
    }

    viewList.classList.add("hidden");
    viewForm.classList.remove("hidden");
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("record-id").value;
    const data = {
      name: $("f-name").value.trim(),
      when: $("f-when").value,
      place: $("f-place").value.trim(),
      contact: $("f-contact").value.trim(),
      notes: $("f-notes").value.trim(),
    };
    if (id) {
      const r = records.find((x) => x.id === id);
      Object.assign(r, data);
    } else {
      records.push(Object.assign({ id: uid() }, data));
    }
    save(records);
    toast("Saved");
    showList();
  });

  $("cancel-btn").addEventListener("click", showList);
  $("now-btn").addEventListener("click", () => ($("f-when").value = nowLocalInput()));
  searchEl.addEventListener("input", render);

  // ---------- Speech recognition core ----------
  function recognise({ continuous = false, onResult, onInterim, onEnd } = {}) {
    if (!SR) {
      toast("Voice input isn't supported in this browser. Try Chrome or Safari.");
      onEnd && onEnd(null);
      return null;
    }
    const rec = new SR();
    rec.lang = navigator.language || "en-US";
    rec.interimResults = true;
    rec.continuous = continuous;
    let finalText = "";

    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) finalText += t + " ";
        else interim += t;
      }
      onInterim && onInterim((finalText + interim).trim());
    };
    rec.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        toast("Microphone permission is blocked. Enable it in your browser settings.");
      } else if (ev.error === "no-speech") {
        toast("Didn't catch that — try again.");
      }
    };
    rec.onend = () => {
      onResult && onResult(finalText.trim());
      onEnd && onEnd(finalText.trim());
    };
    try { rec.start(); } catch (e) { /* already started */ }
    return rec;
  }

  // ---------- Per-field dictation ----------
  document.querySelectorAll(".icon-btn.mic[data-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const field = $(btn.dataset.target);
      if (btn.classList.contains("listening") && btn._rec) {
        btn._rec.stop();
        return;
      }
      btn.classList.add("listening");
      const base = field.value ? field.value.trim() + " " : "";
      btn._rec = recognise({
        onInterim: (t) => { field.value = base + t; },
        onEnd: () => { btn.classList.remove("listening"); btn._rec = null; },
      });
    });
  });

  // ---------- Search by voice ----------
  $("search-mic").addEventListener("click", () => {
    const btn = $("search-mic");
    btn.classList.add("listening");
    recognise({
      onInterim: (t) => { searchEl.value = t; render(); },
      onEnd: () => btn.classList.remove("listening"),
    });
  });

  // ---------- Guided "Add by voice" flow ----------
  // Walks through each field, speaking a prompt then listening.
  const STEPS = [
    { key: "name", label: "Who did you meet? Say their name.", target: "f-name" },
    { key: "place", label: "Where did you meet them?", target: "f-place" },
    { key: "contact", label: "Their contact details? (phone, email, company)", target: "f-contact" },
    { key: "notes", label: "Any notes? Or say 'skip'.", target: "f-notes" },
  ];
  let activeRec = null;
  let activeRun = null; // the interview in progress; each run has its own "stopped" marker

  function speak(text) {
    return new Promise((resolve) => {
      if (!("speechSynthesis" in window)) return resolve();
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = navigator.language || "en-US";
        u.onend = resolve;
        u.onerror = resolve;
        window.speechSynthesis.speak(u);
        setTimeout(resolve, 4000); // safety net
      } catch (e) { resolve(); }
    });
  }

  function isSkip(t) {
    return /^(skip|none|no|nothing|n\/a)\.?$/i.test((t || "").trim());
  }

  async function runVoiceFlow() {
    if (!SR) {
      toast("Voice input isn't supported here. Try Chrome or Safari, then add by hand.");
      openForm(null);
      return;
    }
    openForm(null); // fresh form, prefilled with current date/time
    overlay.classList.remove("hidden");
    const draft = {};
    const run = { stopped: false };
    activeRun = run;

    for (const step of STEPS) {
      listeningLabel.textContent = step.label;
      heardEl.textContent = "";
      await speak(step.label);
      if (run.stopped) return;
      const said = await listenOnce();
      if (run.stopped) return; // discard the half-finished answer
      if (said && !isSkip(said)) {
        draft[step.key] = said;
        $(step.target).value = said;
      }
    }

    activeRun = null;
    overlay.classList.add("hidden");
    window.speechSynthesis && window.speechSynthesis.cancel();
    toast("Review and save");
  }

  // Listen for a single utterance, resolve when the user pauses / stops.
  function listenOnce() {
    return new Promise((resolve) => {
      activeRec = recognise({
        onInterim: (t) => { heardEl.textContent = t; },
        onEnd: (t) => { activeRec = null; resolve(t || ""); },
      });
      if (!activeRec) resolve("");
    });
  }

  $("voice-stop").addEventListener("click", () => {
    if (activeRun) activeRun.stopped = true;
    activeRun = null;
    if (activeRec) activeRec.abort();
    overlay.classList.add("hidden");
    window.speechSynthesis && window.speechSynthesis.cancel();
    toast("Interview stopped. Type the rest, then tap Save.");
  });

  $("add-voice-btn").addEventListener("click", runVoiceFlow);

  // ---------- Export / Import ----------
  $("export-btn").addEventListener("click", () => {
    if (!records.length) { toast("Nothing to export yet."); return; }
    const blob = new Blob([JSON.stringify(records, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `metwith-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Backup downloaded");
  });

  $("import-btn").addEventListener("click", () => $("import-file").click());
  $("import-file").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const incoming = JSON.parse(reader.result);
        if (!Array.isArray(incoming)) throw new Error("bad format");
        const byId = {};
        records.concat(incoming).forEach((r) => {
          if (r && r.name !== undefined) byId[r.id || uid()] = Object.assign({ id: uid() }, r);
        });
        records = Object.values(byId);
        save(records);
        render();
        toast(`Imported — ${incoming.length} record(s)`);
      } catch (err) {
        toast("Couldn't read that file.");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  // ---------- Service worker (offline) ----------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }

  // ---------- Go ----------
  showList();
})();
