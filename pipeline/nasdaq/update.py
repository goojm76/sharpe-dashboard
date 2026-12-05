"""나스닥100: 구성종목·최근 1년 수정종가·^IRX를 받아 종목별 지표를 계산한다.

출력(이 폴더): web_stats.json, web_prices.csv, site_meta.json
자료가 부족하면 아무것도 쓰지 않고 실패(exit 1)해서 사이트에는 이전 데이터가 남는다.
"""
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
import requests
import yfinance as yf

HERE = Path(__file__).parent
TD = 252
BENCH = "^NDX"

# 1) 구성종목 (실패하면 저장된 목록 사용)
try:
    rows = requests.get(
        "https://api.nasdaq.com/api/quote/list-type/nasdaq100",
        headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"}, timeout=30,
    ).json()["data"]["data"]["rows"]
    cons = pd.DataFrame(rows)[["symbol", "companyName"]]
    cons.columns = ["Ticker", "Company"]
    cons["Company"] = cons["Company"].str.replace(
        r"\s+(Class [A-C] )?(Common Stock|Ordinary Shares|American Depositary Shares).*$", "", regex=True)
    cons["Ticker"] = cons["Ticker"].str.replace(".", "-", regex=False)
    if len(cons) < 95:
        raise ValueError(f"too few constituents: {len(cons)}")
    cons.to_csv(HERE / "constituents.csv", index=False)
    print("constituents (live):", len(cons))
except Exception as e:  # noqa: BLE001
    cons = pd.read_csv(HERE / "constituents.csv")[["Ticker", "Company"]]
    print("constituents (saved list, live failed:", e, "):", len(cons))

# 2) 가격
tickers = cons["Ticker"].tolist()
want = tickers + [BENCH]
px = yf.download(want, period="1y", interval="1d", auto_adjust=True, progress=False, threads=True)["Close"]
for t in [t for t in want if t not in px.columns or px[t].dropna().empty]:
    time.sleep(2)
    try:
        s = yf.download(t, period="1y", interval="1d", auto_adjust=True, progress=False)["Close"][t]
        px[t] = s.reindex(px.index)
        print("retried", t, "ok" if not s.dropna().empty else "empty")
    except Exception as e:  # noqa: BLE001
        print("retry failed", t, e)
px = px.sort_index()
missing = [t for t in want if t not in px.columns or px[t].dropna().empty]
print("prices:", px.shape, px.index.min().date(), "->", px.index.max().date(), "missing:", missing)
if BENCH in missing or len(missing) > 3:
    sys.exit("too many missing tickers; keeping previous data")
px = px[[t for t in want if t not in missing]]

# 3) 무위험수익률 ^IRX (연 %)
irx = yf.download("^IRX", period="1y", interval="1d", progress=False)["Close"]["^IRX"]
if irx.dropna().empty:
    sys.exit("^IRX download failed")
rf_daily = ((1 + irx / 100) ** (1 / TD) - 1).reindex(px.index).ffill().bfill()

# 4) 지표
names = dict(zip(cons["Ticker"], cons["Company"]))
names[BENCH] = "나스닥100 지수 (벤치마크)"
out = []
for t in px.columns:
    p = px[t].dropna()
    r = p.pct_change().dropna()
    ex = r - rf_daily.reindex(r.index)
    n = len(r)
    out.append({
        "Ticker": t, "Company": names.get(t, t), "Type": "지수" if t == BENCH else "종목",
        "Sharpe": round(float(ex.mean() / ex.std() * np.sqrt(TD)), 4),
        "AnnReturn": round(float((p.iloc[-1] / p.iloc[0]) ** (TD / n) - 1), 4),
        "AnnVol": round(float(r.std() * np.sqrt(TD)), 4),
        "PeriodReturn": round(float(p.iloc[-1] / p.iloc[0] - 1), 4),
        "MDD": round(float((p / p.cummax() - 1).min()), 4),
        "StartPrice": round(float(p.iloc[0]), 2), "LastPrice": round(float(p.iloc[-1]), 2),
        "StartDate": p.index[0].strftime("%Y-%m-%d"), "EndDate": p.index[-1].strftime("%Y-%m-%d"),
        "Days": n,
    })
out.sort(key=lambda r: -r["Sharpe"])
stocks = [r for r in out if r["Ticker"] != BENCH]

# 5) 페이지 문구용 정보 (자동 점검 결과)
start, end = px.index[0], px.index[-1]
ret = px.pct_change(fill_method=None)
jumps = ret.abs().stack()
jumps = jumps[jumps > 0.4].sort_values(ascending=False)
notes = []
if len(jumps):
    items = ", ".join(f"{t} {d:%Y-%m-%d} {ret.loc[d, t]:+.0%}" for (d, t) in jumps.index[:8])
    notes.append(f"하루 ±40% 이상 움직인 날: {items}. 실제 사건인지 자료 오류(분할 반영 등)인지 다른 자료원과 대조를 권합니다.")
short = [r for r in stocks if r["Days"] < 200]
if short:
    notes.append("거래일이 200일 미만인 종목: " + ", ".join(f"{r['Ticker']}({r['Days']}일)" for r in short)
                 + ". 상장·분할 이후 자료만 있어 1년 종목과 직접 비교하기 어렵습니다.")
top = max(stocks, key=lambda r: r["AnnReturn"])
meta = {
    "start": f"{start:%Y-%m-%d}", "end": f"{end:%Y-%m-%d}", "n": len(stocks),
    "rf": round(float(irx.mean()), 2), "extreme": f"{top['Ticker']} {top['AnnReturn']:+.0%}",
    "notes": notes,
}

# 6) 쓰기
(HERE / "web_stats.json").write_text(json.dumps({"rows": out}, ensure_ascii=False), encoding="utf-8")
w = px.round(2)
w.index = w.index.strftime("%Y-%m-%d")
w.index.name = "Date"
w.to_csv(HERE / "web_prices.csv")
(HERE / "site_meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps(meta, ensure_ascii=False, indent=1))
