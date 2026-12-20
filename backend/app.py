import os
from html import escape
from flask import Flask, jsonify
from flask_cors import CORS
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("Set SUPABASE_URL and SUPABASE_KEY in backend/.env")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

app = Flask(__name__)
CORS(app)


def fetch_todos():
    response = supabase.table("todos").select("*").execute()
    return response.data


@app.route("/api", methods=["GET"])
def api_status():
    return jsonify({"status": "ok", "message": "Backend is connected."})


@app.route("/api/todos", methods=["GET"])
def get_todos():
    try:
        return jsonify(fetch_todos())
    except Exception:
        app.logger.exception("Supabase todos query failed")
        return jsonify({"error": "Could not load todos from Supabase"}), 502


@app.route("/")
def index():
    try:
        todos = fetch_todos()
    except Exception:
        app.logger.exception("Supabase todos query failed")
        return "Could not load todos from Supabase.", 502

    html = '<h1>Todos</h1><ul>'
    for todo in todos:
        html += f'<li>{escape(str(todo.get("name", "")))}</li>'
    html += '</ul>'

    return html


if __name__ == '__main__':
    app.run(host="127.0.0.1", port=5000, debug=True)