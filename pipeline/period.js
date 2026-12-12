// 분석 기간 선택: 3년치 가격(DATA.px)에서 고른 기간의 지표를 브라우저에서 다시 계산한다.
// 계산은 pipeline/*/update.py와 같다:
//   샤프 = 평균(일별 수익률 − 일별 무위험수익률) ÷ 표준편차(초과수익률) × √252  (표준편차는 표본, n−1)
//   연환산 수익률 = (종가/시작가)^(252/관측일수) − 1, 연 변동성 = 일별 수익률 표준편차 × √252
(function () {
  const D = DATA;
  const N = D.dates.length;
  const TD = 252;
  const MIN_DAYS = 10;
  const P = (window.nqP = { from: 0, to: N - 1, key: '1y', msg: '' });
  const F = D.ff || null; // 3요인 일별 수익률 (없으면 3요인 계산 생략)

  const shift = (iso, years, months) => {
    const d = new Date(iso + 'T00:00:00Z');
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCFullYear(d.getUTCFullYear() - years);
    d.setUTCMonth(d.getUTCMonth() - months);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d.toISOString().slice(0, 10);
  };
  // 첫 번째로 iso 이상인 날짜의 위치
  const atOrAfter = (iso) => { let lo = 0, hi = N; while (lo < hi) { const m = (lo + hi) >> 1; if (D.dates[m] < iso) lo = m + 1; else hi = m; } return lo; };
  // 마지막으로 iso 이하인 날짜의 위치
  const atOrBefore = (iso) => atOrAfter(iso + '~') - 1;

  P.presets = [
    ['1m', '1개월', (e) => shift(e, 0, 1)],
    ['3m', '3개월', (e) => shift(e, 0, 3)],
    ['6m', '6개월', (e) => shift(e, 0, 6)],
    ['ytd', '연초 이후', (e) => e.slice(0, 4) + '-01-01'],
    ['1y', '1년', (e) => shift(e, 1, 0)],
    ['2y', '2년', (e) => shift(e, 2, 0)],
    ['3y', '3년', (e) => shift(e, 3, 0)],
  ];

  // 단순회귀 y = α + βx + e (일별 초과수익률). 알파·고유변동성은 ×252, ×√252로 연환산.
  function regress(ys, xs) {
    const n = ys.length;
    const none = { Beta: null, BetaSE: null, Alpha: null, AlphaT: null, R2: null, IdioVol: null, IR: null };
    if (n < MIN_DAYS) return none;
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
    mx /= n; my /= n;
    let sxx = 0, sxy = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
    if (!(sxx > 0)) return none;
    const beta = sxy / sxx, alpha = my - beta * mx;
    const sse = Math.max(0, syy - beta * sxy);
    const s2 = sse / (n - 2);
    const seA = Math.sqrt(s2 * (1 / n + (mx * mx) / sxx));
    const idio = Math.sqrt(s2) * Math.sqrt(TD);
    return {
      Beta: beta, BetaSE: Math.sqrt(s2 / sxx), Alpha: alpha * TD,
      AlphaT: seA > 1e-12 ? alpha / seA : null,
      R2: syy > 0 ? 1 - sse / syy : null, IdioVol: idio,
      IR: idio > 1e-9 ? (alpha * TD) / idio : null,
    };
  }

  // 3요인 회귀 y = a + b·mktrf + s·smb + h·hml + e (정규방정식, 가우스 소거)
  const FF_MIN = 20;
  function regress3(ys, X) {
    const n = ys.length, k = 4;
    const none = { FFb: null, FFs: null, FFh: null, FFR2: null, FFn: n };
    if (n < FF_MIN) return none;
    const A = Array.from({ length: k }, () => new Array(k + 1).fill(0));
    for (let i = 0; i < n; i++) {
      const x = [1, X[i][0], X[i][1], X[i][2]];
      for (let r = 0; r < k; r++) { for (let c = 0; c < k; c++) A[r][c] += x[r] * x[c]; A[r][k] += x[r] * ys[i]; }
    }
    for (let c = 0; c < k; c++) {
      let piv = c;
      for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (Math.abs(A[piv][c]) < 1e-14) return none;
      [A[c], A[piv]] = [A[piv], A[c]];
      for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j <= k; j++) A[r][j] -= f * A[c][j]; }
    }
    const b = A.map((row, i) => row[k] / row[i]);
    let my = 0; for (const y of ys) my += y; my /= n;
    let sse = 0, sst = 0;
    for (let i = 0; i < n; i++) { const e = ys[i] - b[0] - b[1] * X[i][0] - b[2] * X[i][1] - b[3] * X[i][2]; sse += e * e; sst += (ys[i] - my) ** 2; }
    return { FFb: b[1], FFs: b[2], FFh: b[3], FFR2: sst > 0 ? 1 - sse / sst : null, FFn: n };
  }

  // 12-1 모멘텀 구간: 기간 말 기준 달력상 12개월 전 → 1개월 전 (각각 그날 또는 그 직전 거래일)
  const momIdx = (to) => {
    const end = D.dates[to], s = shift(end, 1, 0), e = shift(end, 0, 1);
    if (s < D.dates[0]) return null; // 12개월 전 자료가 없음
    return [atOrBefore(s), atOrBefore(e)];
  };
  // i 또는 그 직전 5거래일 안의 마지막 가격 (그날 거래가 없던 종목 대비)
  const priceAt = (a, i) => { for (let j = i; j >= 0 && j >= i - 5; j--) if (a[j] != null) return a[j]; return null; };

  function compute(from, to) {
    const rows = [];
    const mi = momIdx(to);
    for (const t of Object.keys(D.px)) {
      const a = D.px[t];
      let first = -1, last = -1;
      for (let i = from; i <= to; i++) if (a[i] != null) { if (first < 0) first = i; last = i; }
      if (first < 0) continue;
      const r = [], ex = [], ys = [], xs = [], fy = [], fx = [];
      let prev = a[first], prevI = first, peak = a[first], mdd = 0;
      for (let i = first + 1; i <= last; i++) {
        const v = a[i];
        if (v == null) continue;
        const ri = v / prev - 1;
        r.push(ri); ex.push(ri - D.rf[i]);
        // CAPM 회귀용: 같은 구간의 시장 초과수익률 (시장 자료가 있는 날만)
        const m0 = D.mkt[prevI], m1 = D.mkt[i];
        if (m0 != null && m1 != null) { ys.push(ri - D.rf[i]); xs.push(m1 / m0 - 1 - D.rf[i]); }
        // 3요인 회귀용: 하루 단위 수익률이 있고 그날 요인 값이 있는 날만
        if (F && prevI === i - 1 && F.mktrf[i] != null) { fy.push(ri - D.rf[i]); fx.push([F.mktrf[i], F.smb[i], F.hml[i]]); }
        prev = v; prevI = i;
        if (v > peak) peak = v;
        mdd = Math.min(mdd, v / peak - 1);
      }
      const n = r.length;
      if (n < MIN_DAYS) continue;
      const mean = (x) => x.reduce((s, v) => s + v, 0) / x.length;
      const sd = (x) => { const m = mean(x); return Math.sqrt(x.reduce((s, v) => s + (v - m) ** 2, 0) / (x.length - 1)); };
      const exSd = sd(ex);
      if (!(exSd > 0)) continue;
      const capm = regress(ys, xs), ff3 = regress3(fy, fx);
      // 12-1 모멘텀: 기간 말 기준 12개월 전 → 1개월 전 수익률
      const p0 = mi && priceAt(a, mi[0]), p1 = mi && priceAt(a, mi[1]);
      const mom = p0 != null && p1 != null ? p1 / p0 - 1 : null;
      rows.push({
        ...capm, ...ff3, Mom: mom,
        Ticker: t, Company: D.names[t] || t, Type: t === D.bench ? '지수' : '종목',
        Sharpe: (mean(ex) / exSd) * Math.sqrt(TD),
        AnnReturn: Math.pow(a[last] / a[first], TD / n) - 1,
        AnnVol: sd(r) * Math.sqrt(TD),
        PeriodReturn: a[last] / a[first] - 1,
        MDD: mdd, StartPrice: a[first], LastPrice: a[last],
        StartDate: D.dates[first], EndDate: D.dates[last], Days: n,
      });
    }
    return rows.sort((x, y) => y.Sharpe - x.Sharpe);
  }

  function apply(from, to, key) {
    P.from = from; P.to = to; P.key = key; P.msg = '';
    D.stats = compute(from, to);
    const tickers = Object.keys(D.px);
    const prices = [];
    for (let i = from; i <= to; i++) {
      const row = { Date: D.dates[i] };
      for (const t of tickers) row[t] = D.px[t][i];
      prices.push(row);
    }
    D.prices = prices;
    let rf = 0;
    for (let i = from; i <= to; i++) rf += D.rf[i];
    P.rfAvg = (Math.pow(1 + rf / (to - from + 1), TD) - 1) * 100;
    // 시장 초과수익률의 연 변동성 (Treynor-Black 계산용)
    const mx = [];
    for (let i = from + 1; i <= to; i++) if (D.mkt[i] != null && D.mkt[i - 1] != null) mx.push(D.mkt[i] / D.mkt[i - 1] - 1 - D.rf[i]);
    const mm = mx.reduce((s, v) => s + v, 0) / mx.length;
    P.mktVol = mx.length > 2 ? Math.sqrt(mx.reduce((s, v) => s + (v - mm) ** 2, 0) / (mx.length - 1) * TD) : null;
    syncControls();
    try { history.replaceState(null, '', key === 'custom' ? `#${D.dates[from]}_${D.dates[to]}` : `#${key}`); } catch (e) { /* file:// 등 */ }
  }

  P.setPreset = (key) => {
    const p = P.presets.find((x) => x[0] === key);
    if (!p) return false;
    const end = D.dates[N - 1];
    const from = Math.max(0, atOrAfter(p[2](end)));
    apply(from, N - 1, key);
    return true;
  };
  P.setCustom = (a, b) => {
    if (!a || !b) { P.msg = '시작일과 종료일을 모두 고르세요.'; return false; }
    if (a > b) [a, b] = [b, a];
    const from = Math.max(0, atOrAfter(a)), to = Math.min(N - 1, atOrBefore(b));
    if (to - from < MIN_DAYS) { P.msg = `기간이 너무 짧습니다. 거래일 ${MIN_DAYS}일 이상을 골라 주세요.`; return false; }
    apply(from, to, 'custom');
    return true;
  };

  function syncControls() {
    document.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-period') === P.key)));
    const f = document.getElementById('nq-from'), t = document.getElementById('nq-to');
    if (f) f.value = D.dates[P.from];
    if (t) t.value = D.dates[P.to];
  }

  // 페이지가 그려진 뒤 한 번: 버튼 만들기, 리스너, 첫 기간(주소의 #값 또는 1년)
  window.nqPeriodInit = () => {
    const seg = document.getElementById('nq-pseg');
    if (seg) {
      seg.replaceChildren(...P.presets.map(([k, label, fn]) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'nq-btn'; b.textContent = label;
        b.setAttribute('data-period', k);
        if (fn(D.dates[N - 1]) < D.dates[0]) { b.disabled = true; b.title = '자료가 부족합니다'; }
        b.addEventListener('click', () => { P.setPreset(k); window.nqRedraw(); });
        return b;
      }));
    }
    const f = document.getElementById('nq-from'), t = document.getElementById('nq-to');
    [f, t].forEach((el) => { if (el) { el.min = D.dates[0]; el.max = D.dates[N - 1]; } });
    const go = () => { P.setCustom(f && f.value, t && t.value); window.nqRedraw(); };
    const btn = document.getElementById('nq-apply');
    if (btn) btn.addEventListener('click', go);
    [f, t].forEach((el) => el && el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }));

    // 주소 #뒤: '기간' 또는 '기간&tab=…&sel=…'(공유 링크). 기간만 여기서 쓰고 나머지는 ux.js가 쓴다.
    P.initHash = (location.hash || '').slice(1);
    const h = decodeURIComponent(P.initHash).split('&')[0];
    const m = h.match(/^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/);
    if (!(m && P.setCustom(m[1], m[2])) && !P.setPreset(h)) P.setPreset('1y');
    P.msg = '';
  };

  // 기간에 따라 바뀌는 문구
  const bench = () => (D.stats || []).find((r) => r.Ticker === D.bench);
  dash.draw('periodText', (el) => { const b = bench(); el.textContent = b ? `${b.StartDate} ~ ${b.EndDate}` : '—'; });
  dash.draw('periodArrow', (el) => { const b = bench(); el.textContent = b ? `${b.StartDate} → ${b.EndDate}` : '—'; });
  dash.draw('nCount', (el) => { el.textContent = String((D.stats || []).filter((r) => r.Ticker !== D.bench).length); });
  dash.draw('rfAvg', (el) => { el.textContent = P.rfAvg == null ? '—' : P.rfAvg.toFixed(2); });
  dash.draw('periodMsg', (el) => { el.textContent = P.msg || ''; });
  dash.draw('periodInfo', (el) => {
    const b = bench();
    if (!b) { el.textContent = ''; return; }
    const label = (P.presets.find((p) => p[0] === P.key) || [0, '직접 선택'])[1];
    let s = `${label}: ${b.StartDate} ~ ${b.EndDate}, 거래일 ${b.Days}일. 모든 숫자·차트·표가 이 기간으로 다시 계산됩니다.`;
    if (b.Days < 120) s += ' 기간이 짧으면 샤프 지수와 연환산 값이 크게 흔들리니 해석에 주의하세요.';
    el.textContent = s;
  });
})();
