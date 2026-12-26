/* MetWith — voice-activated meeting records. Data lives on this device only. */
(function () {
  "use strict";

  const STORE_KEY = "metwith.records.v1";
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  // We prefer the device's OWN speech recognition (true tap-and-talk) whenever
  // the browser exposes it — including newer iPhone/iPad versions. Only when it
  // is absent, or proves broken at runtime (older iOS Safari sometimes exposes
  // it but it fails), do we fall back to the keyboard's built-in microphone key.
  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let engineBroken = false; // set true once the speech engine fails at runtime
  try { engineBroken = localStorage.getItem("metwith.speech.broken") === "1"; } catch (e) {}
  // Errors that mean the engine itself isn't usable (as opposed to the user just
  // not speaking). On these we switch that device to the keyboard-mic fallback.
  const ENGINE_FAILURES = [
    "service-not-allowed", "audio-capture", "network",
    "language-not-supported", "construct-failed", "start-failed", "unsupported",
  ];
  function useKeyboard() { return !SR || engineBroken; }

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
  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toastEl.classList.add("hidden"), ms || 2600);
  }

  // Focus a field so the on-screen keyboard appears, and remind the user to use
  // the keyboard's built-in microphone key. Used when no speech engine works.
  function focusForKeyboardDictation(field) {
    if (!field) return;
    field.focus();
    try {
      const end = field.value.length;
      field.setSelectionRange(end, end);
    } catch (e) { /* some input types don't allow setSelectionRange */ }
    toast("Now tap the 🎤 on your keyboard and start talking.", 5000);
  }

  // Permanently switch this device to keyboard dictation (remembered), used when
  // the speech engine turns out not to work. Sends the user to the keyboard mic.
  function markEngineBroken(field) {
    engineBroken = true;
    try { localStorage.setItem("metwith.speech.broken", "1"); } catch (e) {}
    maybeShowKeyboardTip();
    if (field) focusForKeyboardDictation(field);
  }

  // Decide what to do when speech recognition reports an error.
  function handleSpeechError(err, field) {
    if (ENGINE_FAILURES.indexOf(err) !== -1 || (err === "not-allowed" && isIOS)) {
      markEngineBroken(field); // engine unusable here — fall back to keyboard
    } else if (err === "not-allowed") {
      toast("Microphone permission is blocked. Enable it in your browser settings.", 5000);
    } else if (err === "no-speech") {
      toast("Didn't catch that — try again.");
    }
    // "aborted" (we stopped it on purpose) needs no message.
  }

  // ---------- Contact card (vCard) ----------
  // Build a standard vCard so the phone can add the person to its Contacts app.
  function vcardEscape(s) {
    return String(s || "")
      .replace(/\\/g, "\\\\").replace(/\n/g, "\\n")
      .replace(/,/g, "\\,").replace(/;/g, "\\;");
  }
  function splitName(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return { first: parts[0] || "", last: "" };
    return { first: parts.slice(0, -1).join(" "), last: parts[parts.length - 1] };
  }
  function buildVCard(r) {
    const nm = (r.name || "").trim() || "Unknown";
    const { first, last } = splitName(nm);
    const contact = r.contact || "";
    const emails = contact.match(/[^\s,;]+@[^\s,;]+\.[^\s,;]+/g) || [];
    // A phone is a run of 7+ digits, allowing +, spaces, (), - and dots.
    const phones = contact.match(/\+?\d[\d\s().\-]{5,}\d/g) || [];
    const lines = [
      "BEGIN:VCARD", "VERSION:3.0",
      "N:" + vcardEscape(last) + ";" + vcardEscape(first) + ";;;",
      "FN:" + vcardEscape(nm),
    ];
    emails.forEach((e) => lines.push("EMAIL;TYPE=INTERNET:" + vcardEscape(e.trim())));
    phones.forEach((p) => lines.push("TEL;TYPE=CELL:" + vcardEscape(p.trim())));
    const note = [];
    if (r.when) note.push("Met: " + fmtWhen(r.when));
    if (r.place) note.push("Where: " + r.place);
    if (contact) note.push("Contact: " + contact);
    if (r.notes) note.push(r.notes);
    if (note.length) lines.push("NOTE:" + vcardEscape(note.join("\n")));
    lines.push("END:VCARD");
    return lines.join("\r\n");
  }
  function addToContacts(r) {
    const blob = new Blob([buildVCard(r)], { type: "text/vcard;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = ((r.name || "contact").replace(/[^\w.\-]+/g, "_") || "contact") + ".vcf";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast("Opening the contact card — choose “Add to Contacts”.", 4500);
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

    // (re)build the per-record buttons only when editing an existing record
    const actions = form.querySelector(".form-actions");
    const existing = $("delete-btn");
    if (existing) existing.remove();
    const existingContact = $("contact-btn");
    if (existingContact) existingContact.remove();
    if (r) {
      const addc = document.createElement("button");
      addc.type = "button";
      addc.id = "contact-btn";
      addc.className = "btn contacts";
      addc.textContent = "📇 Add to Contacts";
      addc.addEventListener("click", () => addToContacts(r));
      actions.insertAdjacentElement("beforebegin", addc);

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
  function recognise({ continuous = false, onResult, onInterim, onEnd, onError } = {}) {
    if (!SR) {
      onError && onError("unsupported");
      onEnd && onEnd(null);
      return null;
    }
    let rec;
    try {
      rec = new SR();
    } catch (e) {
      onError && onError("construct-failed");
      onEnd && onEnd(null);
      return null;
    }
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
    rec.onerror = (ev) => { onError && onError(ev.error); };
    rec.onend = () => {
      onResult && onResult(finalText.trim());
      onEnd && onEnd(finalText.trim());
    };
    try {
      rec.start();
    } catch (e) {
      onError && onError("start-failed");
      onEnd && onEnd("");
      return null;
    }
    return rec;
  }

  // ---------- Per-field dictation ----------
  document.querySelectorAll(".icon-btn.mic[data-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const field = $(btn.dataset.target);
      // No usable speech engine (older iOS, etc.) — use the keyboard's mic key.
      if (useKeyboard()) {
        focusForKeyboardDictation(field);
        return;
      }
      if (btn.classList.contains("listening") && btn._rec) {
        btn._rec.stop();
        return;
      }
      btn.classList.add("listening");
      const base = field.value ? field.value.trim() + " " : "";
      btn._rec = recognise({
        onInterim: (t) => { field.value = base + t; },
        onError: (err) => handleSpeechError(err, field),
        onEnd: () => { btn.classList.remove("listening"); btn._rec = null; },
      });
      if (!btn._rec) btn.classList.remove("listening");
    });
  });

  // ---------- Search by voice ----------
  $("search-mic").addEventListener("click", () => {
    const btn = $("search-mic");
    if (useKeyboard()) {
      focusForKeyboardDictation(searchEl);
      return;
    }
    btn.classList.add("listening");
    const rec = recognise({
      onInterim: (t) => { searchEl.value = t; render(); },
      onError: (err) => handleSpeechError(err, searchEl),
      onEnd: () => btn.classList.remove("listening"),
    });
    if (!rec) btn.classList.remove("listening");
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

  // Pick the nicest available voice. Apple's actual "Siri" voice isn't exposed to
  // web apps, but iPhones/iPads offer high-quality system voices that sound close;
  // we prefer a local, enhanced/premium voice in the user's language.
  let preferredVoice = null;
  function pickVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;
    const lang = navigator.language || "en-US";
    const base = lang.split("-")[0].toLowerCase();
    const inLang = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(base));
    const pool = inLang.length ? inLang : voices;
    const niceNames = ["siri", "samantha", "serena", "martha", "nicky", "aaron",
      "karen", "moira", "daniel", "arthur", "catherine", "google"];
    function score(v) {
      let s = 0;
      const n = (v.name || "").toLowerCase();
      if (v.localService) s += 2;
      if (v.lang && v.lang.toLowerCase() === lang.toLowerCase()) s += 2;
      if (n.includes("enhanced") || n.includes("premium")) s += 3;
      if (niceNames.some((p) => n.includes(p))) s += 2;
      return s;
    }
    return pool.slice().sort((a, b) => score(b) - score(a))[0] || null;
  }
  if ("speechSynthesis" in window) {
    preferredVoice = pickVoice();
    // Voices often load asynchronously; refresh when they arrive.
    window.speechSynthesis.onvoiceschanged = () => { preferredVoice = pickVoice(); };
  }

  function speak(text) {
    return new Promise((resolve) => {
      if (!("speechSynthesis" in window)) return resolve();
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = navigator.language || "en-US";
        if (!preferredVoice) preferredVoice = pickVoice();
        if (preferredVoice) u.voice = preferredVoice;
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

  // Fall out of the spoken interview and let the user finish on the keyboard.
  function bailToKeyboard(run) {
    if (run) run.stopped = true;
    activeRun = null;
    if (activeRec) { try { activeRec.abort(); } catch (e) {} activeRec = null; }
    overlay.classList.add("hidden");
    window.speechSynthesis && window.speechSynthesis.cancel();
    markEngineBroken($("f-name")); // remembers keyboard mode and focuses the form
  }

  async function runVoiceFlow() {
    // No usable speech engine: open a fresh record and point the user at their
    // keyboard's microphone key — the reliable way to dictate on those devices.
    if (useKeyboard()) {
      openForm(null);
      focusForKeyboardDictation($("f-name"));
      toast(
        "Tap each box, then press the 🎤 on your keyboard to talk. Tap Save when done.",
        6000
      );
      return;
    }
    openForm(null); // fresh form, prefilled with current date/time
    overlay.classList.remove("hidden");
    const draft = {};
    const run = { stopped: false, engineFailed: false };
    activeRun = run;

    for (const step of STEPS) {
      listeningLabel.textContent = step.label;
      heardEl.textContent = "";
      await speak(step.label);
      if (run.stopped) return;
      const said = await listenOnce(run);
      if (run.engineFailed) { bailToKeyboard(run); return; } // engine died mid-run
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
  function listenOnce(run) {
    return new Promise((resolve) => {
      activeRec = recognise({
        onInterim: (t) => { heardEl.textContent = t; },
        onError: (err) => {
          if (run && (ENGINE_FAILURES.indexOf(err) !== -1 || (err === "not-allowed" && isIOS))) {
            run.engineFailed = true;
          }
        },
        onEnd: (t) => { activeRec = null; resolve(t || ""); },
      });
      if (!activeRec && run) run.engineFailed = true;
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

  // ---------- First-run voice tip (iPhone/iPad only) ----------
  // Shown once so users know to use the keyboard's microphone key. Dismissal is
  // remembered; wrapped in try/catch because localStorage can be unavailable.
  function maybeShowKeyboardTip() {
    if (!useKeyboard()) return;
    if (document.querySelector(".voice-note")) return; // already on screen
    let dismissed = false;
    try { dismissed = localStorage.getItem("metwith.voicetip.dismissed") === "1"; } catch (e) {}
    if (dismissed) return;

    const note = document.createElement("div");
    note.className = "voice-note";
    note.innerHTML =
      "<span>🎤 <strong>Voice tip:</strong> tap any box, then press the microphone key " +
      "on your phone's keyboard and start talking.</span>";
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Got it";
    close.addEventListener("click", () => {
      note.remove();
      try { localStorage.setItem("metwith.voicetip.dismissed", "1"); } catch (e) {}
    });
    note.appendChild(close);
    viewList.insertBefore(note, viewList.firstChild);
  }
  maybeShowKeyboardTip();

  // ---------- Service worker (offline) ----------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }

  // ---------- Go ----------
  showList();
})();
