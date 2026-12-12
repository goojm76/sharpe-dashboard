"""나스닥100 가치 평가·요인 자료: 종목별 재무 지표(yfinance)와 Fama-French 3요인 일별 수익률(Ken French 자료실).

update.py가 만든 web_prices.csv의 날짜와 종목을 기준으로 한다.
출력(이 폴더): web_fund.json(종목별 EPS·BPS·배당·ROE 등), web_factors.csv(일별 mktrf·smb·hml, 소수),
history/fund_YYYY-MM-DD.json.gz(그날 재무 지표와 종가 스냅샷, 나중에 신호 검증용으로 계속 쌓음)
한쪽을 받지 못하면 그 파일은 이전 것을 그대로 둔다.
"""
import io
import json
import sys
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd
import requests
import yfinance as yf

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
import snapshot  # noqa: E402  날짜별 재무 스냅샷 저장

BENCH = "^NDX"
dates = pd.read_csv(HERE / "web_prices.csv", usecols=[0]).iloc[:, 0].tolist()
tickers = [c for c in pd.read_csv(HERE / "web_prices.csv", nrows=0).columns[1:] if c != BENCH]
ok = True


def num(v):
    try:
        x = float(v)
        return x if x == x and abs(x) != float("inf") else None
    except (TypeError, ValueError):
        return None


# 1) 종목별 재무 지표
def info(t):
    for i in range(3):
        try:
            d = yf.Ticker(t).info
            if d.get("trailingEps") is not None or d.get("bookValue") is not None:
                return t, d
        except Exception:  # noqa: BLE001
            pass
        time.sleep(2 + 3 * i)
    return t, None


with ThreadPoolExecutor(4) as ex:
    got = dict(ex.map(info, tickers))
fund = {}
for t, d in got.items():
    if not d:
        continue
    fin = d.get("sector") == "Financial Services"
    fund[t] = {
        "e0": num(d.get("trailingEps")),          # 후행 12개월 EPS
        "e1": num(d.get("forwardEps")),           # 다음 회계연도 추정 EPS (컨센서스)
        "bps": num(d.get("bookValue")),
        "dps": num(d.get("dividendRate")),        # 연간 주당배당금
        "payout": num(d.get("payoutRatio")),      # 배당성향 (소수)
        "roe": num(d.get("returnOnEquity")),      # 소수
        "evEbitda": None if fin else num(d.get("enterpriseToEbitda")),
        "cap": num(d.get("marketCap")),
        "sector": d.get("sector"),
    }
print("fundamentals:", len(fund), "/", len(tickers), "missing:", [t for t in tickers if t not in fund])
if len(fund) >= len(tickers) - 5:
    asof = snapshot.save(HERE, fund, "Yahoo Finance", pd.read_csv(HERE / "web_prices.csv", index_col=0))
    (HERE / "web_fund.json").write_text(json.dumps(
        {"asof": asof, "source": "Yahoo Finance", "rows": fund}, ensure_ascii=False), encoding="utf-8")
else:
    ok = False
    print("too many missing fundamentals; keeping previous web_fund.json")

# 2) Fama-French 3요인 (일별, %)
try:
    r = requests.get("https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/"
                     "F-F_Research_Data_Factors_daily_CSV.zip", timeout=120)
    z = zipfile.ZipFile(io.BytesIO(r.content))
    lines = z.read(z.namelist()[0]).decode("latin1").splitlines()
    head = next(i for i, s in enumerate(lines) if s.replace(" ", "").startswith(",Mkt-RF"))
    rows = []
    for s in lines[head + 1:]:
        p = [x.strip() for x in s.split(",")]
        if len(p) < 5 or not p[0].isdigit():
            break
        rows.append((f"{p[0][:4]}-{p[0][4:6]}-{p[0][6:]}", *[float(x) / 100 for x in p[1:4]]))
    ff = pd.DataFrame(rows, columns=["Date", "mktrf", "smb", "hml"]).set_index("Date")
    out = ff.reindex(dates).round(6)
    out.index.name = "Date"
    print("factors:", ff.index[-1], "rows in window:", int(out["mktrf"].notna().sum()))
    if out["mktrf"].notna().sum() < 100:
        raise ValueError("too few factor rows")
    out.to_csv(HERE / "web_factors.csv")
    (HERE / "web_factors_meta.json").write_text(json.dumps(
        {"source": "Kenneth R. French 자료실 (CRSP, 미국 전체 시장)", "last": ff.index[-1],
         "smb": "소형주 − 대형주", "hml": "가치주(고B/M) − 성장주(저B/M)"}, ensure_ascii=False), encoding="utf-8")
except Exception as e:  # noqa: BLE001
    ok = False
    print("factor download failed; keeping previous web_factors.csv:", e)

sys.exit(0 if ok else "some fundamentals or factors were not updated")
