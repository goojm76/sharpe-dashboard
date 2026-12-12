"""재무 지표 스냅샷을 날짜별로 쌓아 두는 도구 (나중에 신호의 실제 성과를 검증하기 위한 기록).

web_fund.json은 매일 덮어써져 그날 값만 남는다. 그래서 같은 내용에 그날의 종가를 더해
history/fund_YYYY-MM-DD.json.gz로 따로 저장한다. 날짜는 수집한 날(한국 시간)이다.
같은 날 다시 실행하면 그날 파일을 새 값으로 바꾼다.

나중에 읽는 법 (예):
    import gzip, json
    snap = json.load(gzip.open("pipeline/kospi/history/fund_2026-12-14.json.gz", "rt", encoding="utf-8"))
    snap["rows"]["005930"]["e1"], snap["price"]["005930"], snap["price_end"]
"""
import gzip
import json
from datetime import datetime, timedelta, timezone

import pandas as pd


def today_kst():
    return datetime.now(timezone(timedelta(hours=9))).date().isoformat()


def save(folder, fund, source, px):
    """fund: 종목별 재무 지표 dict, px: web_prices.csv를 읽은 DataFrame(날짜 × 종목)"""
    asof = today_kst()
    last = px.ffill().iloc[-1]
    snap = {
        "asof": asof,                       # 재무 지표를 받은 날 (한국 시간)
        "price_end": str(px.index[-1]),     # 함께 저장한 종가의 날짜
        "source": source,
        "price": {t: round(float(last[t]), 4) for t in fund if t in last.index and pd.notna(last[t])},
        "rows": fund,
    }
    out = folder / "history"
    out.mkdir(exist_ok=True)
    path = out / f"fund_{asof}.json.gz"
    # mtime=0: 내용이 같으면 파일도 똑같아 불필요한 커밋이 생기지 않는다
    with open(path, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as gz:
        gz.write(json.dumps(snap, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    print("snapshot:", path.name, f"{path.stat().st_size / 1024:.1f} KB")
    return asof
