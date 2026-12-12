// 2단계: 재무 지표와 "지금 주가에 들어 있는 기대" (역산 성장률, PVGO).
// 가치 모형(2단계 이익 모형):
//   1~N년: 이익 E_t = E1·(1+g)^(t−1). 그해 재투자가 다음 해 성장을 만든다고 보아,
//          1~(N−1)년에는 g ÷ ROE를 재투자하고 N년에는 영구성장률만큼(gT ÷ ROE)만 재투자한다. 나머지를 주주에게 돌려준다.
//          배당성향은 0~100%로 제한한다(이익보다 많이 돌려주거나 증자로 성장하는 경우는 다루지 않음).
//   N년 뒤: 초과이익이 사라져(ROE = 할인율) 가치 = E_(N+1) ÷ 할인율, E_(N+1) = E_N·(1+gT).
//   g = 0이고 gT = 0이면 가치 = E1 ÷ k로, PVGO의 "성장 없는 가치"와 같다.
(function () {
  const D = DATA, P = window.nqP, C = window.nqC, S = window.nq;
  const V = (window.nqV = { N: 5, gT: D.gT, sort: { key: 'PVGO', dir: -1 }, q: '' });
  const FUND = (D.fund && D.fund.rows) || {};
  const f2 = d3.format('.2f'), f1 = d3.format('.1f'), pct = d3.format('.1%'), pctS = d3.format('+.1%');
  const fmt = (v, f) => (v == null || !isFinite(v) ? '—' : f(v));
  const cur = D.bench === '^NDX' ? d3.format('$,.2f') : (v) => d3.format(',.0f')(v) + '원';

  V.price = (t) => { const a = D.px[t]; for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return a[i]; return null; };
  V.fund = (t) => FUND[t] || null;

  // 2단계 모형 가치. r = 할인율, roe = 재투자 수익률 (없으면 할인율로 두어 성장이 가치에 영향을 주지 않게 한다)
  V.value = (E1, g, r, roe, N, gT) => {
    const R = roe != null && roe > 0 ? roe : r;
    const clamp = (x) => Math.min(1, Math.max(0, x));
    const pay = clamp(1 - g / R), payN = clamp(1 - gT / R); // N년 재투자는 N+1년 성장(gT)을 만든다
    let v = 0, E = E1, d = 1;
    for (let t = 1; t <= N; t++) { d *= 1 + r; v += (E * (t < N ? pay : payN)) / d; if (t < N) E *= 1 + g; }
    return v + (E * (1 + gT)) / r / d;
  };
  // f(x) = 0의 해를 격자에서 처음 부호가 바뀌는 구간을 찾아 이분법으로 구한다. 없으면 null.
  V.root = (f, lo, hi, step) => {
    let a = lo, fa = f(a);
    if (fa === 0) return a;
    for (let b = lo + step; b <= hi + 1e-12; b += step) {
      const fb = f(b);
      if (fa * fb <= 0) {
        let x = a, y = b, fx = fa;
        for (let k = 0; k < 60; k++) { const m = (x + y) / 2, fm = f(m); if (fx * fm <= 0) y = m; else { x = m; fx = fm; } }
        return (x + y) / 2;
      }
      a = b; fa = fb;
    }
    return null;
  };
  V.G_LO = -0.5; V.G_HI = 3;

  // 종목별 가치 지표. k는 CAPM 표와 같은 값(선택 기간 베타, 기간 말 10년 금리, ERP).
  V.rows = () => (D.stats || []).filter((r) => r.Ticker !== D.bench).map((r) => {
    const f = V.fund(r.Ticker) || {};
    const p0 = V.price(r.Ticker);
    const { K } = C.withK(r);
    const e0 = f.e0, e1src = f.e1 != null ? 'cons' : f.e0 != null ? 'trail' : null;
    const e1 = f.e1 != null ? f.e1 : f.e0;
    const payout = f.payout != null ? Math.min(1, Math.max(0, f.payout)) : (f.dps != null && e0 > 0 ? Math.min(1, f.dps / e0) : null);
    const roe = f.roe;
    const o = {
      ...r, K, P0: p0, E0: e0, E1: e1, E1src: e1src, ROE: roe, Payout: payout,
      PE: e0 > 0 ? p0 / e0 : null, FPE: e1 > 0 ? p0 / e1 : null,
      PB: f.bps > 0 ? p0 / f.bps : null, DY: f.dps != null ? f.dps / p0 : null,
      EVEBITDA: f.evEbitda, Cap: f.cap,
      Spread: roe != null && K != null ? roe - K : null,
      GCons: e0 > 0 && e1 != null && f.e1 != null ? e1 / e0 - 1 : null,
      GSust: roe != null && payout != null ? roe * (1 - payout) : null,
      PVGO: null, GImp: null, GImpNote: '',
    };
    if (!(e1 > 0)) { o.GImpNote = e1 == null ? '재무 자료 없음' : '이익 적자: 이익 기준 역산 불가'; return o; }
    if (K == null || !(K > V.gT)) { o.GImpNote = '할인율 계산 불가'; return o; }
    o.PVGO = 1 - e1 / K / p0;
    const g = V.root((x) => V.value(e1, x, K, roe, V.N, V.gT) - p0, V.G_LO, V.G_HI, 0.005);
    if (g != null && roe != null && roe > 0 && roe < K && g > 0) o.GImpNote = 'ROE < k: 성장할수록 가치가 줄어 이 주가를 성장으로 설명할 수 없음';
    else if (g != null) o.GImp = g;
    else if (roe == null || roe <= 0) o.GImpNote = 'ROE 자료가 없거나 음수: 성장이 가치를 바꾸지 않는 가정이라 역산 불가';
    else if (roe < K) o.GImpNote = 'ROE < k: 성장할수록 가치가 줄어 이 주가를 성장으로 설명할 수 없음';
    else o.GImpNote = `−50% ~ 300% 범위 밖`;
    return o;
  });

  // 시장 전체(구성종목 합산, 시가총액 가중)
  dash.draw('valueMkt', (el) => {
    let cap = 0, e0 = 0, e1 = 0, dv = 0, n = 0;
    for (const t of Object.keys(FUND)) {
      const f = FUND[t], p0 = V.price(t);
      if (!f || !(f.cap > 0) || !p0 || f.e0 == null) continue;
      const sh = f.cap / p0; n++;
      cap += f.cap; e0 += sh * f.e0; e1 += sh * (f.e1 != null ? f.e1 : f.e0); dv += sh * (f.dps || 0);
    }
    if (!cap) { el.textContent = '재무 자료가 없습니다.'; return; }
    const ey = e1 / cap, rf10 = D.rf10[D.rf10.length - 1];
    el.textContent = `구성종목 ${n}개 합산(시가총액 가중): PER 후행 ${f1(cap / e0)}배 · 선행 ${f1(cap / e1)}배 · 배당수익률 ${pct(dv / cap)} · `
      + `선행 이익수익률 ${pct(ey)} − 10년 국채 ${rf10.toFixed(2)}% = ${pctS(ey - rf10 / 100)}p. `
      + '이익수익률이 국채금리보다 많이 높을수록 주식이 채권보다 상대적으로 싸다는 뜻입니다(인플레이션·성장 차이는 무시한 거친 비교).';
  });
  dash.draw('fundAsOf', (el) => { el.textContent = D.fund ? `${D.fund.source}, ${D.fund.asof} 기준` : '없음'; });

  dash.draw('valueBody', (el) => {
    const k = V.sort.key, dir = V.sort.dir;
    const list = V.rows()
      .filter((r) => !V.q || r.Ticker.toLowerCase().includes(V.q) || String(r.Company).toLowerCase().includes(V.q))
      .sort((a, b) => {
        const va = a[k], vb = b[k];
        if (typeof va === 'string' || typeof vb === 'string') return String(va).localeCompare(String(vb)) * dir;
        const na = va == null || !isFinite(va), nb = vb == null || !isFinite(vb);
        if (na || nb) return na - nb;
        return (va - vb) * dir;
      });
    const on = new Set(S.sel);
    el.replaceChildren(...list.map((r) => {
      const tr = document.createElement('tr');
      if (on.has(r.Ticker)) tr.className = 'on';
      const td = (txt, cls, title) => { const c = document.createElement('td'); if (cls) c.className = cls; if (title) c.title = title; c.textContent = txt; tr.append(c); return c; };
      const c0 = td('', 'l');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = on.has(r.Ticker);
      cb.setAttribute('aria-label', `${r.Company} 비교`);
      cb.addEventListener('change', () => S.toggle(r.Ticker));
      c0.append(cb);
      td(r.Company, 'l co');
      td(r.Ticker, 'l');
      td(fmt(r.P0, cur));
      td(r.E0 != null && r.E0 <= 0 ? '적자' : fmt(r.PE, f1));
      td(r.E1 != null && r.E1 <= 0 ? '적자' : fmt(r.FPE, f1), r.E1src === 'trail' ? 'nq-weak' : '', r.E1src === 'trail' ? '추정 EPS가 없어 후행 EPS로 계산' : '');
      td(fmt(r.PB, f2));
      td(fmt(r.DY, pct));
      td(fmt(r.ROE, pct));
      td(fmt(r.K, pct));
      td(fmt(r.Spread, pctS), r.Spread == null ? '' : r.Spread >= 0 ? 'nq-pos' : 'nq-neg',
        r.Spread != null && r.Spread < 0 ? 'ROE가 요구수익률보다 낮음: 이익을 재투자할수록 가치가 줄어듦' : '');
      td(fmt(r.PVGO, pct), '', r.PVGO == null ? r.GImpNote : `성장 없는 가치 E1÷k = ${cur(r.E1 / r.K)}`);
      td(r.GImp == null ? '—' : pctS(r.GImp), r.GImp == null ? 'nq-weak' : '', r.GImp == null ? r.GImpNote : `이 주가가 정당화되려면 ${V.N}년간 이익이 연 ${pctS(r.GImp)} 성장해야 함`);
      td(fmt(r.GCons, pctS));
      td(fmt(r.GSust, pct));
      td(fmt(r.EVEBITDA, f1));
      return tr;
    }));
  });

  // 리스너
  const nIn = document.getElementById('nq-vn'), gIn = document.getElementById('nq-vgt');
  if (nIn) { nIn.value = String(V.N); nIn.addEventListener('input', () => { const v = parseInt(nIn.value, 10); if (v >= 1 && v <= 20) { V.N = v; C.redrawAll(); } }); }
  if (gIn) {
    gIn.value = String(V.gT * 100);
    gIn.addEventListener('input', () => { const v = parseFloat(gIn.value); if (isFinite(v) && v >= -2 && v <= 6) { V.gT = v / 100; C.redrawAll(); } });
  }
  const q = document.getElementById('nq-vsearch');
  if (q) q.addEventListener('input', () => { V.q = q.value.trim().toLowerCase(); dash.draw('valueBody'); });
  document.querySelectorAll('#value-table th [data-vsort]').forEach((b) => b.addEventListener('click', () => {
    const k = b.getAttribute('data-vsort');
    if (V.sort.key === k) V.sort.dir *= -1; else V.sort = { key: k, dir: (k === 'Ticker' || k === 'Company') ? 1 : -1 };
    document.querySelectorAll('#value-table th').forEach((th) => th.removeAttribute('aria-sort'));
    const th = b.closest('th');
    if (th) th.setAttribute('aria-sort', V.sort.dir > 0 ? 'ascending' : 'descending');
    dash.draw('valueBody');
  }));
  C.deps.push('valueBody');
})();
