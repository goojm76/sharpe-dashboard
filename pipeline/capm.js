// CAPM·요인 분석 표: period.js가 계산한 베타·알파 등에 ERP를 더해 요구수익률 k를 보여 준다.
(function () {
  const D = DATA, P = window.nqP, S = window.nq;
  const C = (window.nqC = { erp: D.erp, sort: { key: 'Alpha', dir: -1 }, q: '', sig: false });
  const f2 = d3.format('.2f'), pct = d3.format('+.1%'), pct0 = d3.format('.1%');
  const fmt = (v, f) => (v == null || !isFinite(v) ? '—' : f(v));

  const rf10 = () => D.rf10[P.to];
  const withK = (r) => {
    const adj = r.Beta == null ? null : (2 / 3) * r.Beta + 1 / 3;
    return { ...r, BetaAdj: adj, K: adj == null ? null : (rf10() + adj * C.erp) / 100 };
  };
  C.withK = withK;
  C.rf10 = rf10;
  // ERP 등 공통 가정이 바뀌면 다시 그릴 표 (2·3단계 스크립트가 여기에 이름을 더한다)
  C.deps = ['capmBody'];
  C.redrawAll = () => C.deps.forEach((n) => dash.draw(n));

  dash.draw('mktName', (el) => { el.textContent = D.marketName; });
  dash.draw('rf10', (el) => { const v = rf10(); el.textContent = v == null ? '—' : v.toFixed(2); });
  dash.draw('rf10Date', (el) => { el.textContent = `${D.dates[P.to]} 기준`; });

  dash.draw('capmBody', (el) => {
    const rows = (D.stats || []).map(withK);
    const k = C.sort.key, dir = C.sort.dir;
    const val = (r) => r[k];
    const list = rows
      .filter((r) => !C.q || r.Ticker.toLowerCase().includes(C.q) || String(r.Company).toLowerCase().includes(C.q))
      .filter((r) => !C.sig || (r.AlphaT != null && Math.abs(r.AlphaT) >= 2))
      .sort((a, b) => {
        const va = val(a), vb = val(b);
        if (typeof va === 'string') return va.localeCompare(vb) * dir;
        const na = va == null || !isFinite(va), nb = vb == null || !isFinite(vb);
        if (na || nb) return na - nb; // 값 없는 행은 항상 아래로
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
      td(r.Type === '지수' ? `${r.Company}` : r.Company, 'l co');
      td(r.Ticker, 'l');
      td(r.Beta == null ? '—' : `${f2(r.Beta)} ±${f2(r.BetaSE)}`);
      td(fmt(r.BetaAdj, f2));
      td(fmt(r.K, pct0));
      const weak = r.AlphaT == null || Math.abs(r.AlphaT) < 2;
      const aCls = r.Alpha == null ? '' : weak ? 'nq-weak' : r.Alpha >= 0 ? 'nq-pos' : 'nq-neg';
      td(fmt(r.Alpha, pct), aCls, weak ? '|t| < 2: 0과 통계적으로 구분되지 않음 (운일 수 있음)' : '');
      td(fmt(r.AlphaT, f2), weak ? 'nq-weak' : '');
      td(fmt(r.R2, f2));
      td(fmt(r.IdioVol, pct0));
      td(fmt(r.IR, f2), r.IR == null ? '' : weak ? 'nq-weak' : r.IR >= 0 ? 'nq-pos' : 'nq-neg');
      td(fmt(r.Sharpe, f2), r.Sharpe >= 0 ? 'nq-pos' : 'nq-neg');
      td(fmt(r.Mom, pct), r.Mom == null ? '' : r.Mom >= 0 ? 'nq-pos' : 'nq-neg', r.Mom == null ? '기간 마지막 날 기준 12개월 전 가격이 없음' : '');
      return tr;
    }));
  });

  // 리스너
  const erp = document.getElementById('nq-erp');
  if (erp) {
    erp.value = String(C.erp);
    erp.addEventListener('input', () => {
      const v = parseFloat(erp.value);
      if (isFinite(v) && v >= 0 && v <= 20) { C.erp = v; C.redrawAll(); }
    });
  }
  const q = document.getElementById('nq-csearch');
  if (q) q.addEventListener('input', () => { C.q = q.value.trim().toLowerCase(); dash.draw('capmBody'); });
  const sig = document.getElementById('nq-sig');
  if (sig) sig.addEventListener('change', () => { C.sig = sig.checked; dash.draw('capmBody'); });
  document.querySelectorAll('#capm-table th [data-csort]').forEach((b) => b.addEventListener('click', () => {
    const k = b.getAttribute('data-csort');
    if (C.sort.key === k) C.sort.dir *= -1; else C.sort = { key: k, dir: (k === 'Ticker' || k === 'Company') ? 1 : -1 };
    document.querySelectorAll('#capm-table th').forEach((th) => th.removeAttribute('aria-sort'));
    const th = b.closest('th');
    if (th) th.setAttribute('aria-sort', C.sort.dir > 0 ? 'ascending' : 'descending');
    dash.draw('capmBody');
  }));
  // 비교 종목이 바뀌면 이 표의 체크 표시도 함께 갱신
  const redraw = S.redraw;
  S.redraw = () => { redraw(); C.redrawAll(); };
})();
