/* ── STATE ─────────────────────────────────────────────────────────── */
let appData = {};
let routineEntries = [];
let selectedMood = "";
let currentView = "dashboard";

/* ── INIT ──────────────────────────────────────────────────────────── */
document.addEventListener("DOMContentLoaded", () => {
  setTimeOfDay();
  loadData();
  bindNav();
  bindSidebar();
  bindMoods();
  document.getElementById("addHabitBtn").addEventListener("click", () => openModal("addHabitModal"));
  document.getElementById("addEntryBtn").addEventListener("click", () => openModal("addEntryModal"));
  document.getElementById("saveRoutineBtn").addEventListener("click", saveRoutine);
  document.getElementById("getAIBtn").addEventListener("click", getAIFeedback);
});

/* ── DATA ──────────────────────────────────────────────────────────── */
async function loadData() {
  try {
    const res = await fetch("/api/data");
    appData = await res.json();
    renderAll();
  } catch (e) {
    showToast("Failed to load data");
  }
}

function renderAll() {
  renderDashboard();
  renderHabits();
  renderLeaderboard();
  document.getElementById("topXP").textContent = appData.xp + " XP";
  document.getElementById("usernameDisplay").textContent = capitalize(appData.username || "");
}

/* ── DASHBOARD ─────────────────────────────────────────────────────── */
function renderDashboard() {
  const { xp, level, xp_in_level, badges, habits } = appData;

  document.getElementById("dashLevel").textContent = level;
  document.getElementById("dashXP").textContent = xp;
  document.getElementById("dashXPNext").textContent = 100 - xp_in_level;

  // Ring progress
  const pct = xp_in_level;
  const circumference = 213.6;
  const offset = circumference - (circumference * pct / 100);
  document.getElementById("ringCircle").style.strokeDashoffset = offset;
  document.getElementById("ringPct").textContent = pct + "%";

  // Stats
  const totalHabits = habits.length;
  const doneToday = habits.filter(h => h.completed_today).length;
  const bestStreak = habits.reduce((max, h) => Math.max(max, h.streak), 0);

  document.getElementById("statsRow").innerHTML = `
    <div class="stat-card">
      <div class="stat-val">${totalHabits}</div>
      <div class="stat-lbl">Habits</div>
    </div>
    <div class="stat-card">
      <div class="stat-val" style="color:var(--green)">${doneToday}</div>
      <div class="stat-lbl">Done Today</div>
    </div>
    <div class="stat-card">
      <div class="stat-val" style="color:var(--yellow)">${bestStreak}</div>
      <div class="stat-lbl">Best Streak</div>
    </div>
  `;

  // Badges
  const bw = document.getElementById("badgesWrap");
  if (badges && badges.length) {
    bw.innerHTML = badges.map(b => `<span class="badge">🏅 ${b}</span>`).join("");
  } else {
    bw.innerHTML = `<span class="no-badges">No badges yet — keep going!</span>`;
  }

  // Today's habits quick view
  const th = document.getElementById("todayHabits");
  if (!habits.length) {
    th.innerHTML = `<div class="empty-state"><div class="empty-icon">☑</div><p>No habits yet. Add your first one!</p></div>`;
    return;
  }
  th.innerHTML = habits.slice(0, 5).map(h => habitCardHTML(h)).join("");
  attachHabitCardListeners(th);
}

/* ── HABITS ────────────────────────────────────────────────────────── */
function renderHabits() {
  const { habits } = appData;
  const el = document.getElementById("habitsList");
  if (!habits || !habits.length) {
    el.innerHTML = `<div class="empty-state"><div class="empty-icon">☑</div><p>No habits tracked yet.</p></div>`;
    return;
  }
  // sort: undone first, then by score
  const sorted = [...habits].sort((a, b) => {
    if (a.completed_today !== b.completed_today) return a.completed_today ? 1 : -1;
    return b.score - a.score;
  });
  el.innerHTML = sorted.map(h => habitCardHTML(h, true)).join("");
  attachHabitCardListeners(el);
}

function habitCardHTML(h, showDelete = false) {
  const done = h.completed_today;
  return `
    <div class="habit-card ${done ? 'done' : ''}" data-name="${h.name}">
      <button class="habit-check" data-name="${h.name}" title="${done ? 'Done!' : 'Mark complete'}">
        ${done ? '✓' : ''}
      </button>
      <div class="habit-info">
        <div class="habit-name">${h.name}</div>
        <div class="habit-meta">${h.total_completions} completions · ${h.longest_streak} best streak</div>
      </div>
      <div class="habit-streak">
        <div class="streak-num">${h.streak}</div>
        <div class="streak-lbl">Streak</div>
      </div>
      ${showDelete ? `<button class="habit-del" data-del="${h.name}" title="Delete">✕</button>` : ''}
    </div>
  `;
}

function attachHabitCardListeners(container) {
  container.querySelectorAll(".habit-check").forEach(btn => {
    btn.addEventListener("click", () => markHabit(btn.dataset.name));
  });
  container.querySelectorAll(".habit-del").forEach(btn => {
    btn.addEventListener("click", () => deleteHabit(btn.dataset.del));
  });
}

async function markHabit(name) {
  const res = await fetch("/api/habits/mark", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name })
  });
  const data = await res.json();
  if (data.success) {
    showToast(`+${data.xp_gained} XP · ${capitalize(name)} done! 🔥`);
    if (data.new_badges && data.new_badges.length) {
      setTimeout(() => showToast(`🏅 Badge unlocked: ${data.new_badges[0]}!`), 1500);
    }
    await loadData();
  } else {
    showToast(data.error || "Error");
  }
}

async function deleteHabit(name) {
  if (!confirm(`Delete "${name}"? This can't be undone.`)) return;
  const res = await fetch("/api/habits/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name })
  });
  const data = await res.json();
  if (data.success) { showToast("Habit deleted"); await loadData(); }
  else showToast(data.error || "Error");
}

async function submitAddHabit() {
  const name = document.getElementById("newHabitName").value.trim();
  const reminder = document.getElementById("newHabitReminder").value;
  if (!name) { showToast("Enter a habit name"); return; }
  const res = await fetch("/api/habits/add", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, reminder })
  });
  const data = await res.json();
  if (data.success) {
    showToast(`${capitalize(name)} added!`);
    closeModal("addHabitModal");
    document.getElementById("newHabitName").value = "";
    document.getElementById("newHabitReminder").value = "";
    await loadData();
  } else {
    showToast(data.error || "Error");
  }
}

/* ── ROUTINE ───────────────────────────────────────────────────────── */
function renderRoutineEntries() {
  const el = document.getElementById("routineEntries");
  if (!routineEntries.length) {
    el.innerHTML = `<div class="empty-state" style="padding:24px"><div class="empty-icon">◷</div><p>No entries yet</p></div>`;
    return;
  }
  el.innerHTML = routineEntries.map((e, i) => `
    <div class="entry-card">
      <div class="entry-type-dot ${e.type}"></div>
      <div class="entry-info">
        <div class="entry-time">${e.time} · <span style="color:var(--text)">${e.type}</span></div>
        <div class="entry-activity">${e.activity}</div>
        ${e.note ? `<div class="entry-note">${e.note}</div>` : ''}
      </div>
    </div>
  `).join("");
}

function submitEntry() {
  const time = document.getElementById("entryTime").value.trim();
  const activity = document.getElementById("entryActivity").value.trim();
  const type = document.getElementById("entryType").value;
  const note = document.getElementById("entryNote").value.trim();
  if (!time || !activity) { showToast("Fill time and activity"); return; }
  routineEntries.push({ time, activity, type, note });
  renderRoutineEntries();
  closeModal("addEntryModal");
  ["entryTime","entryActivity","entryNote"].forEach(id => document.getElementById(id).value = "");
  document.getElementById("entryType").value = "Productive";
}

async function saveRoutine() {
  if (!routineEntries.length) { showToast("Add at least one entry"); return; }
  const res = await fetch("/api/routine/log", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ entries: routineEntries })
  });
  const data = await res.json();
  if (data.success) showToast("Routine saved ✓");
  else showToast("Error saving");
}

/* ── AI COACH ──────────────────────────────────────────────────────── */
function bindMoods() {
  document.getElementById("moodRow").addEventListener("click", e => {
    const btn = e.target.closest(".mood-btn");
    if (!btn) return;
    document.querySelectorAll(".mood-btn").forEach(b => b.classList.remove("selected"));
    btn.classList.add("selected");
    selectedMood = btn.dataset.mood;
  });
}

async function getAIFeedback() {
  if (!selectedMood) { showToast("Select your mood first"); return; }
  if (!routineEntries.length) { showToast("Log your routine first (Daily Routine tab)"); return; }

  const btn = document.getElementById("getAIBtn");
  const wrap = document.getElementById("aiResponseWrap");
  const resp = document.getElementById("aiResponse");

  btn.disabled = true;
  btn.textContent = "Analysing...";
  wrap.style.display = "block";
  resp.innerHTML = `<div class="loading"><div class="spin"></div> AI is thinking...</div>`;

  const res = await fetch("/api/ai/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mood: selectedMood, entries: routineEntries })
  });
  const data = await res.json();

  btn.disabled = false;
  btn.textContent = "✦ Analyse My Day";

  if (data.response) {
    resp.textContent = data.response;
  } else {
    resp.textContent = data.error || "Something went wrong.";
  }
}

/* ── LEADERBOARD ───────────────────────────────────────────────────── */
async function renderLeaderboard() {
  const el = document.getElementById("leaderboardList");
  el.innerHTML = `<div class="loading"><div class="spin"></div> Loading...</div>`;
  const res = await fetch("/api/leaderboard");
  const users = await res.json();
  if (!users.length) { el.innerHTML = `<div class="empty-state"><p>No users yet</p></div>`; return; }
  el.innerHTML = users.map((u, i) => {
    const medals = ["gold","silver","bronze"];
    const cls = medals[i] || "";
    const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i+1}`;
    return `
      <div class="lb-row">
        <div class="lb-rank ${cls}">${medal}</div>
        <div class="lb-info">
          <div class="lb-name">${u.username}</div>
          <div class="lb-sub">Level ${u.level} · ${u.badges} badge${u.badges !== 1 ? 's' : ''}</div>
        </div>
        <div class="lb-xp">${u.xp} XP</div>
      </div>
    `;
  }).join("");
}

/* ── NAVIGATION ────────────────────────────────────────────────────── */
function bindNav() {
  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.addEventListener("click", () => {
      const view = btn.dataset.view;
      switchView(view);
      closeSidebar();
    });
  });
}

function switchView(view) {
  currentView = view;
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
  const el = document.getElementById("view-" + view);
  if (el) el.classList.add("active");
  const btn = document.querySelector(`[data-view="${view}"]`);
  if (btn) btn.classList.add("active");

  const titles = { dashboard: "Dashboard", habits: "My Habits", routine: "Daily Routine", ai: "AI Coach", leaderboard: "Leaderboard" };
  document.getElementById("topbarTitle").textContent = titles[view] || "";

  if (view === "leaderboard") renderLeaderboard();
  if (view === "routine") renderRoutineEntries();
}

/* ── SIDEBAR ───────────────────────────────────────────────────────── */
function bindSidebar() {
  document.getElementById("menuBtn").addEventListener("click", openSidebar);
  document.getElementById("sidebarClose").addEventListener("click", closeSidebar);
  document.getElementById("overlay").addEventListener("click", closeSidebar);
}
function openSidebar() {
  document.getElementById("sidebar").classList.add("open");
  document.getElementById("overlay").classList.add("active");
}
function closeSidebar() {
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("overlay").classList.remove("active");
}

/* ── MODALS ────────────────────────────────────────────────────────── */
function openModal(id) { document.getElementById(id).classList.add("open"); }
function closeModal(id) { document.getElementById(id).classList.remove("open"); }

document.querySelectorAll(".modal-bg").forEach(bg => {
  bg.addEventListener("click", e => { if (e.target === bg) bg.classList.remove("open"); });
});

/* ── UTILS ─────────────────────────────────────────────────────────── */
function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; }

function setTimeOfDay() {
  const h = new Date().getHours();
  const el = document.getElementById("timeOfDay");
  if (el) el.textContent = h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
}

let toastTimer;
function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
}

// Enter key in modals
document.getElementById("newHabitName").addEventListener("keydown", e => { if (e.key === "Enter") submitAddHabit(); });
document.getElementById("entryNote").addEventListener("keydown", e => { if (e.key === "Enter") submitEntry(); });
