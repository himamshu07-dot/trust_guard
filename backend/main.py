from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import sqlite3
import datetime
import re
import json
import os

app = FastAPI()

# Allow CORS so our local frontend can talk to the API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Database file in the backend folder
DB_PATH = os.path.join(os.path.dirname(__file__), "history.db")

def init_db():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS scans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT,
            text TEXT,
            score INTEGER,
            risk_level TEXT,
            triggers TEXT,
            timestamp TEXT
        )
    ''')
    conn.commit()
    conn.close()

# Initialize DB on startup
init_db()

class ScanRequest(BaseModel):
    text: str
    source: str = "WEB_INPUT"

# Migrate the threat rules from JS to Python
THREAT_RULES = [
    {
        "category": "Artificial Urgency",
        "weight": 30,
        "pattern": r'\b(act now|account blocked|immediate action required|suspended|24 hours)\b'
    },
    {
        "category": "Credential Requests",
        "weight": 40,
        "pattern": r'\b(otp|password|pin|cvv|social security|login to verify)\b'
    },
    {
        "category": "Financial Fraud",
        "weight": 30,
        "pattern": r'\b(lottery|claim your prize|crypto|guaranteed returns|wire transfer)\b'
    },
    {
        "category": "Impersonation",
        "weight": 20,
        "pattern": r'\b(irs|hmrc|chase|wells fargo|apple|paypal)\b'
    }
]

@app.post("/api/scan")
def scan_text(req: ScanRequest):
    text = req.text
    score = 0
    matched_triggers = []

    # Run the rule-based logic
    for rule in THREAT_RULES:
        matches = re.findall(rule["pattern"], text, re.IGNORECASE)
        if matches:
            score += rule["weight"]
            matched_triggers.append({
                "category": rule["category"],
                "match": matches[0]
            })

    # Cap score at 100
    score = min(score, 100)
    
    if score <= 25:
        risk_level = "LOW"
    elif score <= 60:
        risk_level = "MEDIUM"
    else:
        risk_level = "HIGH"

    timestamp = datetime.datetime.now().isoformat()
    
    # Save to SQLite database
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute('''
        INSERT INTO scans (source, text, score, risk_level, triggers, timestamp)
        VALUES (?, ?, ?, ?, ?, ?)
    ''', (req.source, text, score, risk_level, json.dumps(matched_triggers), timestamp))
    conn.commit()
    scan_id = cursor.lastrowid
    conn.close()

    return {
        "id": scan_id,
        "score": score,
        "risk_level": risk_level,
        "triggers": matched_triggers,
        "timestamp": timestamp
    }

@app.get("/api/history")
def get_history():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM scans ORDER BY id DESC LIMIT 50')
    rows = cursor.fetchall()
    conn.close()
    
    history = []
    for row in rows:
        history.append({
            "id": row["id"],
            "source": row["source"],
            "text": row["text"],
            "score": row["score"],
            "risk_level": row["risk_level"],
            "triggers": json.loads(row["triggers"]),
            "timestamp": row["timestamp"]
        })
    return history
