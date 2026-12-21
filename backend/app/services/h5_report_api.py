"""使用服务端凭据签名，读取 H5 游戏日报。"""

import hashlib
import hmac
import json
import math
import os
import time
from datetime import date
from decimal import Decimal, InvalidOperation

import httpx

REPORT_URL = "https://data.ahagamecenter.com/api/reportData/h5/v2/list/excellent"
COUNT_FIELDS = (
    "h5ShowPv", "h5ShowUv", "networkH5ShowPv", "networkH5ShowUv", "noNetworkH5ShowPv", "noNetworkH5ShowUv",
    "networkH5ClickPv", "networkH5ClickUv", "noNetworkH5ClickPv", "noNetworkH5ClickUv",
    "h5PlayUv", "h5PlayDurtimeUv", "networkPlayUv", "noNetworkPlayUv",
)
RATE_FIELDS = (
    "pctr", "uctr", "loadSuccessRatePv", "networkLoadSuccessRatePv", "noNetworkLoadSuccessRatePv",
    "playRet1Rate", "newuserPlayRetentionRate",
)
DECIMAL_FIELDS = (
    "avgLoadDurationS", "networkAvgLoadDurationS", "noNetworkAvgLoadDurationS",
    "h5PlayDurtimeExclLoadHour", "avgPlayDur", "avgPlayDurationPlayuvMin", "networkAvgPlayDur",
    "noNetworkAvgPlayDur", "avgPlayCnt", "newuserAvgPlayDurationMin", "arpu10k",
)


class ReportUpstreamError(Exception):
    """上游连接、鉴权或响应校验失败，信息可直接展示给用户。"""


def _number(value, *, count: bool, rate: bool) -> int | float | None:
    """把百分比转成比例数值；上游缺值和真实零分别保留。"""
    if not isinstance(value, (str, int, float)) or isinstance(value, bool):
        return None
    text = str(value).strip()
    percent = rate and text.endswith("%")
    try:
        number = Decimal(text[:-1] if percent else text)
    except InvalidOperation:
        return None
    if not number.is_finite():
        return None
    try:
        numeric = float(number / 100 if percent else number)
    except ArithmeticError:
        return None
    if not math.isfinite(numeric):
        return None
    if count:
        return int(number) if number == number.to_integral_value() else None
    return numeric


def _report_row(raw: dict, game_id: str, date_from: date | None, date_to: date | None) -> dict:
    if not isinstance(raw, dict) or str(raw.get("gameId")) != game_id:
        raise ReportUpstreamError("日报接口返回了不匹配的游戏 ID。")
    name = raw.get("gameName")
    try:
        day = date.fromisoformat(raw.get("dwDate"))
    except (TypeError, ValueError):
        raise ReportUpstreamError("日报接口返回了无效的日期。") from None
    if date_from is not None and not date_from <= day <= date_to:
        raise ReportUpstreamError("日报接口返回了超出筛选范围的日期。")
    if not isinstance(name, str) or not name.strip():
        raise ReportUpstreamError("日报接口未返回游戏名称。")
    row = {"dwDate": day.isoformat(), "gameId": game_id, "gameName": name.strip()}
    for field in (*COUNT_FIELDS, *RATE_FIELDS, *DECIMAL_FIELDS):
        row[field] = _number(raw.get(field), count=field in COUNT_FIELDS, rate=field in RATE_FIELDS)
    # 只有分网点击次数都有效时才能合计。跨网络的用户可能重复，不能同样推算点击 UV。
    online, offline = row["networkH5ClickPv"], row["noNetworkH5ClickPv"]
    row["h5ClickPv"] = online + offline if online is not None and offline is not None else None
    return row


class H5ReportClient:
    def __init__(self, app_id: str, app_secret: str, *, socket_path: str = ""):
        self._app_id = app_id.strip()
        self._secret = app_secret.strip().encode()
        self._socket_path = socket_path
        self.configured = bool(socket_path or (self._app_id and self._secret))

    @classmethod
    def from_env(cls):
        """隔离部署只使用本机报表服务，不读取直连密钥，也不在故障时回退直连。"""
        socket_path = os.getenv("H5_REPORT_SOCKET", "").strip()
        if socket_path:
            if not os.path.isabs(socket_path):
                raise ValueError("H5_REPORT_SOCKET 必须指定本机套接字的绝对路径。")
            return cls("", "", socket_path=socket_path)
        return cls(os.getenv("H5_REPORT_APP_ID", ""), os.getenv("H5_REPORT_APP_SECRET", ""))

    def _fetch_local(self, game_id: str, date_from: date | None, date_to: date | None) -> list[dict]:
        # 仅传业务筛选条件。套接字受目录权限保护，不解析主机名，不转发浏览器请求头。
        payload = {"game_id": game_id}
        if date_from is not None:
            payload.update(date_from=date_from.isoformat(), date_to=date_to.isoformat())
        try:
            transport = httpx.HTTPTransport(uds=self._socket_path, trust_env=False)
            with httpx.Client(transport=transport, timeout=15, trust_env=False, follow_redirects=False) as client:
                response = client.post("http://localhost/reports", json=payload)
                response.raise_for_status()
                rows = response.json()
        except httpx.TimeoutException:
            raise ReportUpstreamError("日报同步服务响应超时。") from None
        except (httpx.HTTPError, ValueError):
            raise ReportUpstreamError("日报同步服务请求失败。") from None

        # 与直连共用字段白名单，异常结果不得覆盖已成功的快照。
        limit = (date_to - date_from).days + 1 if date_from is not None else 1
        if not isinstance(rows, list) or len(rows) > limit:
            raise ReportUpstreamError("日报同步服务返回的记录数不正确。")
        records = [_report_row(row, game_id, date_from, date_to) for row in rows]
        if len({row["dwDate"] for row in records}) != len(records):
            raise ReportUpstreamError("日报同步服务返回了重复的日期。")
        return records

    def _page(self, client: httpx.Client, payload: dict) -> tuple[int, list]:
        # 签名哈希必须使用实际发送的请求体。密钥及签名不写入缓存或日志。
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
        timestamp = str(time.time_ns() // 1_000_000)
        message = "\n".join((self._app_id, timestamp, hashlib.sha256(body).hexdigest())).encode()
        headers = {
            "Content-Type": "application/json",
            "X-App-Id": self._app_id,
            "X-Timestamp": timestamp,
            "X-Signature": hmac.digest(self._secret, message, "sha256").hex(),
        }
        try:
            response = client.post(REPORT_URL, content=body, headers=headers)
            response.raise_for_status()
            result = response.json()
        except httpx.TimeoutException:
            raise ReportUpstreamError("日报接口响应超时。") from None
        except httpx.HTTPStatusError as error:
            code = error.response.status_code
            raise ReportUpstreamError(f"日报接口请求失败（HTTP {code}）。") from None
        except (httpx.RequestError, ValueError):
            raise ReportUpstreamError("无法读取日报接口响应。") from None
        if not isinstance(result, dict) or result.get("code") != 0:
            code = result.get("code") if isinstance(result, dict) else None
            suffix = f"（状态码 {code}）" if type(code) is int else ""
            raise ReportUpstreamError(f"日报接口未返回成功结果{suffix}。")
        data = result.get("data")
        if not isinstance(data, dict) or type(data.get("total")) is not int or data["total"] < 0:
            raise ReportUpstreamError("日报接口未返回有效的分页总数。")
        # 查询首份日报以前的日期时，上游用 null 表示空列表。非零总数仍须严格校验。
        if data["total"] == 0 and "list" in data and data["list"] is None:
            return 0, []
        if not isinstance(data.get("list"), list):
            raise ReportUpstreamError("日报接口未返回有效的数据列表。")
        return data["total"], data["list"]

    def fetch(self, game_id: str, date_from: date | None, date_to: date | None) -> list[dict]:
        if not self.configured:
            raise ReportUpstreamError("日报接口未配置。")
        if self._socket_path:
            return self._fetch_local(game_id, date_from, date_to)
        latest = date_from is None
        # 不传排序字段，使用正式接口的默认日期倒序。最新模式只需取第一条。
        payload = {"gameId": game_id, "page": 1, "limit": 1 if latest else 31}
        if not latest:
            payload.update(dwDateStart=date_from.isoformat(), dwDateEnd=date_to.isoformat())
        with httpx.Client(timeout=8, trust_env=False, follow_redirects=False) as client:
            total, batch = self._page(client, payload)
            if latest:
                if len(batch) != min(1, total):
                    raise ReportUpstreamError("日报接口返回的最新记录与总数不一致。")
                return [_report_row(row, game_id, None, None) for row in batch]

            if total > (date_to - date_from).days + 1:
                raise ReportUpstreamError("日报接口返回的记录数超出日期范围。")
            rows = {}
            while True:
                for raw in batch:
                    row = _report_row(raw, game_id, date_from, date_to)
                    if row["dwDate"] in rows:
                        raise ReportUpstreamError("日报接口返回了重复的日期。")
                    rows[row["dwDate"]] = row
                if len(rows) == total:
                    return list(rows.values())
                if not batch or len(rows) > total:
                    raise ReportUpstreamError("日报接口返回的记录与总数不一致。")
                payload["page"] += 1
                next_total, batch = self._page(client, payload)
                if next_total != total:
                    raise ReportUpstreamError("日报数据在查询期间发生了变化，请重试。")
