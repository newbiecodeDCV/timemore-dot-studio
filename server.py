#!/usr/bin/env python3
"""
Timemore Dot — CoffeeOS Local Studio Server
Lưu trữ bền vững 100% trên ổ cứng bằng SQLite3 (WAL mode) + Tự động sao lưu JSON nguyên tử (Atomic Rolling Backups).
Không phụ thuộc bất kỳ thư viện ngoài nào (chỉ dùng Python Standard Library).
"""

import base64
import datetime
import http.server
import json
import os
import pathlib
import re
import shutil
import socketserver
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser

# Khi đóng gói thành file .exe (PyInstaller), STATIC_DIR nằm trong _MEIPASS còn DATA_DIR luôn nằm cạnh file .exe!
if getattr(sys, "frozen", False):
    STATIC_DIR = pathlib.Path(getattr(sys, "_MEIPASS", pathlib.Path(sys.executable).resolve().parent))
    APP_ROOT_DIR = pathlib.Path(sys.executable).resolve().parent
else:
    STATIC_DIR = pathlib.Path(__file__).resolve().parent
    APP_ROOT_DIR = STATIC_DIR

BASE_DIR = STATIC_DIR
DATA_DIR = APP_ROOT_DIR / "data"
BACKUP_DIR = DATA_DIR / "backups"
DB_PATH = DATA_DIR / "coffee_studio.sqlite3"
LATEST_JSON_PATH = DATA_DIR / "latest_backup.json"

DESKTOP_MODE = False
LAST_HEARTBEAT = 0.0
CLIENT_SEEN = False


def now_iso():
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def today_str():
    return datetime.datetime.now().strftime("%Y-%m-%d")


DEFAULT_BEANS = [
    {
        "id": "bean_ethiopia_demo",
        "name": "Ethiopia Yirgacheffe Worka Sakaro",
        "roaster": "Specialty Roastery",
        "origin": "Ethiopia • Gedeb",
        "variety": "Heirloom",
        "process": "Washed",
        "roastLevel": "Light",
        "roastDate": (datetime.date.today() - datetime.timedelta(days=14)).isoformat(),
        "initialWeight": 250.0,
        "remainingWeight": 220.0,
        "price": 320000,
        "notes": "Hoa nhài, cam bergamot, trà đào, hậu ngọt thanh",
        "archived": False,
        "createdAt": now_iso(),
    },
    {
        "id": "bean_colombia_demo",
        "name": "Colombia Finca El Paraiso",
        "roaster": "Local Artisan Roast",
        "origin": "Colombia • Cauca",
        "variety": "Castillo",
        "process": "Thermal Shock Anaerobic",
        "roastLevel": "Medium-Light",
        "roastDate": (datetime.date.today() - datetime.timedelta(days=18)).isoformat(),
        "initialWeight": 200.0,
        "remainingWeight": 182.0,
        "price": 380000,
        "notes": "Dâu tây chín, đào vàng, sữa chua, hương rất dày",
        "archived": False,
        "createdAt": now_iso(),
    },
]

DEFAULT_GEAR = [
    {"id": "grinder_c40", "category": "grinder", "name": "Comandante C40 MK4", "unit": "clicks", "notes": "V60: 22-26 clicks | Espresso Red Clix: 18-22"},
    {"id": "grinder_kultra", "category": "grinder", "name": "1Zpresso K-Ultra", "unit": "số.vạch", "notes": "Pour-over: 6.5 - 7.5"},
    {"id": "brewer_v60", "category": "brewer", "name": "Hario V60-01 Plastic", "unit": "Pour-Over", "notes": "Giấy lọc Cafec Abaca"},
    {"id": "brewer_esp", "category": "brewer", "name": "Espresso 58mm Bottomless", "unit": "Espresso", "notes": "Rổ lọc IMS 18g"},
    {"id": "water_std", "category": "water", "name": "Nước chuẩn SCA (~85 ppm)", "unit": "GH 55 / KH 30", "notes": "Tối ưu độ ngọt & acid thanh"},
]

DEFAULT_RECIPES = [
    {
        "id": "v60_std",
        "name": "V60 Chuẩn 1:16 (3 đợt rót)",
        "method": "pourover",
        "defaultDose": 15.0,
        "ratio": 16.0,
        "temp": 92,
        "steps": [
            {"label": "1. Bloom (Ủ thoát khí)", "ratioEnd": 3.0, "timeSec": 35, "cue": "Rót xoáy từ tâm, khuấy nhẹ"},
            {"label": "2. Rót thân (Chiết ngọt)", "ratioEnd": 10.0, "timeSec": 75, "cue": "Dòng đều 5-6 g/s giữ nhiệt"},
            {"label": "3. Rót kết & Rao Spin", "ratioEnd": 16.0, "timeSec": 150, "cue": "Lắc nhẹ vành phễu cho phẳng mặt bã"},
        ],
    },
    {
        "id": "tetsu_46",
        "name": "Tetsu Kasuya 4:6 (Cân bằng Ngọt/Chua)",
        "method": "pourover",
        "defaultDose": 15.0,
        "ratio": 15.0,
        "temp": 90,
        "steps": [
            {"label": "1. Chỉnh hương (40% - Đợt 1)", "ratioEnd": 3.0, "timeSec": 45, "cue": "Đợi rút hết nước"},
            {"label": "2. Chỉnh ngọt (40% - Đợt 2)", "ratioEnd": 6.0, "timeSec": 90, "cue": "Đợi rút cạn tạo độ ngọt"},
            {"label": "3. Độ đậm 1 (60%)", "ratioEnd": 9.0, "timeSec": 130, "cue": "Rót nhẹ nhàng"},
            {"label": "4. Độ đậm 2", "ratioEnd": 12.0, "timeSec": 165, "cue": "Giữ mực nước vừa"},
            {"label": "5. Độ đậm 3 (Kết thúc)", "ratioEnd": 15.0, "timeSec": 210, "cue": "Nhấc phễu ở 3:30"},
        ],
    },
    {
        "id": "hoffmann_1cup",
        "name": "James Hoffmann 1-Cup V60 (1:16.7)",
        "method": "pourover",
        "defaultDose": 15.0,
        "ratio": 16.67,
        "temp": 95,
        "steps": [
            {"label": "1. Bloom ủ + Lắc phễu", "ratioEnd": 3.33, "timeSec": 45, "cue": "Lắc đều cho ướt hết bột"},
            {"label": "2. Đợt 2 (tới 40%)", "ratioEnd": 6.67, "timeSec": 70, "cue": "Rót ở 0:45 - 1:00, nghỉ 10s"},
            {"label": "3. Đợt 3 (tới 60%)", "ratioEnd": 10.0, "timeSec": 90, "cue": "Rót ở 1:10 - 1:20, nghỉ 10s"},
            {"label": "4. Đợt 4 (tới 80%)", "ratioEnd": 13.33, "timeSec": 110, "cue": "Rót ở 1:30 - 1:40, nghỉ 10s"},
            {"label": "5. Đợt 5 (100% + Swirl)", "ratioEnd": 16.67, "timeSec": 180, "cue": "Lắc nhẹ 1 vòng chờ rút hết"},
        ],
    },
    {
        "id": "espresso_1_2",
        "name": "Espresso Hiện Đại 1:2 (28s)",
        "method": "espresso",
        "defaultDose": 18.0,
        "ratio": 2.0,
        "temp": 93,
        "steps": [
            {"label": "Chiết xuất Espresso 1:2", "ratioEnd": 2.0, "timeSec": 28, "cue": "Dòng chảy đuôi chuột 1.2 - 2.2 g/s"},
        ],
    },
]


def get_conn():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_db():
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS collections (
                collection TEXT NOT NULL,
                item_id TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                payload TEXT NOT NULL,
                PRIMARY KEY (collection, item_id)
            );
            CREATE TABLE IF NOT EXISTS kv_meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            """
        )
        cur = conn.execute("SELECT value FROM kv_meta WHERE key = 'seeded'")
        if cur.fetchone() is None:
            ts = now_iso()
            for b in DEFAULT_BEANS:
                conn.execute(
                    "INSERT OR REPLACE INTO collections VALUES (?, ?, ?, ?)",
                    ("beans", b["id"], ts, json.dumps(b, ensure_ascii=False)),
                )
            for g in DEFAULT_GEAR:
                conn.execute(
                    "INSERT OR REPLACE INTO collections VALUES (?, ?, ?, ?)",
                    ("gear", g["id"], ts, json.dumps(g, ensure_ascii=False)),
                )
            for r in DEFAULT_RECIPES:
                conn.execute(
                    "INSERT OR REPLACE INTO collections VALUES (?, ?, ?, ?)",
                    ("recipes", r["id"], ts, json.dumps(r, ensure_ascii=False)),
                )
            conn.execute("INSERT OR REPLACE INTO kv_meta VALUES ('seeded', ?)", (ts,))
            conn.commit()
    write_atomic_backup()


def export_full_state():
    state = {"beans": [], "gear": [], "recipes": [], "brews": [], "settings": {}}
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT collection, payload FROM collections ORDER BY updated_at DESC"
        ).fetchall()
        for col, payload in rows:
            if col in state and isinstance(state[col], list):
                state[col].append(json.loads(payload))
        s_row = conn.execute("SELECT value FROM kv_meta WHERE key = 'settings'").fetchone()
        if s_row:
            state["settings"] = json.loads(s_row[0])
    # Sort brews newest first by timestamp/createdAt
    state["brews"].sort(key=lambda x: x.get("createdAt", ""), reverse=True)
    state["recipes"].sort(key=lambda x: x.get("name", ""))
    return state


def write_atomic_backup():
    """Ghi nguyên tử (Atomic tmp -> replace) ra latest_backup.json + rolling backup theo ngày."""
    state = export_full_state()
    bundle = {
        "schema": "timemore-coffeeos-v1",
        "exportedAt": now_iso(),
        "dbPath": str(DB_PATH),
        "data": state,
    }
    raw = json.dumps(bundle, ensure_ascii=False, indent=2)

    tmp_latest = LATEST_JSON_PATH.with_suffix(".tmp")
    tmp_latest.write_text(raw, encoding="utf-8")
    os.replace(tmp_latest, LATEST_JSON_PATH)

    daily_file = BACKUP_DIR / f"backup_{today_str()}.json"
    tmp_daily = daily_file.with_suffix(".tmp")
    tmp_daily.write_text(raw, encoding="utf-8")
    os.replace(tmp_daily, daily_file)

    # Giữ tối đa 30 bản backup ngày gần nhất
    backups = sorted(BACKUP_DIR.glob("backup_*.json"))
    while len(backups) > 30:
        backups[0].unlink(missing_ok=True)
        backups.pop(0)

    return state


def list_backups_info():
    items = []
    for p in sorted(BACKUP_DIR.glob("backup_*.json"), reverse=True):
        st = p.stat()
        items.append(
            {
                "filename": p.name,
                "sizeKB": round(st.st_size / 1024, 1),
                "modifiedAt": datetime.datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
            }
        )
    db_kb = round(DB_PATH.stat().st_size / 1024, 1) if DB_PATH.exists() else 0
    return {
        "dbPath": str(DB_PATH),
        "latestJsonPath": str(LATEST_JSON_PATH),
        "dbSizeKB": db_kb,
        "backups": items,
    }


def upsert_item(collection: str, item: dict):
    assert collection in ("beans", "gear", "recipes", "brews")
    item_id = str(item.get("id") or "").strip()
    assert item_id, "Missing item id"
    ts = now_iso()
    item.setdefault("createdAt", ts)
    item["updatedAt"] = ts

    with get_conn() as conn:
        # Nếu là lưu mẻ pha mới (brews) có gắn beanId & autoDeduct=True, tự động trừ lượng hạt tồn kho!
        existing = conn.execute(
            "SELECT 1 FROM collections WHERE collection = ? AND item_id = ?",
            (collection, item_id),
        ).fetchone()

        conn.execute(
            "INSERT OR REPLACE INTO collections VALUES (?, ?, ?, ?)",
            (collection, item_id, ts, json.dumps(item, ensure_ascii=False)),
        )

        if collection == "brews" and not existing and item.get("beanId") and item.get("autoDeduct", True):
            b_row = conn.execute(
                "SELECT payload FROM collections WHERE collection = 'beans' AND item_id = ?",
                (item["beanId"],),
            ).fetchone()
            if b_row:
                bean = json.loads(b_row[0])
                dose = float(item.get("dose") or 0)
                rem = max(0.0, round(float(bean.get("remainingWeight", 0)) - dose, 1))
                bean["remainingWeight"] = rem
                bean["updatedAt"] = ts
                conn.execute(
                    "INSERT OR REPLACE INTO collections VALUES ('beans', ?, ?, ?)",
                    (bean["id"], ts, json.dumps(bean, ensure_ascii=False)),
                )
        conn.commit()
    return write_atomic_backup()


def delete_item(collection: str, item_id: str):
    assert collection in ("beans", "gear", "recipes", "brews")
    with get_conn() as conn:
        conn.execute(
            "DELETE FROM collections WHERE collection = ? AND item_id = ?",
            (collection, item_id),
        )
        conn.commit()
    return write_atomic_backup()


def import_full_bundle(bundle: dict):
    # Chấp nhận cả định dạng {data: {...}} hoặc trực tiếp {beans, brews, ...}
    data = bundle.get("data") if isinstance(bundle.get("data"), dict) else bundle
    if not isinstance(data, dict):
        raise ValueError("Dữ liệu nhập không hợp lệ")

    # Tạo bản chụp khẩn cấp trước khi ghi đè/nhập
    pre_restore = BACKUP_DIR / f"backup_pre_restore_{datetime.datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
    if LATEST_JSON_PATH.exists():
        shutil.copy2(LATEST_JSON_PATH, pre_restore)

    ts = now_iso()
    with get_conn() as conn:
        if bundle.get("replaceAll", False):
            conn.execute("DELETE FROM collections")
        for col in ("beans", "gear", "recipes", "brews"):
            for item in data.get(col, []):
                if isinstance(item, dict) and item.get("id"):
                    conn.execute(
                        "INSERT OR REPLACE INTO collections VALUES (?, ?, ?, ?)",
                        (col, str(item["id"]), item.get("updatedAt", ts), json.dumps(item, ensure_ascii=False)),
                    )
        if isinstance(data.get("settings"), dict):
            conn.execute(
                "INSERT OR REPLACE INTO kv_meta VALUES ('settings', ?)",
                (json.dumps(data["settings"], ensure_ascii=False),),
            )
        conn.commit()
    return write_atomic_backup()


def upload_to_visualizer_api(payload: dict):
    """Đẩy dữ liệu đồ thị chuẩn DecentJson v2 lên https://visualizer.coffee/api/shots/upload."""
    shot_payload = payload.get("shotPayload")
    if not isinstance(shot_payload, dict):
        raise ValueError("Thiếu dữ liệu đồ thị shotPayload")

    token = str(payload.get("token") or "").strip()
    email = str(payload.get("email") or "").strip()
    password = str(payload.get("password") or "").strip()

    if token:
        auth_header = f"Bearer {token}"
    elif email and password:
        b64 = base64.b64encode(f"{email}:{password}".encode("utf-8")).decode("ascii")
        auth_header = f"Basic {b64}"
    else:
        raise ValueError("Vui lòng nhập Email + Mật khẩu (hoặc API Token) của Visualizer.coffee trong mục Lưu Trữ & Phần Cứng!")

    raw_bytes = json.dumps(shot_payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        "https://visualizer.coffee/api/shots/upload",
        data=raw_bytes,
        method="POST",
        headers={
            "Authorization": auth_header,
            "Content-Type": "application/json; charset=utf-8",
            "Accept": "application/json",
            "User-Agent": "TimemoreCoffeeOS-LocalStudio/1.0",
        },
    )

    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            resp_data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        err_body = err.read().decode("utf-8", errors="replace")
        try:
            err_msg = json.loads(err_body).get("error") or err_body
        except Exception:
            err_msg = err_body or f"HTTP {err.code}"
        if err.code == 401:
            raise ValueError("Sai Email, Mật khẩu hoặc Token của Visualizer.coffee (HTTP 401)!")
        raise ValueError(f"Visualizer từ chối tải lên ({err.code}): {err_msg}")
    except urllib.error.URLError as err:
        raise ValueError(f"Không kết nối được tới visualizer.coffee: {err.reason}")

    shot_id = resp_data.get("id")
    if not shot_id:
        raise ValueError(f"Phản hồi không có ID từ Visualizer: {resp_data}")

    vis_url = f"https://visualizer.coffee/shots/{shot_id}"
    brew_id = str(payload.get("brewId") or "").strip()
    state = None

    if brew_id:
        with get_conn() as conn:
            row = conn.execute(
                "SELECT payload FROM collections WHERE collection = 'brews' AND item_id = ?",
                (brew_id,),
            ).fetchone()
            if row:
                brew = json.loads(row[0])
                brew["visualizerId"] = shot_id
                brew["visualizerUrl"] = vis_url
                ts = now_iso()
                brew["updatedAt"] = ts
                conn.execute(
                    "INSERT OR REPLACE INTO collections VALUES ('brews', ?, ?, ?)",
                    (brew_id, ts, json.dumps(brew, ensure_ascii=False)),
                )
                conn.commit()
        state = write_atomic_backup()

    return {"shotId": shot_id, "url": vis_url, "state": state}


def fetch_ghost_from_visualizer(url_or_id: str):
    """Tải đường cong Khối lượng & Flow từ một link public trên visualizer.coffee/shots/<uuid>."""
    s = str(url_or_id or "").strip()
    m = re.search(r"([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})", s)
    if not m:
        raise ValueError("Link hoặc ID shot Visualizer không đúng định dạng UUID!")
    shot_id = m.group(1)

    req = urllib.request.Request(
        f"https://visualizer.coffee/api/shots/{shot_id}/download",
        headers={"Accept": "application/json", "User-Agent": "TimemoreCoffeeOS-LocalStudio/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        raise ValueError(f"Không tải được shot từ Visualizer (HTTP {err.code}). Hãy kiểm tra link public!")
    except urllib.error.URLError as err:
        raise ValueError(f"Lỗi mạng khi kết nối Visualizer: {err.reason}")

    tf = raw.get("timeframe") or raw.get("elapsed") or []
    data = raw.get("data") or {}
    weights = data.get("espresso_weight") or raw.get("totals", {}).get("weight") or []
    flows = (
        data.get("espresso_flow_weight")
        or data.get("espresso_flow")
        or raw.get("flow", {}).get("by_weight")
        or []
    )
    if not tf or (not weights and not flows):
        raise ValueError("Shot này trên Visualizer không chứa dữ liệu cân (weight/flow)!")

    curve = []
    for i, t_val in enumerate(tf):
        t_num = float(t_val)
        w_num = float(weights[i]) if i < len(weights) and weights[i] is not None else (curve[-1]["w"] if curve else 0.0)
        f_num = float(flows[i]) if i < len(flows) and flows[i] is not None else 0.0
        curve.append({"t": round(t_num, 2), "w": round(max(0.0, w_num), 1), "f": round(max(0.0, f_num), 1)})

    title = raw.get("profile_title") or "Visualizer Shot"
    return {"shotId": shot_id, "title": title, "curve": curve}


class StudioRequestHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def log_message(self, fmt, *args):
        # Giữ log gọn gàng, chỉ in lỗi hoặc các lệnh quan trọng
        if len(args) >= 2 and str(args[1]).startswith(("4", "5")):
            super().log_message(fmt, *args)

    def send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        global LAST_HEARTBEAT, CLIENT_SEEN
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/heartbeat":
            LAST_HEARTBEAT = time.monotonic()
            CLIENT_SEEN = True
            self.send_json({"ok": True})
            return
        if parsed.path == "/api/state":
            state = export_full_state()
            self.send_json({"ok": True, "state": state, "vault": list_backups_info()})
            return
        if parsed.path == "/api/vault":
            self.send_json({"ok": True, "vault": list_backups_info()})
            return
        if parsed.path == "/api/export":
            if not LATEST_JSON_PATH.exists():
                write_atomic_backup()
            raw = LATEST_JSON_PATH.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header(
                "Content-Disposition",
                f'attachment; filename="timemore_coffeeos_backup_{today_str()}.json"',
            )
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return
        super().do_GET()

    def do_POST(self):
        global LAST_HEARTBEAT
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/window_closed":
            # Đặt mốc để watchdog kiểm tra sau 5s (nếu người dùng bấm F5 tải lại trang thì heartbeat mới sẽ huỷ tắt)
            LAST_HEARTBEAT = time.monotonic() - 4.0
            self.send_json({"ok": True})
            return
        try:
            payload = self.read_json_body()
            if parsed.path == "/api/upsert":
                state = upsert_item(payload["collection"], payload["item"])
                self.send_json({"ok": True, "state": state, "vault": list_backups_info()})
                return
            if parsed.path == "/api/delete":
                state = delete_item(payload["collection"], payload["id"])
                self.send_json({"ok": True, "state": state, "vault": list_backups_info()})
                return
            if parsed.path == "/api/settings":
                with get_conn() as conn:
                    conn.execute(
                        "INSERT OR REPLACE INTO kv_meta VALUES ('settings', ?)",
                        (json.dumps(payload.get("settings", {}), ensure_ascii=False),),
                    )
                    conn.commit()
                state = write_atomic_backup()
                self.send_json({"ok": True, "state": state, "vault": list_backups_info()})
                return
            if parsed.path == "/api/import":
                state = import_full_bundle(payload)
                self.send_json({"ok": True, "state": state, "vault": list_backups_info()})
                return
            if parsed.path == "/api/restore_file":
                fname = pathlib.Path(payload.get("filename", "")).name
                target = BACKUP_DIR / fname
                if not target.exists():
                    self.send_json({"ok": False, "error": "Không tìm thấy file backup"}, 404)
                    return
                bundle = json.loads(target.read_text(encoding="utf-8"))
                bundle["replaceAll"] = True
                state = import_full_bundle(bundle)
                self.send_json({"ok": True, "state": state, "vault": list_backups_info()})
                return
            if parsed.path == "/api/snapshot_now":
                snap_name = f"backup_manual_{datetime.datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
                write_atomic_backup()
                shutil.copy2(LATEST_JSON_PATH, BACKUP_DIR / snap_name)
                self.send_json({"ok": True, "vault": list_backups_info()})
                return
            if parsed.path == "/api/visualizer/upload":
                res = upload_to_visualizer_api(payload)
                out = {"ok": True, "shotId": res["shotId"], "url": res["url"]}
                if res["state"] is not None:
                    out["state"] = res["state"]
                    out["vault"] = list_backups_info()
                self.send_json(out)
                return
            if parsed.path == "/api/visualizer/fetch_ghost":
                res = fetch_ghost_from_visualizer(payload.get("urlOrId", ""))
                self.send_json({"ok": True, **res})
                return
            self.send_json({"ok": False, "error": "Unknown endpoint"}, 404)
        except Exception as exc:
            self.send_json({"ok": False, "error": str(exc)}, 400)


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    # Trên Windows, SO_REUSEADDR cho phép bind chồng lên cổng đang bận; tắt trên Windows để tự dò cổng trống chuẩn xác
    allow_reuse_address = os.name != "nt"
    daemon_threads = True


def find_server(preferred: str):
    candidates = [int(preferred)] if preferred else [8765, 8088, 8888, 8081, 0]
    for p in candidates:
        try:
            return ReusableTCPServer(("127.0.0.1", p), StudioRequestHandler)
        except OSError:
            if preferred:
                raise
    raise RuntimeError("Không tìm được cổng trống!")


def launch_chromium_app_window(url: str):
    """Mở cửa sổ Desktop App độc lập (không thanh địa chỉ, không tab, hỗ trợ 100% Web Bluetooth)."""
    candidates = []
    if os.name == "nt":
        pf = os.environ.get("PROGRAMFILES", r"C:\Program Files")
        pfx86 = os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")
        localapp = os.environ.get("LOCALAPPDATA", "")
        candidates = [
            os.path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
            os.path.join(pfx86, "Google", "Chrome", "Application", "chrome.exe"),
            os.path.join(localapp, "Google", "Chrome", "Application", "chrome.exe"),
            os.path.join(pfx86, "Microsoft", "Edge", "Application", "msedge.exe"),
            os.path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
        ]
    else:
        for bin_name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"):
            found = shutil.which(bin_name)
            if found:
                candidates.append(found)

    for exe in candidates:
        if exe and os.path.exists(exe):
            try:
                subprocess.Popen(
                    [exe, f"--app={url}", "--window-size=1340,860"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                return True
            except OSError:
                continue

    webbrowser.open(url)
    return False


def main():
    global DESKTOP_MODE, LAST_HEARTBEAT
    # Khi chạy ngầm bằng pythonw.exe hoặc file .exe (--noconsole), stdout/stderr là None
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w")
    elif hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w")

    args = [a for a in sys.argv[1:] if a]
    # Nếu đóng gói thành file .exe thì mặc định chạy thẳng chế độ Desktop App!
    DESKTOP_MODE = ("--desktop" in args) or getattr(sys, "frozen", False)
    auto_open = ("--open" in args) or DESKTOP_MODE
    port_args = [a for a in args if not a.startswith("-")]
    preferred = port_args[0] if port_args else ""

    # Nếu cổng 8765 đã có sẵn tiến trình CoffeeOS đang chạy khi mở Desktop App, chỉ cần bung thêm cửa sổ!
    if DESKTOP_MODE and not preferred:
        try:
            with urllib.request.urlopen("http://127.0.0.1:8765/api/heartbeat", timeout=0.4) as r:
                if r.status == 200:
                    launch_chromium_app_window("http://localhost:8765/?desktop=1")
                    return
        except Exception:
            pass

    init_db()
    srv = find_server(preferred)
    port = srv.server_address[1]
    url = f"http://localhost:{port}" + ("/?desktop=1" if DESKTOP_MODE else "")
    print("======================================================================")
    print(f"☕ Timemore CoffeeOS Studio đang chạy tại: {url}")
    print(f"💾 Dữ liệu lưu cứng an toàn tại: {DB_PATH}")
    print(f"🛡️  Bản sao lưu JSON tự động tại: {LATEST_JSON_PATH}")
    print("======================================================================")

    LAST_HEARTBEAT = time.monotonic()

    if auto_open:
        if DESKTOP_MODE:
            threading.Timer(0.35, lambda: launch_chromium_app_window(url)).start()
        else:
            threading.Timer(0.45, lambda: webbrowser.open(url)).start()

    if DESKTOP_MODE:
        def watchdog():
            start_t = time.monotonic()
            while True:
                time.sleep(2.0)
                now_t = time.monotonic()
                # Sau khi cửa sổ đã mở, nếu người dùng đóng hẳn cửa sổ quá 9 giây thì tự động tắt server ngầm
                if CLIENT_SEEN and (now_t - LAST_HEARTBEAT > 9.0):
                    srv.shutdown()
                    break
                # Phòng trường hợp trình duyệt không mở được sau 45 giây
                if not CLIENT_SEEN and (now_t - start_t > 45.0):
                    srv.shutdown()
                    break
        threading.Thread(target=watchdog, daemon=True).start()

    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nĐã lưu dữ liệu và dừng server an toàn.")
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
