"""코스피200: 구성종목·최근 3년 수정주가(네이버 금융)·한국 3개월 금리(FRED)를 받아 종목별 지표를 계산한다.

출력(이 폴더): web_stats.json(최근 1년 지표), web_prices.csv(3년 가격), web_rf.csv(일별 무위험수익률), web_market.csv(시장 코스피200·10년 국채금리), site_meta.json
웹페이지는 3년 가격으로 사용자가 고른 기간의 지표를 브라우저에서 다시 계산한다.
자료가 부족하면 아무것도 쓰지 않고 실패(exit 1)해서 사이트에는 이전 데이터가 남는다.
"""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from io import StringIO
from pathlib import Path

import numpy as np
import pandas as pd
import requests

HERE = Path(__file__).parent
TD = 252
BENCH = "KPI200"
UA = {"User-Agent": "Mozilla/5.0"}

# 1) 구성종목 (실패하면 저장된 목록 사용)
try:
    rows, page = [], 1
    while page < 30:
        batch = requests.get(
            f"https://m.stock.naver.com/api/index/KPI200/enrollStocks?page={page}&pageSize=20",
            headers=UA, timeout=30).json()
        if not batch:
            break
        rows += batch
        page += 1
    cons = pd.DataFrame([{"Ticker": r["itemCode"], "Company": r["stockName"]} for r in rows]).drop_duplicates("Ticker")
    if len(cons) < 190:
        raise ValueError(f"too few constituents: {len(cons)}")
    cons.to_csv(HERE / "constituents.csv", index=False, encoding="utf-8-sig")
    print("constituents (live):", len(cons))
except Exception as e:  # noqa: BLE001
    cons = pd.read_csv(HERE / "constituents.csv", dtype={"Ticker": str})[["Ticker", "Company"]]
    print("constituents (saved list, live failed:", e, "):", len(cons))


# 2) 가격: 네이버 일봉 수정주가 (날짜|시가|고가|저가|종가|거래량)
def daily(symbol):
    for _ in range(3):
        try:
            t = requests.get(
                f"https://fchart.stock.naver.com/sise.nhn?symbol={symbol}&timeframe=day&count=800&requestType=0",
                headers=UA, timeout=30).text
            data = re.findall(r'item data="(\d{8})\|[^|]*\|[^|]*\|[^|]*\|([^|]*)\|', t)
            if data:
                return pd.Series({pd.Timestamp(d): float(c) for d, c in data}, name=symbol)
        except Exception:  # noqa: BLE001
            pass
    return pd.Series(dtype=float, name=symbol)


want = cons["Ticker"].tolist() + [BENCH]
with ThreadPoolExecutor(8) as ex:
    px = pd.concat(list(ex.map(daily, want)), axis=1).sort_index()
px = px[px.index >= px.index.max() - pd.DateOffset(years=3)]
missing = [t for t in want if t not in px.columns or px[t].dropna().empty]
print("prices:", px.shape, px.index.min().date(), "->", px.index.max().date(), "missing:", missing)
if BENCH in missing or len(missing) > 5:
    sys.exit("too many missing tickers; keeping previous data")
px_full = px[[t for t in want if t not in missing]]
px = px_full[px_full.index >= px_full.index.max() - pd.DateOffset(years=1)]  # 기본(1년) 지표용

# 3) 무위험수익률: 한국 3개월 은행간 금리 (월별, 연 %)
rf_m = pd.read_csv(StringIO(requests.get(
    "https://fred.stlouisfed.org/graph/fredgraph.csv?id=IR3TIB01KRM156N", timeout=60).text),
    index_col=0, parse_dates=True).iloc[:, 0].dropna()
rf_ann = rf_m.reindex(rf_m.index.union(px_full.index)).ffill().reindex(px_full.index)
if rf_ann.isna().all():
    sys.exit("risk-free rate missing")
rf_ann = rf_ann.bfill()
rf_full = (1 + rf_ann / 100) ** (1 / TD) - 1
rf_daily = rf_full.reindex(px.index)

# 3-1) CAPM용: 시장 포트폴리오 대용 코스피200 지수와 한국 10년 국채금리(OECD 월별, 연 %)
rf10_m = pd.read_csv(StringIO(requests.get(
    "https://fred.stlouisfed.org/graph/fredgraph.csv?id=IRLTLT01KRM156N", timeout=60).text),
    index_col=0, parse_dates=True).iloc[:, 0].dropna()
rf10 = rf10_m.reindex(rf10_m.index.union(px_full.index)).ffill().reindex(px_full.index).bfill()
if rf10.isna().all():
    sys.exit("10-year yield missing")
market = pd.DataFrame({"market": px_full[BENCH], "rf10": rf10.round(3)})

# 4) 지표
names = dict(zip(cons["Ticker"], cons["Company"]))
names[BENCH] = "코스피200 지수 (벤치마크)"
out = []
for t in px.columns:
    p = px[t].dropna()
    r = p.pct_change().dropna()
    exr = r - rf_daily.reindex(r.index)
    n = len(r)
    out.append({
        "Ticker": t, "Company": names.get(t, t), "Type": "지수" if t == BENCH else "종목",
        "Sharpe": round(float(exr.mean() / exr.std() * np.sqrt(TD)), 4),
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
ret = px_full.drop(columns=[BENCH]).pct_change(fill_method=None)
big = ret.abs().stack()
limit_up = int((big[(big >= 0.295) & (big <= 0.305)]).size)
odd = big[big > 0.305].sort_values(ascending=False)
notes = []
idx = px_full[BENCH].dropna()
ir = idx.pct_change().dropna()
d_big = ir.abs().idxmax()
notes.append(f"코스피200 지수는 최근 3년 중 최저 {idx.min():,.0f}({idx.idxmin():%Y-%m-%d}), 최고 {idx.max():,.0f}"
             f"({idx.idxmax():%Y-%m-%d})였고, 하루 최대 변동은 {ir[d_big]:+.1%}({d_big:%Y-%m-%d})입니다.")
if limit_up:
    notes.append(f"최근 3년 중 하루 ±30% 가격제한폭 근처(상한가·하한가)로 움직인 경우 {limit_up}건은 제한폭 안의 정상 거래입니다.")
if len(odd):
    items = ", ".join(f"{names.get(t, t)}({t}) {d:%Y-%m-%d} {ret.loc[d, t]:+.0%}" for (d, t) in odd.index[:8])
    notes.append(f"가격제한폭(±30%)을 넘는 하루 변동: {items}. 분할·병합·거래정지 등으로 생긴 것일 수 있어 확인을 권합니다.")
short = [r for r in stocks if r["Days"] < 200]
if short:
    notes.append("거래일이 200일 미만인 종목: " + ", ".join(f"{r['Company']}({r['Days']}일)" for r in short)
                 + ". 상장 이후 자료만 있어 1년 종목과 직접 비교하기 어렵습니다.")
top = max(stocks, key=lambda r: r["AnnReturn"])
meta = {
    "start": f"{start:%Y-%m-%d}", "end": f"{end:%Y-%m-%d}", "n": len(stocks),
    "rf": round(float(rf_ann.reindex(px.index).mean()), 2), "rf_last": f"{rf_m.index[-1].year}년 {rf_m.index[-1].month}월",
    "extreme": f"{top['Company']} {top['AnnReturn']:+.0%}",
    "notes": [re.sub(r"(?<![\d\w])-(?=\d)", "−", n) for n in notes],  # 음수 부호를 − 로
}

# 6) 쓰기
(HERE / "web_stats.json").write_text(json.dumps({"rows": out}, ensure_ascii=False), encoding="utf-8")
w = px_full.round(2)
w.index = w.index.strftime("%Y-%m-%d")
w.index.name = "Date"
w.to_csv(HERE / "web_prices.csv")
rf_out = rf_full.round(8).to_frame("rf")
rf_out.index = w.index
rf_out.to_csv(HERE / "web_rf.csv")
market.index = w.index
market.to_csv(HERE / "web_market.csv")
(HERE / "site_meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps(meta, ensure_ascii=False, indent=1))
