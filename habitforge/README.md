# ⚡ HabitForge — Web App

A production-ready habit tracker web app converted from the Python CLI version.
Built with Flask + Vanilla JS. Works on mobile, desktop, and can be hosted or converted to APK.

---

## 📁 Project Structure

```
habitforge/
├── app.py                  ← Flask backend (API + routes)
├── requirements.txt
├── templates/
│   ├── login.html          ← Login / signup page
│   └── app.html            ← Main app shell
└── static/
    ├── css/
    │   └── app.css         ← All styles
    └── js/
        └── app.js          ← All frontend logic
```

---

## 🚀 Setup & Run Locally

### 1. Install dependencies
```bash
pip install -r requirements.txt
```

### 2. Add your Groq API key
Open `app.py` and paste your key:
```python
GROQ_API_KEY = "your_groq_api_key_here"
```

### 3. Run
```bash
python app.py
```

Visit: http://localhost:5000

---

## 🌐 Host as a Website (Free Options)

### Option A — Railway (Recommended, easiest)
1. Push this folder to a GitHub repo
2. Go to https://railway.app → New Project → Deploy from GitHub
3. Railway auto-detects Flask and deploys it
4. Set env variable: `GROQ_API_KEY=your_key`

### Option B — Render
1. Push to GitHub
2. Go to https://render.com → New Web Service
3. Build command: `pip install -r requirements.txt`
4. Start command: `gunicorn app:app`
5. Add env var: `GROQ_API_KEY=your_key`

### Option C — PythonAnywhere (simplest for beginners)
1. Create free account at https://pythonanywhere.com
2. Upload files via Files tab
3. Set up a new web app → Flask → Python 3.11
4. Point to `app.py`

---

## 📱 Convert to APK (Android App)

### Method 1 — WebView APK (Recommended)
After hosting, use **WebIntoApp** or **AppMySite**:
1. Host the app (Railway / Render)
2. Go to https://www.webintoapp.com
3. Enter your hosted URL
4. Download APK

### Method 2 — Capacitor (Advanced, full offline APK)
```bash
npm install -g @capacitor/cli
npm init
npm install @capacitor/core @capacitor/android
npx cap init HabitForge com.habitforge.app
npx cap add android
npx cap open android
# Build APK from Android Studio
```

---

## ✨ Features
- 🔐 Login / signup with hashed passwords
- ☑ Add, view, mark, delete habits
- 🔥 Streak tracking with grace day system
- 🏅 XP system + automatic badge unlocking
- 🌍 Global leaderboard across all users
- ◷ Daily routine logging (Productive/Neutral/Wasted/Rest)
- 🤖 AI daily analysis via Groq (Llama 3.3 70b)
- 📱 Fully responsive — works on mobile & desktop

---

## 🔑 Notes
- User data is stored in `data/<username>/` as JSON files
- AI analysis requires a valid Groq API key (free at https://console.groq.com)
- For production, use gunicorn: `gunicorn app:app --bind 0.0.0.0:$PORT`
