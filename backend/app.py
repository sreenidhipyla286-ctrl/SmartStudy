 
from flask import Flask, jsonify, request, g
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
import sqlite3
import os
import re
import secrets
from functools import wraps

app = Flask(__name__)
CORS(app)

# =====================================
# CONFIGURATION
# =====================================

DATABASE_URL = os.environ.get("DATABASE_URL")
USE_POSTGRES = bool(DATABASE_URL)

SECRET_KEY = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
app.config["SECRET_KEY"] = SECRET_KEY

TOKEN_MAX_AGE = 30 * 24 * 60 * 60

token_serializer = URLSafeTimedSerializer(
    SECRET_KEY,
    salt="smartstudy-auth-v1"
)

if USE_POSTGRES:
    import psycopg
    from psycopg.rows import dict_row

    if DATABASE_URL.startswith("postgres://"):
        DATABASE_URL = DATABASE_URL.replace(
            "postgres://", "postgresql://", 1
        )

    INTEGRITY_ERRORS = (psycopg.errors.UniqueViolation,)

else:
    DATABASE = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "smartstudy.db"
    )

    INTEGRITY_ERRORS = (sqlite3.IntegrityError,)


# =====================================
# DATABASE CONNECTION
# =====================================

def get_db():
    if USE_POSTGRES:
        return psycopg.connect(
            DATABASE_URL,
            row_factory=dict_row
        )

    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    return connection


def execute(cursor, query, params=()):
    if not USE_POSTGRES:
        query = query.replace("%s", "?")

    cursor.execute(query, params)


# =====================================
# DATABASE MIGRATION
# =====================================

def column_exists(cursor, table, column):
    if USE_POSTGRES:
        execute(
            cursor,
            """
            SELECT 1
            FROM information_schema.columns
            WHERE table_name = %s
              AND column_name = %s
            """,
            (table, column)
        )
        return cursor.fetchone() is not None

    cursor.execute("PRAGMA table_info(" + table + ")")
    return any(row["name"] == column for row in cursor.fetchall())


def add_column_if_missing(cursor, table, column, definition):
    if not column_exists(cursor, table, column):
        cursor.execute(
            "ALTER TABLE " + table +
            " ADD COLUMN " + column + " " + definition
        )


def initialize_database():
    connection = get_db()
    cursor = connection.cursor()

    # USERS
    if USE_POSTGRES:
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS tasks (
                id SERIAL PRIMARY KEY,
                title TEXT NOT NULL,
                priority TEXT DEFAULT 'Medium',
                due_date TEXT,
                completed INTEGER DEFAULT 0,
                user_id INTEGER REFERENCES users(id)
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS subjects (
                id SERIAL PRIMARY KEY,
                name TEXT NOT NULL,
                progress INTEGER DEFAULT 0,
                user_id INTEGER REFERENCES users(id)
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS study_sessions (
                id SERIAL PRIMARY KEY,
                subject TEXT,
                duration INTEGER NOT NULL,
                session_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                user_id INTEGER REFERENCES users(id)
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS daily_goals (
                id SERIAL PRIMARY KEY,
                target_hours INTEGER NOT NULL,
                user_id INTEGER REFERENCES users(id)
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS timetable (
                id SERIAL PRIMARY KEY,
                subject TEXT NOT NULL,
                day TEXT NOT NULL,
                time TEXT NOT NULL,
                user_id INTEGER REFERENCES users(id)
            )
        """)

    else:
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                priority TEXT DEFAULT 'Medium',
                due_date TEXT,
                completed INTEGER DEFAULT 0,
                user_id INTEGER REFERENCES users(id)
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS subjects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                progress INTEGER DEFAULT 0,
                user_id INTEGER REFERENCES users(id)
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS study_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                subject TEXT,
                duration INTEGER NOT NULL,
                session_date TEXT DEFAULT CURRENT_TIMESTAMP,
                user_id INTEGER REFERENCES users(id)
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS daily_goals (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                target_hours INTEGER NOT NULL,
                user_id INTEGER REFERENCES users(id)
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS timetable (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                subject TEXT NOT NULL,
                day TEXT NOT NULL,
                time TEXT NOT NULL,
                user_id INTEGER REFERENCES users(id)
            )
        """)

    # Add ownership columns to older installations.
    add_column_if_missing(
        cursor, "tasks", "user_id", "INTEGER REFERENCES users(id)"
    )

    add_column_if_missing(
        cursor, "subjects", "user_id", "INTEGER REFERENCES users(id)"
    )

    add_column_if_missing(
        cursor, "study_sessions", "user_id",
        "INTEGER REFERENCES users(id)"
    )

    add_column_if_missing(
        cursor, "daily_goals", "user_id",
        "INTEGER REFERENCES users(id)"
    )

    add_column_if_missing(
        cursor, "subjects", "progress", "INTEGER DEFAULT 0"
    )

    # Remove the old global subject-name uniqueness restriction.
    # Names should be unique per account, not across all accounts.
    if USE_POSTGRES:
        cursor.execute("""
            ALTER TABLE subjects
            DROP CONSTRAINT IF EXISTS subjects_name_key
        """)
    else:
        cursor.execute("""
            SELECT sql FROM sqlite_master
            WHERE type = 'table' AND name = 'subjects'
        """)

        table_info = cursor.fetchone()
        table_sql = table_info["sql"] if table_info else ""

        if "UNIQUE" in table_sql.upper() and "NAME" in table_sql.upper():
            cursor.execute("""
                CREATE TABLE subjects_new (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    progress INTEGER DEFAULT 0,
                    user_id INTEGER REFERENCES users(id)
                )
            """)

            cursor.execute("""
                INSERT INTO subjects_new (id, name, progress, user_id)
                SELECT id, name, COALESCE(progress, 0), user_id
                FROM subjects
            """)

            cursor.execute("DROP TABLE subjects")
            cursor.execute("ALTER TABLE subjects_new RENAME TO subjects")

    cursor.execute("""
        CREATE UNIQUE INDEX IF NOT EXISTS idx_subjects_user_name
        ON subjects(user_id, name)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_tasks_user
        ON tasks(user_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_sessions_user
        ON study_sessions(user_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_goals_user
        ON daily_goals(user_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_timetable_user
        ON timetable(user_id)
    """)

    connection.commit()
    connection.close()


# =====================================
# AUTHENTICATION
# =====================================

def create_token(user_id):
    return token_serializer.dumps({"user_id": user_id})


def get_authenticated_user():
    header = request.headers.get("Authorization", "")

    if not header.startswith("Bearer "):
        return None

    token = header.split(" ", 1)[1].strip()

    if not token:
        return None

    try:
        payload = token_serializer.loads(
            token,
            max_age=TOKEN_MAX_AGE
        )

        return int(payload["user_id"])

    except (BadSignature, SignatureExpired, KeyError, ValueError, TypeError):
        return None


def auth_required(function):
    @wraps(function)
    def decorated(*args, **kwargs):
        user_id = get_authenticated_user()

        if user_id is None:
            return jsonify({
                "error": "Please log in to continue."
            }), 401

        g.user_id = user_id
        return function(*args, **kwargs)

    return decorated


# =====================================
# HOME AND HEALTH
# =====================================

@app.route("/")
def home():
    return jsonify({
        "message": "Welcome to SmartStudy Backend! 🎓",
        "status": "Running successfully",
        "version": "4.0",
        "database": "PostgreSQL" if USE_POSTGRES else "SQLite"
    })


@app.route("/api/health")
def health():
    return jsonify({
        "status": "healthy",
        "application": "SmartStudy",
        "database": "PostgreSQL" if USE_POSTGRES else "SQLite"
    })


# =====================================
# REGISTER
# =====================================

@app.route("/api/auth/register", methods=["POST"])
def register():
    data = request.get_json() or {}

    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    if not name or not email or not password:
        return jsonify({
            "error": "Please fill in all fields."
        }), 400

    if len(name) > 80:
        return jsonify({
            "error": "Name must be 80 characters or fewer."
        }), 400

    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        return jsonify({
            "error": "Please enter a valid email address."
        }), 400

    if len(email) > 254:
        return jsonify({
            "error": "Email address is too long."
        }), 400

    if len(password) < 8:
        return jsonify({
            "error": "Password must contain at least 8 characters."
        }), 400

    if len(password) > 128:
        return jsonify({
            "error": "Password must be 128 characters or fewer."
        }), 400

    password_hash = generate_password_hash(password)

    connection = get_db()
    cursor = connection.cursor()

    try:
        execute(
            cursor,
            """
            INSERT INTO users (name, email, password_hash)
            VALUES (%s, %s, %s)
            RETURNING id
            """,
            (name, email, password_hash)
        )

        user_id = cursor.fetchone()["id"]
        connection.commit()

    except INTEGRITY_ERRORS:
        connection.rollback()
        connection.close()

        return jsonify({
            "error": "An account with this email already exists."
        }), 409

    connection.close()

    return jsonify({
        "message": "Account created successfully!",
        "token": create_token(user_id),
        "user": {
            "id": user_id,
            "name": name,
            "email": email
        }
    }), 201


# =====================================
# LOGIN
# =====================================

@app.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json() or {}

    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    if not email or not password:
        return jsonify({
            "error": "Enter your email and password."
        }), 400

    connection = get_db()
    cursor = connection.cursor()

    execute(
        cursor,
        """
        SELECT id, name, email, password_hash
        FROM users
        WHERE email = %s
        """,
        (email,)
    )

    user = cursor.fetchone()
    connection.close()

    if not user or not check_password_hash(
        user["password_hash"], password
    ):
        return jsonify({
            "error": "Incorrect email or password."
        }), 401

    return jsonify({
        "message": "Login successful!",
        "token": create_token(user["id"]),
        "user": {
            "id": user["id"],
            "name": user["name"],
            "email": user["email"]
        }
    })


# =====================================
# CURRENT USER
# =====================================

@app.route("/api/auth/me")
@auth_required
def current_user():
    connection = get_db()
    cursor = connection.cursor()

    execute(
        cursor,
        "SELECT id, name, email FROM users WHERE id = %s",
        (g.user_id,)
    )

    user = cursor.fetchone()
    connection.close()

    if not user:
        return jsonify({"error": "Account not found."}), 404

    return jsonify(dict(user))


# =====================================
# TASK MANAGEMENT
# =====================================

@app.route("/api/tasks", methods=["GET", "POST"])
@auth_required
def tasks():
    connection = get_db()
    cursor = connection.cursor()

    if request.method == "POST":
        data = request.get_json() or {}

        title = str(data.get("title", "")).strip()
        priority = data.get("priority", "Medium")
        due_date = data.get("due_date") or None

        if not title:
            connection.close()
            return jsonify({"error": "Task title is required."}), 400

        if len(title) > 200:
            connection.close()
            return jsonify({"error": "Task title is too long."}), 400

        if priority not in ("High", "Medium", "Low"):
            connection.close()
            return jsonify({"error": "Invalid task priority."}), 400

        execute(
            cursor,
            """
            INSERT INTO tasks (title, priority, due_date, user_id)
            VALUES (%s, %s, %s, %s)
            RETURNING id
            """,
            (title, priority, due_date, g.user_id)
        )

        task_id = cursor.fetchone()["id"]

        connection.commit()
        connection.close()

        return jsonify({
            "message": "Task added successfully.",
            "id": task_id
        }), 201

    execute(
        cursor,
        """
        SELECT * FROM tasks
        WHERE user_id = %s
        ORDER BY id DESC
        """,
        (g.user_id,)
    )

    result = [dict(row) for row in cursor.fetchall()]
    connection.close()

    return jsonify(result)


@app.route("/api/tasks/<int:task_id>", methods=["PATCH", "DELETE"])
@auth_required
def manage_task(task_id):
    connection = get_db()
    cursor = connection.cursor()

    if request.method == "PATCH":
        data = request.get_json() or {}

        completed = data.get("completed")

        if isinstance(completed, bool):
            completed = int(completed)

        execute(
            cursor,
            """
            UPDATE tasks
            SET title = COALESCE(%s, title),
                priority = COALESCE(%s, priority),
                due_date = COALESCE(%s, due_date),
                completed = COALESCE(%s, completed)
            WHERE id = %s AND user_id = %s
            """,
            (
                data.get("title"),
                data.get("priority"),
                data.get("due_date"),
                completed,
                task_id,
                g.user_id
            )
        )

        connection.commit()

        if cursor.rowcount == 0:
            connection.close()
            return jsonify({"error": "Task not found."}), 404

        connection.close()
        return jsonify({"message": "Task updated successfully."})

    execute(
        cursor,
        "DELETE FROM tasks WHERE id = %s AND user_id = %s",
        (task_id, g.user_id)
    )

    connection.commit()

    if cursor.rowcount == 0:
        connection.close()
        return jsonify({"error": "Task not found."}), 404

    connection.close()
    return jsonify({"message": "Task deleted successfully."})


# =====================================
# SUBJECT MANAGEMENT
# =====================================

@app.route("/api/subjects", methods=["GET", "POST"])
@auth_required
def subjects():
    connection = get_db()
    cursor = connection.cursor()

    if request.method == "POST":
        data = request.get_json() or {}
        name = str(data.get("name", "")).strip()

        if not name:
            connection.close()
            return jsonify({"error": "Subject name is required."}), 400

        if len(name) > 100:
            connection.close()
            return jsonify({"error": "Subject name is too long."}), 400

        try:
            execute(
                cursor,
                """
                INSERT INTO subjects (name, progress, user_id)
                VALUES (%s, 0, %s)
                RETURNING id
                """,
                (name, g.user_id)
            )

            subject_id = cursor.fetchone()["id"]
            connection.commit()

        except INTEGRITY_ERRORS:
            connection.rollback()
            connection.close()
            return jsonify({"error": "Subject already exists."}), 409

        connection.close()

        return jsonify({
            "message": "Subject added successfully.",
            "id": subject_id
        }), 201

    execute(
        cursor,
        """
        SELECT * FROM subjects
        WHERE user_id = %s
        ORDER BY id DESC
        """,
        (g.user_id,)
    )

    result = [dict(row) for row in cursor.fetchall()]
    connection.close()

    return jsonify(result)


@app.route("/api/subjects/<int:subject_id>", methods=["PATCH", "DELETE"])
@auth_required
def manage_subject(subject_id):
    connection = get_db()
    cursor = connection.cursor()

    if request.method == "PATCH":
        data = request.get_json() or {}

        try:
            progress = int(data.get("progress"))
        except (ValueError, TypeError):
            connection.close()
            return jsonify({"error": "Invalid progress value."}), 400

        if not 0 <= progress <= 100:
            connection.close()
            return jsonify({"error": "Progress must be between 0 and 100."}), 400

        execute(
            cursor,
            """
            UPDATE subjects
            SET progress = %s
            WHERE id = %s AND user_id = %s
            """,
            (progress, subject_id, g.user_id)
        )

        connection.commit()

        if cursor.rowcount == 0:
            connection.close()
            return jsonify({"error": "Subject not found."}), 404

        connection.close()
        return jsonify({"message": "Subject progress updated."})

    execute(
        cursor,
        "DELETE FROM subjects WHERE id = %s AND user_id = %s",
        (subject_id, g.user_id)
    )

    connection.commit()

    if cursor.rowcount == 0:
        connection.close()
        return jsonify({"error": "Subject not found."}), 404

    connection.close()
    return jsonify({"message": "Subject deleted successfully."})


# =====================================
# STUDY SESSIONS
# =====================================

@app.route("/api/sessions", methods=["GET", "POST"])
@auth_required
def sessions():
    connection = get_db()
    cursor = connection.cursor()

    if request.method == "POST":
        data = request.get_json() or {}

        try:
            duration = int(data.get("duration", 0))
        except (ValueError, TypeError):
            connection.close()
            return jsonify({"error": "Invalid duration."}), 400

        if duration <= 0 or duration > 1440:
            connection.close()
            return jsonify({"error": "Invalid session duration."}), 400

        subject = str(data.get("subject", "General Study")).strip()

        execute(
            cursor,
            """
            INSERT INTO study_sessions (subject, duration, user_id)
            VALUES (%s, %s, %s)
            RETURNING id
            """,
            (subject or "General Study", duration, g.user_id)
        )

        session_id = cursor.fetchone()["id"]

        connection.commit()
        connection.close()

        return jsonify({
            "message": "Study session saved.",
            "id": session_id
        }), 201

    execute(
        cursor,
        """
        SELECT * FROM study_sessions
        WHERE user_id = %s
        ORDER BY id DESC
        """,
        (g.user_id,)
    )

    result = [dict(row) for row in cursor.fetchall()]
    connection.close()

    return jsonify(result)


# =====================================
# DAILY GOALS
# =====================================

@app.route("/api/goals", methods=["GET", "POST"])
@auth_required
def goals():
    connection = get_db()
    cursor = connection.cursor()

    if request.method == "POST":
        data = request.get_json() or {}

        try:
            target = int(data.get("target_hours", 0))
        except (ValueError, TypeError):
            connection.close()
            return jsonify({"error": "Invalid goal target."}), 400

        if not 1 <= target <= 12:
            connection.close()
            return jsonify({
                "error": "Goal must be between 1 and 12 hours."
            }), 400

        execute(
            cursor,
            "DELETE FROM daily_goals WHERE user_id = %s",
            (g.user_id,)
        )

        execute(
            cursor,
            """
            INSERT INTO daily_goals (target_hours, user_id)
            VALUES (%s, %s)
            """,
            (target, g.user_id)
        )

        connection.commit()
        connection.close()

        return jsonify({"message": "Daily goal saved successfully."})

    execute(
        cursor,
        """
        SELECT target_hours FROM daily_goals
        WHERE user_id = %s
        ORDER BY id DESC LIMIT 1
        """,
        (g.user_id,)
    )

    result = cursor.fetchone()
    connection.close()

    return jsonify(
        dict(result) if result else {"target_hours": 2}
    )


# =====================================
# TIMETABLE
# =====================================

VALID_DAYS = (
    "Monday", "Tuesday", "Wednesday", "Thursday",
    "Friday", "Saturday", "Sunday"
)


@app.route("/api/timetable", methods=["GET", "POST"])
@auth_required
def timetable():
    connection = get_db()
    cursor = connection.cursor()

    if request.method == "POST":
        data = request.get_json() or {}

        subject = str(data.get("subject", "")).strip()
        day = data.get("day")
        time = data.get("time")

        if not subject or day not in VALID_DAYS:
            connection.close()
            return jsonify({"error": "Invalid timetable details."}), 400

        if not isinstance(time, str) or not re.fullmatch(
            r"(?:[01]\d|2[0-3]):[0-5]\d", time
        ):
            connection.close()
            return jsonify({"error": "Please enter a valid time."}), 400

        execute(
            cursor,
            """
            INSERT INTO timetable (subject, day, time, user_id)
            VALUES (%s, %s, %s, %s)
            RETURNING id
            """,
            (subject, day, time, g.user_id)
        )

        session_id = cursor.fetchone()["id"]

        connection.commit()
        connection.close()

        return jsonify({
            "message": "Timetable session added.",
            "id": session_id
        }), 201

    execute(
        cursor,
        """
        SELECT * FROM timetable
        WHERE user_id = %s
        ORDER BY id DESC
        """,
        (g.user_id,)
    )

    result = [dict(row) for row in cursor.fetchall()]
    connection.close()

    return jsonify(result)


@app.route("/api/timetable/<int:session_id>", methods=["DELETE"])
@auth_required
def delete_timetable_session(session_id):
    connection = get_db()
    cursor = connection.cursor()

    execute(
        cursor,
        "DELETE FROM timetable WHERE id = %s AND user_id = %s",
        (session_id, g.user_id)
    )

    connection.commit()

    if cursor.rowcount == 0:
        connection.close()
        return jsonify({"error": "Timetable session not found."}), 404

    connection.close()
    return jsonify({"message": "Timetable session removed."})


# =====================================
# INITIALIZE DATABASE
# =====================================

initialize_database()

print(
    "🎓 SmartStudy Database Ready!",
    "PostgreSQL" if USE_POSTGRES else "SQLite"
)


# =====================================
# START SERVER
# =====================================

if __name__ == "__main__":
    app.run(debug=False)

