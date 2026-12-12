// 3단계: 3요인 요구수익률, 내재수익률 기준 알파, Treynor-Black 참고 비중.
//   FF3 k = 10년 국채금리 + β_시장·ERP + s·SMB 프리미엄 + h·HML 프리미엄
//   내재수익률 r: 2단계 모형(value.js)에서 성장률 g를 주가와 무관하게 정하고(컨센서스 또는 ROE×b) 주가와 같아지는 할인율.
//     g를 주가에서 역산한 값으로 쓰면 r = k가 되어 알파가 항상 0이 되므로, 일부러 주가와 독립인 g를 쓴다.
//   알파 = r − k.  Treynor-Black: w_i ∝ α_i / σ²(e_i), 액티브 비중 w* = w0 / (1 + (1 − β_A)·w0), w0 = (α_A/σ²_A) / (ERP/σ²_M)
(function () {
  const D = DATA, P = window.nqP, C = window.nqC, S = window.nq, V = window.nqV;
  const T = (window.nqT = {
    smbP: D.prem.smb, hmlP: D.prem.hml, gsrc: 'cons', gcap: 0.3, asrc: 'capm', shrink: 1,
    sort: { key: 'AlphaC', dir: -1 }, q: '',
  });
  const f2 = d3.format('.2f'), pct = d3.format('.1%'), pctS = d3.format('+.1%'), pct0 = d3.format('.0%');
  const fmt = (v, f) => (v == null || !isFinite(v) ? '—' : f(v));

  T.rows = () => V.rows().map((r) => {
    const rf10 = C.rf10() / 100;
    const KF = r.FFb == null ? null : rf10 + (r.FFb * C.erp + r.FFs * T.smbP + r.FFh * T.hmlP) / 100;
    let g = T.gsrc === 'cons' ? r.GCons : r.GSust;
    const gClip = g != null && (g > T.gcap || g < -0.2);
    if (g != null) g = Math.min(T.gcap, Math.max(-0.2, g));
    let R = null, note = '';
    if (!(r.E1 > 0)) note = r.E1 == null ? '재무 자료 없음' : '이익 적자';
    else if (g == null) note = T.gsrc === 'cons' ? '추정 EPS 또는 후행 EPS가 없어 컨센서스 성장률을 구할 수 없음' : 'ROE·배당성향 자료 없음';
    else {
      R = V.root((x) => V.value(r.E1, g, x, r.ROE, V.N, V.gT) - r.P0, 0.005, 1, 0.0025);
      if (R == null) note = '내재수익률이 0.5% ~ 100% 범위 밖';
    }
    return {
      ...r, KF, G: g, GClip: gClip, R, RNote: note,
      AlphaC: R != null && r.K != null ? R - r.K : null,
      AlphaF: R != null && KF != null ? R - KF : null,
    };
  });

  dash.draw('ffInfo', (el) => {
    const m = D.ffMeta;
    if (!m) { el.textContent = '3요인 자료가 없습니다.'; return; }
    const b = (D.stats || []).find((r) => r.Ticker !== D.bench && r.FFn != null);
    el.textContent = `3요인 자료: ${m.source}, ${m.last}까지. SMB = ${m.smb}, HML = ${m.hml}.`
      + (b ? ` 선택 기간 중 요인 자료가 있는 거래일 ${b.FFn}일로 회귀했습니다.` : '')
      + (b && b.FFn < 60 ? ' 회귀에 쓴 날이 적어 3요인 베타가 불안정합니다.' : '');
  });

  dash.draw('tbFactorBody', (el) => {
    const k = T.sort.key, dir = T.sort.dir;
    const list = T.rows()
      .filter((r) => !T.q || r.Ticker.toLowerCase().includes(T.q) || String(r.Company).toLowerCase().includes(T.q))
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
      td(fmt(r.FFb, f2));
      td(fmt(r.FFs, f2));
      td(fmt(r.FFh, f2));
      td(fmt(r.FFR2, f2));
      td(fmt(r.K, pct));
      td(fmt(r.KF, pct));
      td(fmt(r.G, pctS), r.GClip ? 'nq-weak' : '', r.GClip ? `원래 값이 범위(−20% ~ ${pct0(T.gcap)}) 밖이라 잘라냄` : '');
      td(fmt(r.R, pct), r.R == null ? 'nq-weak' : '', r.R == null ? r.RNote : '');
      const cls = (a) => (a == null ? '' : a >= 0 ? 'nq-pos' : 'nq-neg');
      td(fmt(r.AlphaC, pctS), cls(r.AlphaC));
      td(fmt(r.AlphaF, pctS), cls(r.AlphaF));
      return tr;
    }));
  });

  // Treynor-Black: 비교 중인 종목으로 액티브 포트폴리오를 만든다
  const tb = () => {
    const all = T.rows();
    const by = Object.fromEntries(all.map((r) => [r.Ticker, r]));
    const used = [], skipped = [];
    for (const t of S.sel) {
      if (t === D.bench) continue;
      const r = by[t];
      if (!r) { skipped.push(`${t}(자료 없음)`); continue; }
      const a0 = T.asrc === 'capm' ? r.AlphaC : T.asrc === 'ff3' ? r.AlphaF : r.Alpha;
      if (a0 == null || r.IdioVol == null || r.Beta == null) { skipped.push(`${r.Company}(알파 계산 불가)`); continue; }
      const s2 = r.IdioVol * r.IdioVol;
      used.push({ ...r, a: a0 * T.shrink, s2, w0: (a0 * T.shrink) / s2 });
    }
    // 최적 위험자산 조합의 방향: 종목 h_i = α_i/σ²(e_i), 시장 노출(베타 합) = ERP/σ²_M.
    // λ = σ²_M/ERP로 나눠 "시장 베타를 1로 맞춘" 비중으로 보여 준다: 종목 x_i = λ·h_i, 시장 1 − Σx_iβ_i, 나머지는 현금(음수면 차입).
    // 교과서의 전액 투자 비중 w* = w0/(1 + (1 − β_A)w0)은 이 비중을 위험자산 합계(1 − 현금)로 나눈 것과 같다.
    // 그 합계가 0 이하이면 전액 투자로 맞출 수 없어(부호가 뒤집힘) 표시하지 않는다.
    const erp = C.erp / 100, sM = P.mktVol;
    if (!used.length || !(sM > 0) || !(erp > 0)) return { used, skipped, ok: false };
    const lam = (sM * sM) / erp;
    used.forEach((x) => { x.wB = lam * x.w0; });
    const xS = used.reduce((s, x) => s + x.wB, 0);
    const xM = 1 - used.reduce((s, x) => s + x.wB * x.Beta, 0);
    const cash = 1 - xM - xS;
    const risky = xM + xS;
    const full = risky > 1e-6;
    used.forEach((x) => { x.wT = full ? x.wB / risky : null; });
    const ir2 = used.reduce((s, x) => s + (x.a * x.a) / x.s2, 0); // 최적 액티브 포트폴리오의 정보비율²
    const shM = erp / sM;
    return { used, skipped, ok: true, xS, xM, cash, full, wA: full ? xS / risky : null, sM, shM, ir: Math.sqrt(ir2), shP: Math.sqrt(shM * shM + ir2) };
  };

  dash.draw('tbBody', (el) => {
    const o = tb();
    el.replaceChildren(...o.used.map((x) => {
      const tr = document.createElement('tr');
      const td = (txt, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; c.textContent = txt; tr.append(c); return c; };
      td(x.Company, 'l co'); td(x.Ticker, 'l');
      td(fmt(x.a, pctS), x.a >= 0 ? 'nq-pos' : 'nq-neg');
      td(fmt(x.IdioVol, pct)); td(fmt(x.Beta, f2));
      td(fmt(x.w0, f2));
      td(o.ok ? pct(x.wB) : '—', o.ok && Math.abs(x.wB) > 0.25 ? 'nq-neg' : '');
      td(o.ok && o.full ? pct(x.wT) : '—');
      return tr;
    }));
  });
  dash.draw('tbSummary', (el) => {
    const o = tb();
    const lines = [];
    if (!o.used.length) lines.push('비교 종목에 알파를 계산할 수 있는 종목이 없습니다. 위 표에서 체크해 추가하세요.');
    else if (!o.ok) lines.push('시장 변동성이나 ERP가 0이어서 비중을 정할 수 없습니다.');
    else {
      lines.push(`시장 베타를 1로 맞출 때: 비교 종목 합계 ${pct(o.xS)}, 시장(${D.marketName}) ${pct(o.xM)}, 현금 ${pct(o.cash)}${o.cash < 0 ? ' (음수 = 차입)' : ''}. 시장 변동성은 선택 기간 기준 ${pct(o.sM)}, 기대 초과수익은 ERP ${C.erp}%로 둡니다.`);
      lines.push(o.full
        ? `현금 없이 전액 투자로 맞추면(교과서 Treynor-Black): 비교 종목 합계 ${pct(o.wA)}, 시장 ${pct(1 - o.wA)}.`
        : '위험자산 합계가 0 이하라 현금 없이 전액 투자로는 맞출 수 없습니다(교과서 공식의 분모가 음수가 되는 경우).');
      lines.push(`액티브 부분의 정보비율 ${f2(o.ir)} (= √Σ(알파² ÷ 고유분산)).`);
      lines.push(`샤프 지수(기대값): 시장만 ${f2(o.shM)} → 최적 조합 ${f2(o.shP)}. 이 개선은 알파가 정말 있을 때의 이야기입니다.`);
      if (o.xM < 0 || o.used.some((x) => x.wB < 0) || o.xS > 1) lines.push('공매도(음수 비중)나 100%가 넘는 비중이 있습니다. 알파 추정치를 그대로 믿으면 이렇게 극단적인 비중이 나옵니다. 알파 반영 비율을 낮춰 보세요.');
      else if (o.used.some((x) => x.wB > 0.25)) lines.push('한 종목 비중이 25%를 넘습니다(빨간색). 알파가 틀리면 손실이 그 종목에 몰립니다.');
    }
    if (o.skipped.length) lines.push(`제외: ${o.skipped.join(', ')}.`);
    el.replaceChildren(...lines.map((s) => { const p = document.createElement('p'); p.className = 'nq-note'; p.textContent = s; return p; }));
  });

  // 리스너
  const bindNum = (id, get, set, lo, hi) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = String(get());
    el.addEventListener('input', () => { const v = parseFloat(el.value); if (isFinite(v) && v >= lo && v <= hi) { set(v); C.redrawAll(); } });
  };
  bindNum('nq-smbp', () => T.smbP, (v) => { T.smbP = v; }, -10, 10);
  bindNum('nq-hmlp', () => T.hmlP, (v) => { T.hmlP = v; }, -10, 10);
  bindNum('nq-gcap', () => T.gcap * 100, (v) => { T.gcap = v / 100; }, 0, 100);
  const bindSel = (id, key, conv) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = String(T[key]);
    el.addEventListener('change', () => { T[key] = conv(el.value); C.redrawAll(); });
  };
  bindSel('nq-gsrc', 'gsrc', String);
  bindSel('nq-asrc', 'asrc', String);
  bindSel('nq-shrink', 'shrink', Number);
  const q = document.getElementById('nq-tsearch');
  if (q) q.addEventListener('input', () => { T.q = q.value.trim().toLowerCase(); dash.draw('tbFactorBody'); });
  document.querySelectorAll('#ff-table th [data-tsort]').forEach((b) => b.addEventListener('click', () => {
    const k = b.getAttribute('data-tsort');
    if (T.sort.key === k) T.sort.dir *= -1; else T.sort = { key: k, dir: (k === 'Ticker' || k === 'Company') ? 1 : -1 };
    document.querySelectorAll('#ff-table th').forEach((th) => th.removeAttribute('aria-sort'));
    const th = b.closest('th');
    if (th) th.setAttribute('aria-sort', T.sort.dir > 0 ? 'ascending' : 'descending');
    dash.draw('tbFactorBody');
  }));
  C.deps.push('tbFactorBody', 'tbBody', 'tbSummary');
})();
