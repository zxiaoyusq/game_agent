"""网站账号与持久会话，密码及会话令牌仅保存不可逆摘要。"""

import hashlib
import hmac
import re
import secrets
import time

from app.services.business_db import BusinessDatabase

PASSWORD_ITERATIONS = 600_000
SESSION_SECONDS = 7 * 24 * 60 * 60
COOKIE_NAME = "game_agent_session"
_PREVIEW_TICKET = re.compile(r"([0-9a-f]{16})\.([0-9a-f]{64})")
AUTH_SCHEMA = "game_auth"
AUTH_TABLES = (
    """CREATE TABLE IF NOT EXISTS users (
        username TEXT PRIMARY KEY, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'admin'
    )""",
    """CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE,
        expires_at BIGINT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS login_attempts (
        source_hash TEXT PRIMARY KEY, failures INTEGER NOT NULL, window_start BIGINT NOT NULL
    )""",
)


class InvalidCredentials(ValueError):
    """账号或密码校验未通过。"""


class LoginThrottled(ValueError):
    """同一来源短时间内多次输错密码。"""


def hash_password(password: str) -> str:
    """每个密码使用独立随机盐，迭代参数随摘要保存，便于后续升级。"""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PASSWORD_ITERATIONS)
    return f"pbkdf2_sha256${PASSWORD_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    """固定时间比较摘要，损坏或未知格式的密码记录按校验失败处理。"""
    try:
        algorithm, iterations, salt, expected = encoded.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), int(iterations))
        return hmac.compare_digest(digest.hex(), expected)
    except (ValueError, TypeError):
        return False


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _preview_signature(session_hash: str, scope: str, identifier: str) -> str:
    """签名绑定资源类型和标识，同名项目、作品、运行之间不能互用票据。"""
    return hmac.digest(bytes.fromhex(session_hash), f"{scope}-preview:v1:{identifier}".encode(), "sha256").hex()


def preview_ticket(session_token: str, scope: str, identifier: str) -> str:
    """仅在网页已验证登录后派生票据，沙箱无需登录 Cookie 即可读取同一构建的资源。"""
    session_hash = token_digest(session_token)
    return f"{session_hash[:16]}.{_preview_signature(session_hash, scope, identifier)}"


def run_preview_ticket(session_token: str, run_id: str) -> str:
    """保留已打开的独立任务地址和原签名格式。"""
    return preview_ticket(session_token, "run", run_id)


class AuthStore:
    """账号与会话共用数据库，重启后登录状态仍可验证，退出可立即撤销会话。"""

    def __init__(self, *, database: BusinessDatabase | None = None):
        self.database = database or BusinessDatabase(AUTH_SCHEMA, AUTH_TABLES)

    def setup(self) -> None:
        self.database.setup()

    def create_user(self, username: str, password: str) -> None:
        """账号由服务端显式创建，网站启动不会重设已有密码。"""
        if not username or len(username) > 64 or not password or len(password) > 512:
            raise ValueError("用户名或密码长度无效")
        with self.database.connect() as connection:
            connection.execute("INSERT INTO users(username, password_hash) VALUES (%s, %s)",
                               (username, hash_password(password)))

    def login(self, username: str, password: str, source: str, previous_token: str = "") -> tuple[dict, str]:
        """在同一事务内限速并创建新会话，重复登录替换当前浏览器的旧令牌。"""
        timestamp = int(time.time())
        source_hash = token_digest(source)
        invalid = False
        with self.database.connect(write_key="game-auth-login") as connection:
            connection.execute("DELETE FROM sessions WHERE expires_at <= %s", (timestamp,))
            connection.execute("DELETE FROM login_attempts WHERE window_start <= %s", (timestamp - 60,))
            attempt = connection.execute("SELECT failures FROM login_attempts WHERE source_hash = %s", (source_hash,)).fetchone()
            if attempt and attempt["failures"] >= 10:
                raise LoginThrottled("登录尝试过于频繁，请稍后重试")
            user = connection.execute("SELECT * FROM users WHERE username = %s", (username,)).fetchone()
            # 未知账号也执行同样的密码派生，避免通过响应耗时枚举账号。
            encoded = user["password_hash"] if user else f"pbkdf2_sha256${PASSWORD_ITERATIONS}${'00' * 16}${'00' * 32}"
            if not verify_password(password, encoded) or user is None:
                # 冲突时递增表中已有的失败次数，避免 PostgreSQL 与待插入行的同名字段产生歧义。
                connection.execute("""INSERT INTO login_attempts VALUES (%s, 1, %s)
                    ON CONFLICT(source_hash) DO UPDATE SET failures = login_attempts.failures + 1""", (source_hash, timestamp))
                invalid = True
            else:
                connection.execute("DELETE FROM login_attempts WHERE source_hash = %s", (source_hash,))
                if previous_token:
                    connection.execute("DELETE FROM sessions WHERE token_hash = %s", (token_digest(previous_token),))
                token = secrets.token_urlsafe(32)
                connection.execute("INSERT INTO sessions VALUES (%s, %s, %s)",
                                   (token_digest(token), username, timestamp + SESSION_SECONDS))
                result = {"username": user["username"], "role": user["role"]}
        # 在事务提交后抛出错误，保留失败次数；回滚不能绕过登录限速。
        if invalid:
            raise InvalidCredentials("用户名或密码错误")
        return result, token

    def session_user(self, token: str) -> dict | None:
        if not token or len(token) > 128:
            return None
        with self.database.connect() as connection:
            user = connection.execute("""SELECT users.username, users.role FROM sessions
                JOIN users ON users.username = sessions.username
                WHERE token_hash = %s AND expires_at > %s""", (token_digest(token), int(time.time()))).fetchone()
        return dict(user) if user else None

    def permits_run_preview(self, run_id: str, ticket: str) -> bool:
        return self.permits_preview("run", run_id, ticket)

    def permits_preview(self, scope: str, identifier: str, ticket: str) -> bool:
        """按公开前缀定位仍有效的会话，再验预览签名。退出或会话过期即失效。"""
        match = _PREVIEW_TICKET.fullmatch(ticket)
        if not match:
            return False
        prefix, signature = match.groups()
        with self.database.connect() as connection:
            rows = connection.execute("SELECT token_hash FROM sessions WHERE token_hash LIKE %s AND expires_at > %s",
                                      (prefix + "%", int(time.time())))
            return any(hmac.compare_digest(signature, _preview_signature(row["token_hash"], scope, identifier))
                       for row in rows)

    def logout(self, token: str) -> None:
        with self.database.connect() as connection:
            connection.execute("DELETE FROM sessions WHERE token_hash = %s", (token_digest(token),))
