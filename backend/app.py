
from flask import Flask, jsonify, request
from flask_cors import CORS
import sqlite3
import os

app = Flask(__name__)
CORS(app)

DATABASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "smartstudy.db")


# CONNECT TO DATABASE
def get_db():
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    return connection


# CREATE DATABASE TABLES
def initialize_database():
    connection = get_db()
    cursor = connection.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            priority TEXT DEFAULT 'Medium',
            due_date TEXT,
            completed INTEGER DEFAULT 0
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS subjects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS study_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            subject TEXT,
            duration INTEGER NOT NULL,
            session_date TEXT DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS daily_goals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            target_hours INTEGER NOT NULL
        )
    """)

    connection.commit()
    connection.close()


# HOME API
@app.route("/")
def home():
    return jsonify({
        "message": "Welcome to SmartStudy Backend! 🎓",
        "status": "Running successfully",
        "version": "2.0"
    })


# HEALTH CHECK
@app.route("/api/health")
def health():
    return jsonify({
        "status": "healthy",
        "application": "SmartStudy"
    })


# GET AND ADD TASKS
@app.route("/api/tasks", methods=["GET", "POST"])
def tasks():

    connection = get_db()
    cursor = connection.cursor()

    if request.method == "POST":
        data = request.get_json() or {}

        title = data.get("title", "").strip()

        if not title:
            connection.close()
            return jsonify({"error": "Task title is required"}), 400

        cursor.execute("""
            INSERT INTO tasks (title, priority, due_date)
            VALUES (?, ?, ?)
        """, (
            title,
            data.get("priority", "Medium"),
            data.get("due_date")
        ))

        connection.commit()
        task_id = cursor.lastrowid
        connection.close()

        return jsonify({
            "message": "Task added successfully",
            "id": task_id
        }), 201

    cursor.execute("SELECT * FROM tasks ORDER BY id DESC")
    result = [dict(row) for row in cursor.fetchall()]
    connection.close()

    return jsonify(result)


# UPDATE OR DELETE TASKS
@app.route("/api/tasks/<int:task_id>", methods=["PATCH", "DELETE"])
def manage_task(task_id):

    connection = get_db()
    cursor = connection.cursor()

    if request.method == "PATCH":
        data = request.get_json() or {}

        cursor.execute("""
            UPDATE tasks
            SET title = COALESCE(?, title),
                priority = COALESCE(?, priority),
                due_date = COALESCE(?, due_date),
                completed = COALESCE(?, completed)
            WHERE id = ?
        """, (
            data.get("title"),
            data.get("priority"),
            data.get("due_date"),
            data.get("completed"),
            task_id
        ))

        connection.commit()

        if cursor.rowcount == 0:
            connection.close()
            return jsonify({"error": "Task not found"}), 404

        connection.close()
        return jsonify({"message": "Task updated successfully"})

    cursor.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
    connection.commit()

    if cursor.rowcount == 0:
        connection.close()
        return jsonify({"error": "Task not found"}), 404

    connection.close()
    return jsonify({"message": "Task deleted successfully"})


# GET AND ADD SUBJECTS
@app.route("/api/subjects", methods=["GET", "POST"])
def subjects():

    connection = get_db()
    cursor = connection.cursor()

    if request.method == "POST":
        data = request.get_json() or {}
        name = data.get("name", "").strip()

        if not name:
            connection.close()
            return jsonify({"error": "Subject name is required"}), 400

        try:
            cursor.execute(
                "INSERT INTO subjects (name) VALUES (?)",
                (name,)
            )
            connection.commit()
        except sqlite3.IntegrityError:
            connection.close()
            return jsonify({"error": "Subject already exists"}), 409

        subject_id = cursor.lastrowid
        connection.close()

        return jsonify({
            "message": "Subject added successfully",
            "id": subject_id
        }), 201

    cursor.execute("SELECT * FROM subjects ORDER BY id DESC")
    result = [dict(row) for row in cursor.fetchall()]
    connection.close()

    return jsonify(result)


# DELETE SUBJECT
@app.route("/api/subjects/<int:subject_id>", methods=["DELETE"])
def delete_subject(subject_id):

    connection = get_db()
    cursor = connection.cursor()

    cursor.execute("DELETE FROM subjects WHERE id = ?", (subject_id,))
    connection.commit()

    if cursor.rowcount == 0:
        connection.close()
        return jsonify({"error": "Subject not found"}), 404

    connection.close()
    return jsonify({"message": "Subject deleted successfully"})


# GET AND ADD STUDY SESSIONS
@app.route("/api/sessions", methods=["GET", "POST"])
def sessions():

    connection = get_db()
    cursor = connection.cursor()

    if request.method == "POST":
        data = request.get_json() or {}

        try:
            duration = int(data.get("duration", 0))
        except (ValueError, TypeError):
            connection.close()
            return jsonify({"error": "Invalid duration"}), 400

        if duration <= 0:
            connection.close()
            return jsonify({"error": "Duration must be positive"}), 400

        cursor.execute("""
            INSERT INTO study_sessions (subject, duration)
            VALUES (?, ?)
        """, (
            data.get("subject", "General Study"),
            duration
        ))

        connection.commit()
        session_id = cursor.lastrowid
        connection.close()

        return jsonify({
            "message": "Study session saved",
            "id": session_id
        }), 201

    cursor.execute("SELECT * FROM study_sessions ORDER BY id DESC")
    result = [dict(row) for row in cursor.fetchall()]
    connection.close()

    return jsonify(result)


# GET AND UPDATE DAILY GOAL
@app.route("/api/goals", methods=["GET", "POST"])
def goals():

    connection = get_db()
    cursor = connection.cursor()

    if request.method == "POST":
        data = request.get_json() or {}

        try:
            target = int(data.get("target_hours", 0))
        except (ValueError, TypeError):
            connection.close()
            return jsonify({"error": "Invalid target"}), 400

        if not 1 <= target <= 12:
            connection.close()
            return jsonify({"error": "Goal must be between 1 and 12 hours"}), 400

        cursor.execute("DELETE FROM daily_goals")
        cursor.execute(
            "INSERT INTO daily_goals (target_hours) VALUES (?)",
            (target,)
        )

        connection.commit()
        connection.close()

        return jsonify({"message": "Daily goal saved successfully"})

    cursor.execute("SELECT * FROM daily_goals ORDER BY id DESC LIMIT 1")
    result = cursor.fetchone()
    connection.close()

    return jsonify(dict(result) if result else {"target_hours": 2})


# INITIALIZE DATABASE FOR GUNICORN AND LOCAL RUNNING
initialize_database()

print("🎓 SmartStudy Database Ready!")

# START SERVER
if __name__ == "__main__":
    app.run(debug=True)

