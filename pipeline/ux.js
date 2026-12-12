// 사용 편의 기능: 종목 표 탭(성과·위험·가치·요인), 통합 검색, CSV 내려받기, 표 첫 열 고정,
// 열 이름 설명, 현재 화면 링크 복사, 처음 방문 안내, 가정 기본값 되돌리기, 상단 바 바로가기.
// 계산은 건드리지 않고 이미 있는 상태(window.nq·nqC·nqV·nqT)와 입력란을 그대로 쓴다.
(function () {
  const D = DATA, P = window.nqP, S = window.nq, C = window.nqC, V = window.nqV, T = window.nqT;
  const $ = (id) => document.getElementById(id);
  const PAGE = D.bench === '^NDX' ? 'nasdaq100' : 'kospi200';

  // ---- 종목 표 탭 ----
  const TABS = {
    all: { label: '성과', table: 'all-table', hint: '선택 기간의 수익률·변동성·샤프 지수·최대낙폭입니다.' },
    capm: { label: '위험·CAPM', table: 'capm-table', hint: '시장 대비 베타·알파와 요구수익률 k입니다. 흐린 알파는 운일 수 있습니다(|t| < 2).' },
    value: { label: '가치 평가', table: 'value-table', hint: '지금 주가가 정당화되려면 이익이 얼마나 자라야 하는지(필요 성장률)와 PVGO입니다.' },
    factor: { label: '요인·투자 비중', table: 'ff-table', hint: '3요인 k, 내재수익률 기준 알파, 비교 종목의 Treynor-Black 참고 비중입니다.' },
  };
  let tab = 'all';
  const tabBtns = [...document.querySelectorAll('#nq-tabs [data-tab]')];
  const showTab = (k, focus) => {
    if (!TABS[k]) return;
    tab = k;
    for (const key of Object.keys(TABS)) { const sec = $(key); if (sec) sec.hidden = key !== k; }
    tabBtns.forEach((b) => {
      const on = b.getAttribute('data-tab') === k;
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    const h = $('nq-tabhint'); if (h) h.textContent = TABS[k].hint;
  };
  tabBtns.forEach((b, i) => {
    b.addEventListener('click', () => showTab(b.getAttribute('data-tab')));
    b.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      showTab(tabBtns[(i + d + tabBtns.length) % tabBtns.length].getAttribute('data-tab'), true);
    });
  });

  // ---- 통합 검색: 네 표 모두에 같은 검색어 (성과 표는 템플릿의 리스너가 처리) ----
  const q = $('nq-search');
  if (q) q.addEventListener('input', () => {
    const v = q.value.trim().toLowerCase();
    C.q = v; if (V) V.q = v; if (T) T.q = v;
    ['capmBody', 'valueBody', 'tbFactorBody'].forEach((n) => dash.draw(n));
  });

  // ---- CSV 내려받기: 지금 보이는 탭의 표를 화면에 보이는 순서·검색 결과 그대로 ----
  const csvCell = (s) => { s = String(s).replace(/\s+/g, ' ').trim(); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csvBtn = $('nq-csv');
  if (csvBtn) csvBtn.addEventListener('click', () => {
    const t = $(TABS[tab].table);
    if (!t) return;
    const head = [...t.querySelectorAll('thead th')].map((th) => th.textContent);
    const skip = head[0].trim() === '비교' ? 1 : 0; // 체크 상자 열은 뺀다
    const lines = [head.slice(skip).map(csvCell).join(',')];
    t.querySelectorAll('tbody tr').forEach((tr) => lines.push([...tr.children].slice(skip).map((td) => csvCell(td.textContent)).join(',')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }); // BOM: 엑셀에서 한글이 깨지지 않게
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${PAGE}_${tab}_${D.dates[P.from]}_${D.dates[P.to]}.csv`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // ---- 넓은 표: 비교 상자 열과 종목명 열을 고정 (가로로 밀어도 무슨 종목인지 보이게) ----
  const css = [];
  for (const { table } of Object.values(TABS)) {
    const t = $(table);
    if (!t) continue;
    const ths = [...t.querySelectorAll('thead th')];
    const name = ths.findIndex((th) => th.querySelector('[data-sort="Company"],[data-csort="Company"],[data-vsort="Company"],[data-tsort="Company"]'));
    if (name < 0) continue;
    const sel = (n) => `#${table} tr > :nth-child(${n})`;
    css.push(`${sel(1)}{position:sticky;left:0;z-index:1;background:var(--color-panel);width:40px;min-width:40px;max-width:40px;box-sizing:border-box}`,
      `${sel(name + 1)}{position:sticky;left:40px;z-index:1;background:var(--color-panel);box-shadow:inset -1px 0 0 var(--color-border-line)}`,
      `#${table} thead tr > :nth-child(1), #${table} thead tr > :nth-child(${name + 1}){z-index:3}`,
      `#${table} tr.on > :nth-child(1), #${table} tr.on > :nth-child(${name + 1}){background:color-mix(in srgb, var(--color-fg) 6%, var(--color-panel))}`);
  }
  const st = document.createElement('style'); st.textContent = css.join('\n'); document.head.append(st);

  // ---- 열 이름에 마우스를 올리면 뜻 (용어 설명) ----
  const GLOSS = {
    Rank: '선택 기간 샤프 지수 순위 (지수 제외)', LastPrice: '기간 마지막 날 종가', PeriodReturn: '기간 첫날 대비 마지막 날 수익률',
    AnnVol: '일별 수익률 표준편차 × √252', Sharpe: '평균 일별 초과수익률 ÷ 표준편차 × √252. 위험 한 단위당 무위험 대비 초과수익',
    MDD: '기간 중 고점 대비 가장 큰 하락률', Days: '계산에 쓴 거래일 수',
    Beta: '시장이 1% 움직일 때 평균 몇 % 움직였는지. ± 뒤는 표준오차', BetaAdj: '⅔ × 베타 + ⅓. 베타가 길게 보면 1로 돌아가는 경향 반영',
    K: '요구수익률 = 10년 국채금리 + 조정베타 × ERP. 가치 평가의 할인율', Alpha: '시장으로 설명되지 않는 연환산 초과수익 (젠센 알파). |t| < 2면 흐리게',
    AlphaT: '알파 ÷ 표준오차. |t| ≥ 2면 0과 통계적으로 구분됨', R2: '수익률 변동 중 시장으로 설명되는 비율',
    IdioVol: '시장으로 설명되지 않는 연 변동성', IR: '알파 ÷ 고유변동성. 종목 고유 성과', Mom: '달력상 12개월 전 → 1개월 전 수익률',
    P0: '최신 종가', PE: '주가 ÷ 후행 EPS', FPE: '주가 ÷ 추정 EPS(컨센서스)', PB: '주가 ÷ 주당순자산', DY: '주당배당금 ÷ 주가',
    ROE: '자기자본이익률 (한국은 EPS ÷ BPS 근사)', Spread: 'ROE − k. 음수면 이익을 재투자할수록 가치가 줄어듦',
    PVGO: '1 − (E1 ÷ k) ÷ 주가. 주가 중 미래 성장 기대가 차지하는 몫', GImp: '지금 주가를 정당화하려면 고성장 기간 동안 이익이 매년 자라야 하는 비율',
    GCons: '추정 EPS ÷ 후행 EPS − 1', GSust: 'ROE × (1 − 배당성향). 이익 재투자만으로 낼 수 있는 성장률',
    EVEBITDA: '기업가치 ÷ EBITDA (미국만, 금융주 제외)', FFb: '3요인 회귀의 시장 베타', FFs: '양수면 소형주처럼 움직임',
    FFh: '양수면 가치주처럼, 음수면 성장주처럼 움직임', FFR2: '3요인으로 설명되는 수익률 변동 비율',
    KF: '10년 국채금리 + β × ERP + s × SMB 프리미엄 + h × HML 프리미엄', G: '내재수익률 계산에 쓴 성장률 (가정 설정 기준, 상한 적용)',
    R: '지금 주가에 사면 모형상 기대되는 연 수익률', AlphaC: '내재수익률 − CAPM k. 양수면 모형상 싸다는 뜻 (공짜 이익은 아님)', AlphaF: '내재수익률 − 3요인 k',
  };
  document.querySelectorAll('th [data-sort],th [data-csort],th [data-vsort],th [data-tsort]').forEach((b) => {
    const k = b.dataset.sort || b.dataset.csort || b.dataset.vsort || b.dataset.tsort;
    if (GLOSS[k]) { b.title = GLOSS[k]; b.classList.add('nq-hint'); }
  });

  // ---- 가정 기본값으로 ----
  const DEF = { 'nq-erp': D.erp, 'nq-vn': 5, 'nq-vgt': D.gT * 100, 'nq-smbp': D.prem.smb, 'nq-hmlp': D.prem.hml, 'nq-gsrc': 'cons', 'nq-gcap': 30 };
  const setField = (id, v) => {
    const el = $(id);
    if (!el || v == null || String(el.value) === String(v)) return;
    el.value = String(v);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input'));
  };
  const reset = $('nq-reset');
  if (reset) reset.addEventListener('click', () => Object.entries(DEF).forEach(([id, v]) => setField(id, v)));

  // ---- 지금 화면 링크 복사: 기간 + 탭 + 비교 종목 + 바꾼 가정 ----
  const SHORT = { 'nq-erp': 'erp', 'nq-vn': 'n', 'nq-vgt': 'gt', 'nq-smbp': 'smb', 'nq-hmlp': 'hml', 'nq-gsrc': 'gs', 'nq-gcap': 'gc' };
  const stateHash = () => {
    const per = P.key === 'custom' ? `${D.dates[P.from]}_${D.dates[P.to]}` : P.key;
    const parts = [per, `tab=${tab}`, `sel=${S.sel.map(encodeURIComponent).join(',')}`];
    for (const [id, k] of Object.entries(SHORT)) { const el = $(id); if (el && String(el.value) !== String(DEF[id])) parts.push(`${k}=${encodeURIComponent(el.value)}`); }
    return parts.join('&');
  };
  const share = $('nq-share');
  if (share) share.addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}#${stateHash()}`;
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch (e) { /* 아래 대체 */ }
    if (!ok) { window.prompt('이 주소를 복사하세요', url); return; }
    const old = share.textContent; share.textContent = '복사됨 ✓';
    setTimeout(() => { share.textContent = old; }, 1600);
  });

  // 공유 링크로 열었을 때: 기간은 period.js가 이미 적용, 나머지(탭·비교 종목·가정)를 여기서 적용
  const params = new URLSearchParams(decodeURIComponent(P.initHash || '').split('&').slice(1).join('&'));
  if (params.has('sel')) {
    const want = params.get('sel').split(',').filter((t) => D.px[t]).slice(0, S.max || 8);
    if (want.length) { S.sel.splice(0); want.forEach((t) => { S.sel.push(t); S.assign(t); }); }
  }
  for (const [id, k] of Object.entries(SHORT)) if (params.has(k)) setField(id, params.get(k));
  showTab(params.get('tab') in TABS ? params.get('tab') : 'all');
  if (params.has('sel')) S.redraw();

  // ---- 처음 방문 안내 (닫으면 이 브라우저에서는 다시 안 보임) ----
  const guide = $('nq-guide');
  let closed = false;
  try { closed = localStorage.getItem('nqGuideClosed') === '1'; } catch (e) { /* 저장 불가 브라우저 */ }
  if (guide) {
    guide.hidden = closed;
    const x = $('nq-guide-x');
    if (x) x.addEventListener('click', () => { guide.hidden = true; try { localStorage.setItem('nqGuideClosed', '1'); } catch (e) { /* 무시 */ } });
  }
  const help = $('nq-help-open');
  if (help) help.addEventListener('click', () => { if (guide) { guide.hidden = false; guide.scrollIntoView({ behavior: 'smooth', block: 'center' }); } });

  // ---- 상단 바 바로가기 (주소의 #은 기간 정보라 건드리지 않고 스크롤만) ----
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
    const el = $(b.getAttribute('data-go'));
    if (!el) return;
    if (el.tagName === 'DETAILS') el.open = true;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
})();
