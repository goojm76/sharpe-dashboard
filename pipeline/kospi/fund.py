"""코스피200 가치 평가·요인 자료: 종목별 재무 지표(네이버 금융)와 3요인 일별 수익률(구성종목으로 직접 구성).

update.py가 만든 web_prices.csv·web_rf.csv·web_market.csv를 기준으로 한다.
출력(이 폴더): web_fund.json, web_factors.csv(일별 mktrf·smb·hml, 소수), web_factors_meta.json,
history/fund_YYYY-MM-DD.json.gz(그날 재무 지표와 종가 스냅샷, 나중에 신호 검증용으로 계속 쌓음)
한국은 공개된 Fama-French 일별 요인이 없어서, 코스피200 구성종목을 현재 시가총액과 PBR로
2×3 정렬해 SMB·HML을 만든다(시가총액 가중, 매일 재조정). 현재 값으로 과거를 나누므로 근사치다.
"""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import requests

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
import snapshot  # noqa: E402  날짜별 재무 스냅샷 저장

BENCH = "KPI200"
UA = {"User-Agent": "Mozilla/5.0"}
px = pd.read_csv(HERE / "web_prices.csv", index_col=0, dtype={0: str})
px.columns = [str(c) for c in px.columns]
tickers = [c for c in px.columns if c != BENCH]


def val(s):
    """'31,809원', '5.64배', '3.16%', 'N/A' → 숫자 또는 None"""
    if s is None:
        return None
    s = str(s).replace(",", "")
    m = re.search(r"-?\d+(\.\d+)?", s)
    return float(m.group()) if m else None


def cap(s):
    """'1,049조 4,070억' → 원"""
    if not s:
        return None
    s = s.replace(",", "")
    jo = re.search(r"(\d+)조", s)
    eok = re.search(r"(\d+)억", s)
    v = (int(jo.group(1)) * 10000 if jo else 0) + (int(eok.group(1)) if eok else 0)
    return v * 1e8 if v else None


def get(t):
    for _ in range(3):
        try:
            j = requests.get(f"https://m.stock.naver.com/api/stock/{t}/integration", headers=UA, timeout=30).json()
            d = {x.get("code"): x.get("value") for x in j.get("totalInfos", [])}
            if d:
                return t, d
        except Exception:  # noqa: BLE001
            pass
    return t, None


with ThreadPoolExecutor(8) as ex:
    got = dict(ex.map(get, tickers))
fund = {}
for t, d in got.items():
    if not d:
        continue
    e0, bps, dps = val(d.get("eps")), val(d.get("bps")), val(d.get("dividend"))
    fund[t] = {
        "e0": e0,                                  # 최근 결산 EPS
        "e1": val(d.get("cnsEps")),                # 추정 EPS (컨센서스)
        "bps": bps,
        "dps": dps,
        "payout": (dps / e0) if (dps is not None and e0 and e0 > 0) else None,
        "roe": (e0 / bps) if (e0 is not None and bps and bps > 0) else None,  # EPS ÷ BPS 근사
        "evEbitda": None,
        "pbr": val(d.get("pbr")),
        "cap": cap(d.get("marketValue")),
    }
missing = [t for t in tickers if t not in fund]
print("fundamentals:", len(fund), "/", len(tickers), "missing:", missing)
ok = len(fund) >= len(tickers) - 10
if ok:
    asof = snapshot.save(HERE, fund, "네이버 금융", px)
    (HERE / "web_fund.json").write_text(json.dumps(
        {"asof": asof, "source": "네이버 금융", "rows": fund}, ensure_ascii=False), encoding="utf-8")
else:
    print("too many missing fundamentals; keeping previous files")
    sys.exit("fundamentals failed")

# 3요인: 시장(코스피200 − 무위험), SMB, HML
rf = pd.read_csv(HERE / "web_rf.csv", index_col=0)["rf"]
mkt = pd.read_csv(HERE / "web_market.csv", index_col=0)["market"]
ret = px[tickers].pct_change(fill_method=None)
ch = pd.DataFrame({t: {"cap": f.get("cap"), "pbr": f.get("pbr")} for t, f in fund.items()}).T.dropna()
ch = ch[(ch["cap"] > 0) & (ch["pbr"] > 0)]
ch["bm"] = 1 / ch["pbr"]
big = ch["cap"] >= ch["cap"].median()
lo, hi = ch["bm"].quantile([0.3, 0.7])
grp = {}
for size, smask in (("S", ~big), ("B", big)):
    for v, vmask in (("L", ch["bm"] <= lo), ("M", (ch["bm"] > lo) & (ch["bm"] < hi)), ("H", ch["bm"] >= hi)):
        grp[size + v] = ch.index[smask & vmask].tolist()


def vw(names):
    r = ret[names]
    w = ch.loc[names, "cap"].astype(float).values
    m = r.notna().values
    num_ = np.nansum(r.values * w, axis=1)
    den = (m * w).sum(axis=1)
    return pd.Series(np.where(den > 0, num_ / np.where(den > 0, den, 1), np.nan), index=ret.index)


pr = {k: vw(v) for k, v in grp.items()}
smb = (pr["SL"] + pr["SM"] + pr["SH"]) / 3 - (pr["BL"] + pr["BM"] + pr["BH"]) / 3
hml = (pr["SH"] + pr["BH"]) / 2 - (pr["SL"] + pr["BL"]) / 2
out = pd.DataFrame({"mktrf": mkt.pct_change(fill_method=None) - rf, "smb": smb, "hml": hml}).round(6)
out.index.name = "Date"
out.to_csv(HERE / "web_factors.csv")
(HERE / "web_factors_meta.json").write_text(json.dumps(
    {"source": "코스피200 구성종목으로 직접 구성 (현재 시가총액·PBR 기준 2×3, 시가총액 가중)", "last": out.index[-1],
     "smb": "시가총액 하위 절반 − 상위 절반", "hml": "PBR 하위 30% (가치) − 상위 30% (성장)",
     "groups": {k: len(v) for k, v in grp.items()}}, ensure_ascii=False), encoding="utf-8")
print("factors:", {k: len(v) for k, v in grp.items()}, "ann. mean smb/hml:",
      round(float(smb.mean() * 252), 4), round(float(hml.mean() * 252), 4))
