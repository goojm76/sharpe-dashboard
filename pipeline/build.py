"""nasdaq/·kospi/의 계산 결과로 저장소 맨 위에 index.html, nasdaq100.html, kospi200.html을 만든다.

각 페이지는 d3와 데이터를 모두 담은 독립 HTML이라 로그인 없이 어디서나 열린다.
"""
import csv
import html
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).parent
SITE = HERE.parent
D3 = (HERE / "vendor" / "d3.min.js").read_text(encoding="utf-8")
PERIOD_JS = (HERE / "period.js").read_text(encoding="utf-8")
CAPM_JS = (HERE / "capm.js").read_text(encoding="utf-8")
CAPM_UI = (HERE / "capm_ui.html").read_text(encoding="utf-8")
VALUE_JS = (HERE / "value.js").read_text(encoding="utf-8")
VALUE_UI = (HERE / "value_ui.html").read_text(encoding="utf-8")
TB_JS = (HERE / "tb.js").read_text(encoding="utf-8")
TB_UI = (HERE / "tb_ui.html").read_text(encoding="utf-8")
ASSUME_UI = (HERE / "assume_ui.html").read_text(encoding="utf-8")
UX_JS = (HERE / "ux.js").read_text(encoding="utf-8")
THEME = "<style>" + (HERE / "theme.css").read_text(encoding="utf-8") + "</style>"
NOW = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d %H:%M")

STYLE = """<style>
:root{--font-anthropic-sans:-apple-system,BlinkMacSystemFont,"Segoe UI","Malgun Gothic","Apple SD Gothic Neo",sans-serif;
--font-anthropic-serif:Georgia,"Nanum Myeongjo","Batang",serif;
--color-fg:#191919;--color-fg-muted:#666;--color-bg:#fff;--color-panel:#fafafa;--color-border-line:#e5e5e5;
--color-ok:#006c10;--color-warn:#a86a00;--color-bad:#c62828;
--cds-gap-xs:4px;--cds-gap-sm:8px;--cds-gap-md:12px;--cds-gap-lg:16px;--cds-gap-xl:24px;--cds-pad-lg:16px;--cds-radius:8px;
--cds-font-size-caption:12px;--cds-font-size-body:14px;--cds-font-size-heading:16px;--cds-font-size-title:28px;--cds-font-weight-medium:600;
--cds-chart-grid:#eee;--cds-chart-axis:#c2c2c2;--cds-chart-reference:#999;--cds-chart-muted:#cfcfcf;--cds-chart-status-critical:#dc3c3d;
--cds-text-secondary:#666;--cds-surface-popover:#fff;--cds-border:#ddd;--cds-shadow-popover:0 2px 8px rgba(0,0,0,.15)}
body{margin:0;background:var(--color-bg);font-family:var(--font-anthropic-sans)}
#dash-root{max-width:1200px;margin:0 auto;padding:24px 16px 48px}
.site-nav{max-width:1200px;margin:0 auto;padding:12px 16px 0;font-size:13px}
.site-nav a{color:#1757ac;margin-right:16px;text-decoration:none}
[hidden]{display:none!important}
/* 상단 고정 바 */
.topbar{position:sticky;top:0;z-index:20;background:rgba(255,255,255,.96);backdrop-filter:blur(6px);border-bottom:1px solid var(--color-border-line)}
.topbar-in{max-width:1200px;margin:0 auto;padding:8px 16px;display:flex;align-items:center;gap:6px 16px;flex-wrap:wrap;font-size:13px}
.topbar a{color:#1757ac;text-decoration:none}.topbar a[aria-current="page"]{color:var(--color-fg);font-weight:600}
.topbar .grp{display:flex;gap:12px;align-items:center}
.topbar .sec{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;flex:1 1 auto;min-width:0}
.topbar .sec button{all:unset;cursor:pointer;padding:3px 8px;border-radius:999px;color:var(--color-fg-muted);white-space:nowrap}
.topbar .sec button:hover,.topbar .sec button:focus-visible{background:#f0f0f0;color:var(--color-fg)}
.topbar .per{color:var(--color-fg-muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.topbar .nq-btn{padding:4px 10px}
#dash-root section,#dash-root details,#dash-root header{scroll-margin-top:64px}
/* 처음 방문 안내 */
.nq-guide{position:relative;background:#eef5ff;border:1px solid #cfe0fb;border-radius:8px;padding:12px 40px 12px 14px;font-size:13px;line-height:1.6}
.nq-guide ol{margin:4px 0 0;padding-left:20px}.nq-guide button.x{position:absolute;top:6px;right:8px;all:unset;cursor:pointer;font-size:18px;color:#555;padding:2px 6px}
.nq-guide button.x{position:absolute;top:6px;right:8px}
/* 가정 설정 */
.nq-between{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
.nq-fields{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.nq-field{display:flex;flex-direction:column;gap:4px;background:var(--color-bg);border:1px solid var(--color-border-line);border-radius:8px;padding:10px 12px}
.nq-field .t{font-size:13px;font-weight:600}.nq-field .i{display:flex;align-items:center;gap:6px;font-size:13px}
.nq-field small{color:var(--color-fg-muted);font-size:11.5px;line-height:1.45}.nq-field select.nq-input{width:100%}
/* 종목 표 탭 */
.nq-tabbar{position:sticky;top:41px;z-index:10}
.nq-tabs{display:flex;gap:4px;flex-wrap:wrap}
.nq-tabs button{font:inherit;font-size:14px;padding:7px 14px;border:1px solid var(--color-border-line);border-radius:999px;background:var(--color-bg);color:var(--color-fg);cursor:pointer}
.nq-tabs button[aria-selected="true"]{background:var(--color-fg);color:var(--color-bg);border-color:var(--color-fg)}
.nq-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.nq-hint{text-decoration:underline dotted #aaa;text-underline-offset:3px}
.nq-table td.co{max-width:200px}
@media (max-width:640px){.topbar{position:static}.topbar .per{display:none}#dash-root section,#dash-root details,#dash-root header{scroll-margin-top:8px}.nq-tabbar{position:static}.nq-table td.co{max-width:120px}#dash-root{padding-top:16px}}
.site-foot{max-width:1200px;margin:0 auto;padding:0 16px 32px;color:#666;font-size:12px}
.nq-pseg{flex-wrap:wrap}.nq-seg .nq-btn+.nq-btn{margin-left:-1px}.nq-btn:disabled{opacity:.4;cursor:default}
.nq-date{width:150px}.nq-plabel{font-size:14px;margin-right:4px}
.nq-num{width:80px}#factor h3{font-size:15px;margin:8px 0 0}.nq-weak{color:var(--color-fg-muted)}.nq-help{font-size:12px;color:var(--color-fg-muted)}.nq-help summary{cursor:pointer;color:var(--color-fg)}.nq-help li{margin:4px 0}
</style>"""

DASH = """<script>
const calcs = {}, draws = {};
window.dash = {
  colors: ['#257de0','#f47230','#00b894','#f2a600','#ee7fac','#008a17','#6a4ce2','#ec4647'],
  data(id) {
    if (DATA[id]) return { status: 'ok', data: DATA[id] };
    if (calcs[id]) { const c = calcs[id]; return { status: 'ok', data: c.fn(...c.inputs.map(i => DATA[i])) }; }
    return { status: 'missing', data: [] };
  },
  calc(id, o) { calcs[id] = o; },
  loader() {}, onData(fn) { fn(); }, params() { return {}; }, setParams() {}, setLink() {},
  draw(name, fn) {
    if (fn) { draws[name] = fn; return; }
    document.querySelectorAll(`[data-draw="${name}"]`).forEach(el => { try { draws[name](el); } catch (e) { console.error(name, e); } });
  },
};
</script>"""

RUN = """<script>
const drawAll = () => Object.keys(draws).forEach(n => dash.draw(n));
window.nqRedraw = drawAll;
nqPeriodInit();
drawAll();
let rt; let lastW = window.innerWidth;
window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (window.innerWidth !== lastW) { lastW = window.innerWidth; drawAll(); } }, 150); });
</script>"""

def gnav(current):
    links = "".join(f'<a href="{h}"{" aria-current=\"page\"" if h == current else ""}>{t}</a>'
                    for h, t in (("index.html", "목록"), ("nasdaq100.html", "나스닥100"), ("kospi200.html", "코스피200")))
    return f'<nav class="gnav" aria-label="사이트"><div class="gnav-in">{links}</div></nav>'


def topbar(current):
    sec = "".join(f'<button type="button" data-go="{i}">{t}</button>' for i, t in (
        ("top", "요약"), ("compare", "종목 비교"), ("risk-return", "산점도"), ("assume", "가정 설정"),
        ("tables", "종목 표"), ("notes", "계산 방법")))
    short = {"nasdaq100.html": "나스닥100", "kospi200.html": "코스피200"}.get(current, "")
    return (gnav(current) + f'<header class="topbar"><div class="topbar-in"><span class="ttl">{short}</span>'
            f'<nav class="sec" aria-label="이 페이지 바로가기">{sec}</nav>'
            '<span class="per" data-draw="periodText">—</span>'
            '<button class="nq-btn" type="button" id="nq-help-open" title="사용 안내 다시 보기">사용법</button>'
            '<button class="nq-btn" type="button" id="nq-share" title="지금 보고 있는 기간·탭·비교 종목·가정을 담은 주소를 복사합니다">링크 복사</button>'
            '</div></header>')


GUIDE = """<div class="nq-guide" id="nq-guide" hidden>
    <b>이렇게 보세요</b>
    <ol>
      <li><b>분석 기간</b>을 고릅니다 (1개월~3년 또는 날짜 직접 선택).</li>
      <li><b>종목 비교</b>에 관심 종목을 최대 8개까지 넣고 주가 흐름을 비교합니다.</li>
      <li>아래 <b>종목 표</b>의 탭에서 성과 → 위험·CAPM → 가치 평가 → 요인·투자 비중 순으로 봅니다. 열 이름에 마우스를 올리면 뜻이 나옵니다.</li>
      <li>요구수익률·가치 평가의 가정은 <b>가정 설정</b>에서 한 번에 바꾸고, 보고 있는 화면은 위의 <b>링크 복사</b>로 그대로 공유할 수 있습니다.</li>
    </ol>
    <button type="button" class="x" id="nq-guide-x" aria-label="안내 닫기">×</button>
  </div>"""


def tabbar(placeholder):
    tabs = "".join(f'<button type="button" role="tab" data-tab="{k}" aria-controls="{k}">{t}</button>'
                   for k, t in (("all", "성과"), ("capm", "위험·CAPM"), ("value", "가치 평가"), ("factor", "요인·투자 비중")))
    return (f'<section class="nq-panel nq-tabbar" id="tables" aria-label="종목 표"><div class="nq-between">'
            f'<div class="nq-tabs" id="nq-tabs" role="tablist" aria-label="종목 표 보기">{tabs}</div>'
            f'<div class="nq-tools"><input class="nq-input" id="nq-search" type="search" placeholder="{placeholder}" aria-label="종목 검색 (모든 탭)" autocomplete="off">'
            '<button class="nq-btn" type="button" id="nq-csv" title="지금 탭의 표를 보이는 순서대로 엑셀용 CSV로 저장합니다">CSV 내려받기</button></div></div>'
            '<p class="nq-note" id="nq-tabhint"></p></section>')


def foot(src, end):
    return (f'<p class="site-foot">과거 성과 지표이며 투자 권유가 아닙니다. 가격 자료 출처: {src}. '
            f'데이터 기준일 {end} · 마지막 업데이트 {NOW} (한국 시간, 평일 매일 자동 갱신)</p>')


def build(folder, out_name, title, src, market_name, erp, g_t, prem, placeholder):
    d = HERE / folder
    meta = json.loads((d / "site_meta.json").read_text(encoding="utf-8"))
    page = (d / "template.html").read_text(encoding="utf-8")
    notes = "\n      ".join(f"<li>{html.escape(n)}</li>" for n in meta["notes"])
    # 기간에 따라 바뀌는 숫자는 period.js가 그린다. 여기서는 기간과 무관한 값만 채운다.
    for k, v in {"END": meta["end"], "N": str(meta["n"]), "RF_LAST": meta.get("rf_last", ""), "NOTES": notes}.items():
        page = page.replace("{{" + k + "}}", v)
    assert "{{" not in page, f"unfilled placeholder in {folder}"
    assert page.count('<details id="notes">') == 1
    # 화면 순서: 요약 → (안내) → 기간 → 지표 → 비교 → 산점도 → 가정 설정 → 종목 표 탭(성과·CAPM·가치·요인) → 계산 방법
    m = re.search(r'\n[ \t]*<section class="nq-panel" id="all">.*?</section>\n', page, re.S)
    assert m, "all-table section not found"
    all_sec = m.group(0)
    page = page.replace(all_sec, "\n")
    page = page.replace('<details id="notes">', ASSUME_UI + tabbar(placeholder) + all_sec + CAPM_UI + VALUE_UI + TB_UI + '<details id="notes">')
    assert page.count("</header>") == 1
    cta = ('<div class="nq-cta"><button type="button" class="nq-pill" data-go="compare">종목 비교하기</button>'
           '<button type="button" class="nq-pill alt" data-go="tables">전체 종목 표 보기</button></div>')
    page = page.replace("</header>", cta + "</header>\n  " + GUIDE, 1)
    stats = json.loads((d / "web_stats.json").read_text(encoding="utf-8"))["rows"]
    names = {r["Ticker"]: r["Company"] for r in stats}
    bench = next(r["Ticker"] for r in stats if r["Type"] == "지수")
    with open(d / "web_prices.csv", encoding="utf-8") as f:
        rd = csv.reader(f)
        cols = next(rd)[1:]
        rows = list(rd)
    with open(d / "web_rf.csv", encoding="utf-8") as f:
        rf = {r["Date"]: float(r["rf"]) for r in csv.DictReader(f)}
    dates = [r[0] for r in rows]
    with open(d / "web_market.csv", encoding="utf-8") as f:
        mk = {r["Date"]: r for r in csv.DictReader(f)}
    mkt = [float(mk[x]["market"]) if mk.get(x, {}).get("market") else None for x in dates]
    rf10 = [float(mk[x]["rf10"]) for x in dates]
    # 2·3단계: 재무 지표와 3요인 일별 수익률 (없으면 해당 표는 '자료 없음'으로 표시)
    fund = json.loads((d / "web_fund.json").read_text(encoding="utf-8")) if (d / "web_fund.json").exists() else None
    if fund:
        fund["rows"] = {t: {k: v for k, v in f.items() if k not in ("sector", "pbr")} for t, f in fund["rows"].items()}
    ff = ff_meta = None
    if (d / "web_factors.csv").exists():
        with open(d / "web_factors.csv", encoding="utf-8") as f:
            fr = {r["Date"]: r for r in csv.DictReader(f)}
        ff = {c: [float(fr[x][c]) if fr.get(x, {}).get(c) else None for x in dates] for c in ("mktrf", "smb", "hml")}
        ff_meta = json.loads((d / "web_factors_meta.json").read_text(encoding="utf-8"))

    def num(v):  # 빈칸은 null, 정수로 떨어지는 값은 정수로 (파일 크기 줄이기)
        if v == "":
            return None
        x = float(v)
        return int(x) if x.is_integer() else x

    px = {c: [num(r[i + 1]) for r in rows] for i, c in enumerate(cols)}
    for c in cols:  # 이름이 없는 종목(드묾)은 코드로 표시
        names.setdefault(c, c)
    data = json.dumps({"dates": dates, "px": px, "rf": [rf[x] for x in dates], "names": names, "bench": bench,
                       "mkt": mkt, "rf10": rf10, "marketName": market_name, "erp": erp,
                       "fund": fund, "ff": ff, "ffMeta": ff_meta, "gT": g_t, "prem": prem},
                      ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    doc = ("<!DOCTYPE html><html lang='ko'><head><meta charset='utf-8'>"
           "<meta name='viewport' content='width=device-width, initial-scale=1'>"
           f"<title>{title}</title>{STYLE}</head><body>{topbar(out_name)}"
           f"<script>{D3}</script><script>const DATA = {data};</script>{DASH}<script>{PERIOD_JS}</script>"
           f"<div id='dash-root'>{page}</div>{THEME}<script>{CAPM_JS}</script><script>{VALUE_JS}</script><script>{TB_JS}</script>{RUN}<script>{UX_JS}</script>{foot(src, meta['end'])}</body></html>")
    (SITE / out_name).write_text(doc, encoding="utf-8")
    print(out_name, f"{len(doc) / 1e6:.2f} MB", meta["end"])
    return meta


mn = build("nasdaq", "nasdaq100.html", "나스닥100 종목·주가·샤프 지수 비교", "Yahoo Finance",
           "S&P 500, SPY 배당 반영", 5.0, 0.03, {"smb": 2.0, "hml": 3.0}, "티커·회사 검색 (모든 탭)")
mk = build("kospi", "kospi200.html", "코스피200 종목·주가·샤프 지수 비교", "네이버 금융",
           "코스피200 지수", 6.0, 0.02, {"smb": 2.0, "hml": 3.0}, "종목명·코드 검색 (모든 탭)")

index = f"""<!DOCTYPE html><html lang='ko'><head><meta charset='utf-8'>
<meta name='viewport' content='width=device-width, initial-scale=1'><title>샤프 지수 대시보드</title>{STYLE}{THEME}
<style>.hero{{text-align:center;padding:88px 0 40px}}.hero h1{{font-size:56px;font-weight:600;line-height:1.07;letter-spacing:-.015em;margin:0}}
.hero p{{font-size:21px;line-height:1.45;color:var(--color-fg-muted);max-width:720px;margin:18px auto 0}}
.cards{{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:20px}}
.cards a{{display:flex;flex-direction:column;align-items:center;text-align:center;padding:48px 28px;border-radius:22px;background:var(--color-panel);color:var(--color-fg);text-decoration:none;transition:transform .2s}}
.cards a:hover{{transform:scale(1.01)}} .cards b{{font-size:36px;font-weight:600;letter-spacing:-.01em}}
.cards .d{{font-size:17px;margin-top:8px}} .cards .m{{font-size:13px;color:var(--color-fg-muted);margin-top:10px}}
.cards .nq-pill{{margin-top:22px;font-size:15px}}
@media (max-width:734px){{.hero{{padding:48px 0 28px}}.hero h1{{font-size:36px}}.hero p{{font-size:17px}}.cards b{{font-size:28px}}}}</style></head>
<body>{gnav("index.html")}<div id='dash-root'>
<section class='hero'><h1>종목·주가·샤프 지수 대시보드</h1><p>종목별 샤프 지수, CAPM·3요인 베타와 요구수익률, 가치 평가(역산 성장률·PVGO), Treynor-Black 참고 비중을 원하는 기간으로 비교합니다.</p></section>
<div class='cards'><a href='nasdaq100.html'><b>나스닥100</b><span class='d'>미국 대형 기술·성장주</span><span class='m'>{mn['n']}개 종목 · 무위험수익률 미국 13주 국채 · {mn['end']} 기준</span><span class='nq-pill'>살펴보기</span></a>
<a href='kospi200.html'><b>코스피200</b><span class='d'>한국 대표 200개 종목</span><span class='m'>{mk['n']}개 종목 · 무위험수익률 한국 3개월 금리 · {mk['end']} 기준</span><span class='nq-pill'>살펴보기</span></a></div>
</div>{foot('Yahoo Finance(나스닥100), 네이버 금융(코스피200)', max(mn['end'], mk['end']))}</body></html>"""
(SITE / "index.html").write_text(index, encoding="utf-8")
print("index.html")
