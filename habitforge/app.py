from flask import Flask, render_template, request, jsonify, session, redirect, url_for
import json, os, hashlib
from datetime import datetime, timedelta
from groq import Groq

app = Flask(__name__)
app.secret_key = "habitforge_secret_2024"

# ─── GROQ AI CLIENT ───────────────────────────────────────────────────────────
GROQ_API_KEY = ""   # <<< PASTE YOUR GROQ API KEY HERE
client = Groq(api_key=GROQ_API_KEY)

def get_ai_response(prompt):
    try:
        completion = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.7
        )
        return completion.choices[0].message.content
    except Exception as e:
        return f"AI error: {str(e)}"

# ─── HELPERS ──────────────────────────────────────────────────────────────────
def hash_password(pw):
    return hashlib.sha256(pw.encode()).hexdigest()

def get_today():
    return datetime.now().strftime("%Y-%m-%d")

def user_path(username):
    return os.path.join("data", username)

def habit_file(username):
    return os.path.join(user_path(username), "habits.json")

def user_file(username):
    return os.path.join(user_path(username), "user_data.json")

def load_habits(username):
    f = habit_file(username)
    return json.load(open(f)) if os.path.exists(f) else {}

def save_habits(username, habits):
    with open(habit_file(username), "w") as f:
        json.dump(habits, f, indent=4)

def load_user_data(username):
    f = user_file(username)
    if os.path.exists(f):
        return json.load(open(f))
    return {"xp": 0, "badges": [], "password": None, "history": []}

def save_user_data(username, data):
    with open(user_file(username), "w") as f:
        json.dump(data, f, indent=4)

def update_streak(habit_data):
    today = datetime.strptime(get_today(), "%Y-%m-%d")
    yesterday = today - timedelta(days=1)
    current_week = today.isocalendar()[1]
    completed = [datetime.strptime(d, "%Y-%m-%d") for d in habit_data["completed_dates"]]
    if len(completed) == 1:
        habit_data["streak"] = 1
    else:
        if yesterday in completed:
            habit_data["streak"] += 1
        else:
            last_date = completed[-2]
            diff = (today - last_date).days
            if diff == 2 and habit_data.get("last_grace_week") != current_week:
                habit_data["streak"] += 1
                habit_data["last_grace_week"] = current_week
            else:
                habit_data["streak"] = 1
    if habit_data["streak"] > habit_data["longest_streak"]:
        habit_data["longest_streak"] = habit_data["streak"]

def calculate_score(data):
    today = datetime.now()
    week_ago = today - timedelta(days=7)
    count = sum(1 for d in data["completed_dates"]
                if week_ago <= datetime.strptime(d, "%Y-%m-%d") <= today)
    return count * 10 + data["streak"] * 3 + data["longest_streak"] * 2

def calculate_xp(habits, habit_name):
    data = habits[habit_name]
    xp = 10
    if data["streak"] >= 7: xp += 5
    if data["streak"] >= 30: xp += 15
    ranked = sorted(habits.keys(), key=lambda k: calculate_score(habits[k]), reverse=True)
    if ranked and ranked[0] == habit_name: xp += 5
    return int(xp)

def check_badges(user_data, habit_data):
    unlocked = []
    streak = habit_data["streak"]
    total = len(habit_data["completed_dates"])
    xp = user_data["xp"]
    badge_rules = [
        (streak >= 7,   "Consistency Starter"),
        (streak >= 30,  "Discipline Warrior"),
        (streak >= 100, "Habit Master"),
        (total >= 50,   "Half Century"),
        (total >= 200,  "Committed"),
        (xp >= 500,     "Rising Star"),
        (xp >= 2000,    "Elite Performer"),
    ]
    for condition, badge in badge_rules:
        if condition and badge not in user_data["badges"]:
            unlocked.append(badge)
            user_data["badges"].append(badge)
    return unlocked

# ─── AUTH ─────────────────────────────────────────────────────────────────────
@app.route("/")
def index():
    if "username" in session:
        return redirect(url_for("dashboard"))
    return render_template("login.html")

@app.route("/api/login", methods=["POST"])
def api_login():
    data = request.json
    username = data.get("username", "").lower().strip()
    password = data.get("password", "")
    if not username or not password:
        return jsonify({"error": "Username and password required"}), 400

    os.makedirs("data", exist_ok=True)
    os.makedirs(user_path(username), exist_ok=True)
    uf = user_file(username)

    if os.path.exists(uf):
        ud = json.load(open(uf))
        if hash_password(password) != ud.get("password"):
            return jsonify({"error": "Incorrect password"}), 401
    else:
        ud = {"xp": 0, "badges": [], "password": hash_password(password), "history": []}
        save_user_data(username, ud)

    session["username"] = username
    return jsonify({"success": True})

@app.route("/logout")
def logout():
    session.pop("username", None)
    return redirect(url_for("index"))

@app.route("/app")
def dashboard():
    if "username" not in session:
        return redirect(url_for("index"))
    return render_template("app.html", username=session["username"])

# ─── API ──────────────────────────────────────────────────────────────────────
@app.route("/api/data")
def api_data():
    u = session.get("username")
    if not u: return jsonify({"error": "Unauthorized"}), 401
    habits = load_habits(u)
    ud = load_user_data(u)
    today = get_today()

    habit_list = []
    for name, d in habits.items():
        done_today = today in d["completed_dates"]
        habit_list.append({
            "name": name,
            "streak": d["streak"],
            "longest_streak": d["longest_streak"],
            "completed_today": done_today,
            "total_completions": len(d["completed_dates"]),
            "score": calculate_score(d),
            "reminder_time": d.get("reminder_time"),
            "completed_dates": d["completed_dates"]
        })

    xp = ud["xp"]
    level = xp // 100 + 1
    xp_in_level = xp % 100

    return jsonify({
        "habits": habit_list,
        "xp": xp,
        "level": level,
        "xp_in_level": xp_in_level,
        "badges": ud["badges"],
        "username": u
    })

@app.route("/api/habits/add", methods=["POST"])
def add_habit():
    u = session.get("username")
    if not u: return jsonify({"error": "Unauthorized"}), 401
    data = request.json
    name = data.get("name", "").lower().strip()
    reminder = data.get("reminder") or None
    if not name: return jsonify({"error": "Name required"}), 400
    habits = load_habits(u)
    if name in habits: return jsonify({"error": "Habit already exists"}), 409
    habits[name] = {"completed_dates": [], "streak": 0, "longest_streak": 0,
                    "last_grace_week": None, "reminder_time": reminder}
    save_habits(u, habits)
    return jsonify({"success": True})

@app.route("/api/habits/mark", methods=["POST"])
def mark_habit():
    u = session.get("username")
    if not u: return jsonify({"error": "Unauthorized"}), 401
    data = request.json
    name = data.get("name", "").lower()
    habits = load_habits(u)
    if name not in habits: return jsonify({"error": "Habit not found"}), 404
    today = get_today()
    if today in habits[name]["completed_dates"]:
        return jsonify({"error": "Already marked today"}), 409
    habits[name]["completed_dates"].append(today)
    update_streak(habits[name])
    save_habits(u, habits)
    xp_gained = calculate_xp(habits, name)
    ud = load_user_data(u)
    ud["xp"] = int(ud["xp"]) + xp_gained
    newly_unlocked = check_badges(ud, habits[name])
    save_user_data(u, ud)
    return jsonify({"success": True, "xp_gained": xp_gained, "new_badges": newly_unlocked,
                    "total_xp": ud["xp"]})

@app.route("/api/habits/delete", methods=["POST"])
def delete_habit():
    u = session.get("username")
    if not u: return jsonify({"error": "Unauthorized"}), 401
    name = request.json.get("name", "").lower()
    habits = load_habits(u)
    if name not in habits: return jsonify({"error": "Not found"}), 404
    del habits[name]
    save_habits(u, habits)
    return jsonify({"success": True})

@app.route("/api/routine/log", methods=["POST"])
def log_routine():
    u = session.get("username")
    if not u: return jsonify({"error": "Unauthorized"}), 401
    data = request.json
    ud = load_user_data(u)
    if "daily_log" not in ud: ud["daily_log"] = []
    ud["daily_log"] = data.get("entries", [])
    save_user_data(u, ud)
    return jsonify({"success": True})

@app.route("/api/ai/feedback", methods=["POST"])
def ai_feedback():
    u = session.get("username")
    if not u: return jsonify({"error": "Unauthorized"}), 401
    if not GROQ_API_KEY:
        return jsonify({"error": "API key not configured. Add your Groq key in app.py"}), 503

    data = request.json
    mood = data.get("mood", "")
    entries = data.get("entries", [])
    habits = load_habits(u)
    ud = load_user_data(u)
    today = get_today()

    routine_data = "\n".join(
        f"Time: {e['time']} | Activity: {e['activity']} | Type: {e['type']} | Note: {e.get('note','')}"
        for e in entries
    )

    history = ud.get("history", [])
    past_data = "\n".join(
        f"Date: {d['date']} | Routine: {d.get('routine','')} | Mood: {d.get('mood','')}"
        for d in history[-3:]
    )

    habit_data = "\n".join(
        f"Habit: {n} | Status: {'Done' if today in d['completed_dates'] else 'Missed'} | Streak: {d['streak']} | Best: {d['longest_streak']}"
        for n, d in habits.items()
    )

    full_prompt = f"""
You are an elite personal performance coach.

Your job is to deeply analyze the user's real daily behavior using:
1. Today's routine
2. Past few days data
3. Habit completion data (if available)

Your goal is NOT to describe — but to diagnose patterns, identify root causes, and guide real improvement.

This must feel personal, real, and genuinely helpful.

STRICT RULES:
- Max 225 words
- Use bullet points only
- Be clear, sharp, and practical
- No generic advice
- No over-explanation
- Focus on behavior, not theory
- Give only the most important insights

FORMAT:
🧠 DAILY ANALYSIS
• Reality: (1 line honest summary)
• Key Patterns: (3–4 specific behaviors with timing)
• Main Problem: (TWO root issues — not surface-level)

📊 PATTERN OVER TIME
• (2-3 repeating behaviors across days)

🧬 PERSONALITY INSIGHT
• Discipline Type:
• Failure Trigger:
• Behavior Style:

📌 HABIT INSIGHT
• (Which habits are consistent / inconsistent / failing + short reason)

⚡ IMPROVEMENT
• Fix 1: (system-based, actionable)
• Fix 2: (system-based, actionable)

🎯 SYSTEM FOR TOMORROW
(simple system rule — not a goal)

🔥 MOTIVATION
(Short, real, psychologically strong — not generic)

DATA:
TODAY:
{routine_data}

Mood: {mood}

PAST DAYS:
{past_data}

HABIT DATA:
{habit_data}
"""
    response = get_ai_response(full_prompt)

    # save today to history
    today_entry = {"date": today, "routine": routine_data, "mood": mood}
    if "history" not in ud: ud["history"] = []
    ud["history"] = [d for d in ud["history"] if d["date"] != today]
    ud["history"].append(today_entry)
    save_user_data(u, ud)

    return jsonify({"response": response})

@app.route("/api/leaderboard")
def leaderboard():
    users = []
    if os.path.exists("data"):
        for name in os.listdir("data"):
            uf = os.path.join("data", name, "user_data.json")
            if os.path.exists(uf):
                d = json.load(open(uf))
                xp = d.get("xp", 0)
                users.append({
                    "username": name,
                    "xp": xp,
                    "level": xp // 100 + 1,
                    "badges": len(d.get("badges", []))
                })
    users.sort(key=lambda x: (x["xp"], x["badges"]), reverse=True)
    return jsonify(users)

if __name__ == "__main__":
    app.run(debug=True, port=5000)
