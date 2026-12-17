/* ==========================================================================
   수령플랜 PensionTiming — app.js
   입력·표시·공유·결과 이미지
   ========================================================================== */
(function () {
  'use strict';

  var E = (typeof PensionTiming !== 'undefined') ? PensionTiming
    : (typeof window !== 'undefined' ? window.PensionTiming : null);
  if (!E) return;

  var FIELDS = ['birth-year', 'base', 'dep', 'early-years', 'early-months',
    'defer-years', 'defer-months', 'defer-ratio', 'life-age', 'inflation', 'discount',
    'income', 'other-income', 'property-tax', 'insured10', 'married'];

  function $(id) { return document.getElementById(id); }
  function val(id) { var el = $(id); return el ? (el.value || '') : ''; }
  function checked(id) { var el = $(id); return el ? !!el.checked : false; }
  function setText(id, s) { var el = $(id); if (el) el.textContent = s; }
  function setHTML(id, s) { var el = $(id); if (el) el.innerHTML = s; }
  function setClass(id, cls) { var el = $(id); if (el) el.className = cls; }
  function show(id, on) { var el = $(id); if (el) el.hidden = !on; }

  function comma(v) {
    var s = String(Math.round(Math.abs(Number(v) || 0)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function won(v) { return comma(v) + '원'; }
  function signed(v) {
    var n = Math.round(Number(v) || 0);
    if (n === 0) return '0원';
    return (n > 0 ? '+' : '−') + comma(Math.abs(n)) + '원';
  }
  function num(id) {
    var raw = String(val(id)).replace(/[^0-9]/g, '');
    return raw ? parseInt(raw, 10) : 0;
  }
  function pct(v) { return (Math.round(v * 1000) / 10) + '%'; }

  /* 마지막 글자의 받침 유무로 목적격 조사 선택 */
  function josa(word) {
    var s = String(word || '');
    if (!s) return '';
    var code = s.charCodeAt(s.length - 1);
    if (code < 0xAC00 || code > 0xD7A3) return s + '을';
    return s + ((code - 0xAC00) % 28 === 0 ? '를' : '을');
  }

  /* ── 입력 ─────────────────────────────────────────────────────── */
  function readInput() {
    var earlyM = (parseInt(val('early-years'), 10) || 0) * 12 + (parseInt(val('early-months'), 10) || 0);
    var deferM = (parseInt(val('defer-years'), 10) || 0) * 12 + (parseInt(val('defer-months'), 10) || 0);
    return {
      birthYear: num('birth-year') || 1969,
      base: num('base'),
      dep: num('dep'),
      earlyMonths: earlyM,
      deferMonths: deferM,
      deferRatio: parseInt(val('defer-ratio'), 10) || 100,
      lifeAge: parseInt(val('life-age'), 10) || 85,
      inflation: parseFloat(val('inflation')) || 0,
      discount: parseFloat(val('discount')) || 0,
      income: num('income'),
      otherIncome: num('other-income'),
      propertyTax: num('property-tax') * 10000,
      insured10: checked('insured10'),
      married: checked('married')
    };
  }

  /* ── 공유 링크 ─────────────────────────────────────────────────── */
  var PARAM = {
    'birth-year': 'by', base: 'b', dep: 'd', 'early-years': 'ey', 'early-months': 'em',
    'defer-years': 'dy', 'defer-months': 'dm', 'defer-ratio': 'dr', 'life-age': 'la',
    inflation: 'inf', discount: 'dis', income: 'inc', 'other-income': 'oi',
    'property-tax': 'pt', insured10: 'i10', married: 'mr'
  };
  function readField(k) {
    var el = $(k);
    if (!el) return '';
    if (el.type === 'checkbox') return el.checked ? '1' : '0';
    return el.value || '';
  }
  function buildQuery() {
    var parts = [];
    for (var k in PARAM) {
      var v = readField(k);
      if (v === '' || v == null) continue;
      parts.push(PARAM[k] + '=' + encodeURIComponent(v));
    }
    return parts.join('&');
  }
  function restoreFromUrl() {
    if (typeof location === 'undefined' || !location.search) return;
    var q = location.search.replace(/^\?/, '');
    if (!q) return;
    var map = {};
    q.split('&').forEach(function (kv) {
      var p = kv.split('=');
      map[p[0]] = decodeURIComponent(p[1] || '');
    });
    for (var k in PARAM) {
      if (map[PARAM[k]] === undefined) continue;
      var el = $(k);
      if (!el) continue;
      if (el.type === 'checkbox') el.checked = map[PARAM[k]] === '1';
      else el.value = map[PARAM[k]];
    }
  }
  function syncUrl() {
    if (typeof history === 'undefined' || !history.replaceState) return;
    try { history.replaceState(null, '', location.pathname + '?' + buildQuery()); } catch (e) { /* 무시 */ }
  }

  /* ── 경고 ─────────────────────────────────────────────────────── */
  function renderWarnings(r, input) {
    var out = [];
    if (!input.insured10) {
      out.push('<div class="warn high"><b>가입기간 10년 미만 — 노령연금·조기노령연금 수급 요건 미충족</b><p>' +
        '국민연금 노령연금은 가입기간 10년(120개월) 이상이어야 합니다(법 제61조). 10년이 안 되면 반환일시금 또는 연장가입·임의계속가입을 먼저 검토해야 하므로, 아래 금액은 참고값입니다.</p></div>');
    }
    if (r.flags.earlyStopped) {
      out.push('<div class="warn high"><b>지금 소득으로는 조기 수령을 받을 수 없습니다 — 전액 지급 정지</b><p>' +
        '월평균소득금액 ' + won(input.income) + '이 2026년 A값 <b>' + won(r.aValue) + '원</b>을 넘습니다. 조기노령연금은 소득이 없는 것을 전제로 하므로 감액이 아니라 <b>청구 자체가 되지 않거나 수급 중 지급이 정지</b>됩니다. 소득이 A값 이하로 내려간 뒤 신고하면 재개됩니다.</p></div>');
    } else if (r.flags.workDeducted) {
      out.push('<div class="warn"><b>정상 개시 후 5년은 소득에 따라 감액됩니다</b><p>' +
        '월평균소득금액 ' + won(input.income) + '은 <b>A값+200만원(' + won(5193511) + '원)</b> 이상이라 월 <b>' +
        won(r.work.deduction) + '</b>이 감액됩니다' + (r.work.capped ? ' (한도 적용)' : '') + '. 감액되는 달에는 부양가족연금도 지급되지 않습니다.</p></div>');
    }
    if (input.lifeAge <= r.normalAge) {
      out.push('<div class="warn"><b>기대수명이 수급개시연령보다 짧습니다</b><p>기대수명을 ' + input.lifeAge + '세로 두면 정상·연기 수령 기간이 거의 없습니다. 슬라이더를 올려 다시 확인해 보세요.</p></div>');
    }
    if (input.base === 0) {
      out.push('<div class="warn low"><b>예상 연금액이 0원입니다</b><p>국민연금공단의 예상 월액을 넣으면 실제 금액으로 계산합니다.</p></div>');
    }
    if (input.discount > 0) {
      out.push('<div class="warn low"><b>현재가치 기준으로 비교하고 있습니다 (할인 ' + input.discount + '%)</b><p>' +
        '먼저 받은 돈을 연 ' + input.discount + '%로 굴렸을 때와 같은 기준입니다. 할인을 넣으면 연기 수령이 유리해지는 시점이 늦어지고, 표의 총액도 현재가치로 바뀝니다.</p></div>');
    }
    out.push('<div class="warn low"><b>부양가족연금은 감액·가산 대상이 아닙니다</b><p>' +
      '조기 수령은 (노령연금액 − 부양가족연금)에만 지급률을 적용하고 부양가족연금은 전액 더하며(법 제61조제2항), ' +
      '연기 가산도 부양가족연금을 뺀 금액에만 붙습니다(법 제62조제2항). 그래서 부양가족연금이 클수록 조기·연기의 차이는 작아집니다.</p></div>');
    setHTML('warn-list', out.join(''));
  }

  /* ── 렌더 ─────────────────────────────────────────────────────── */
  function render() {
    var input = readInput();
    var r = E.compute(input);

    setText('input-asof', r.year + '년 기준 · A값 ' + comma(r.aValue) + '원');
    setText('result-asof', '기대수명 ' + r.lifeAge + '세 기준');
    setText('compare-asof', '기대수명 ' + r.lifeAge + '세 · ' + (r.discount > 0 ? '현재가치' : '명목 합계'));
    setText('be-asof', r.discount > 0 ? '현재가치(할인 ' + r.discount + '%) 기준' : '명목 합계 기준');
    setText('be-life', String(r.lifeAge));
    setText('life-age-label', r.lifeAge + '세');
    setText('work-asof', r.year + '년 A값 ' + comma(r.aValue) + '원');

    /* 입력 힌트 */
    setText('hint-age', '정상 수령 ' + r.normalAge + '세 · 조기 ' + r.earlyStartAge + '세부터 · 연기는 ' + r.deferEndAge + '세까지');
    setText('hint-early', r.earlyStartAge + '세부터 시작 · 지급률 ' + pct(r.early.rate) + ' (감액 ' + pct(r.early.cutRate) + ')');
    setText('hint-ratio', r.defer.ratioPercent + '% 연기 · 연기하지 않은 ' + (100 - r.defer.ratioPercent) + '%는 정상 개시부터 지급');
    setText('hint-defer', ageText(r.normalAge * 12 + r.defer.monthsDefer) + '부터 재개 · 가산 ' + pct(r.defer.bonus));

    /* KPI */
    setText('kpi-normal', won(r.normal.monthly));
    setText('kpi-normal-foot', r.normalAge + '세부터 · 지급률 100%' + (r.dep ? ' (부양가족연금 포함)' : ''));
    setText('kpi-early', won(r.early.monthly));
    setText('kpi-early-foot', r.early.monthsEarly > 0
      ? ageText(r.normalAge * 12 - r.early.monthsEarly) + '부터 · ' + pct(r.early.rate) + ' 지급'
      : '조기 수령 선택 안 함');
    setText('kpi-defer', won(r.defer.monthly));
    setText('kpi-defer-foot', r.defer.monthsDefer > 0
      ? r.defer.monthsDefer + '개월 연기 · 가산 ' + pct(r.defer.bonus)
      : '연기 선택 안 함');

    /* 요약 */
    var best = bestScenario(r);
    setText('rec-tag', '기대수명 ' + r.lifeAge + '세 기준');
    var chosen = { early: r.early.monthsEarly > 0, defer: r.defer.monthsDefer > 0 };
    if (best.key === 'normal') {
      setText('rec-title', '정상 수령(' + r.normalAge + '세)이 가장 많습니다');
    } else if (best.key === 'defer') {
      setText('rec-title', '연기 수령(' + r.defer.monthsDefer + '개월)이 가장 많습니다');
    } else {
      setText('rec-title', '조기 수령(' + r.early.monthsEarly + '개월 앞당김)이 가장 많습니다');
    }
    var parts = [];
    parts.push('월 ' + won(r.early.monthly) + ' / ' + won(r.normal.monthly) + ' / ' + won(r.defer.monthly) + ' (조기·정상·연기)');
    parts.push('기대수명까지 ' + won(best.value) + ' · 정상 대비 ' + signed(best.value - r.totals.normal.pv));
    setText('rec-text', parts.join(' · '));
    var beTxt = [];
    if (r.flags.earlyStopped) {
      beTxt.push('현재 소득으로는 조기 수령 지급 정지');
    } else if (r.breakEven.early) {
      beTxt.push('정상이 조기를 따라잡는 나이 ' + r.breakEven.early.label);
    }
    if (r.breakEven.defer && r.defer.monthsDefer > 0) beTxt.push('연기가 정상을 앞서는 나이 ' + r.breakEven.defer.label);
    setText('rec-foot', beTxt.length ? beTxt.join(' · ') : '조기·연기를 선택하면 손익분기 나이가 표시됩니다.');

    /* 손익분기 KPI */
    if (r.breakEven.defer && r.defer.monthsDefer > 0) {
      setText('kpi-breakeven', r.breakEven.defer.label);
      setText('kpi-breakeven-foot', '연기가 정상을 앞서는 나이');
    } else if (r.breakEven.early && r.early.monthsEarly > 0) {
      setText('kpi-breakeven', r.breakEven.early.label);
      setText('kpi-breakeven-foot', '정상이 조기를 따라잡는 나이');
    } else {
      setText('kpi-breakeven', '—');
      setText('kpi-breakeven-foot', '조기·연기를 고르면 계산됩니다');
    }

    /* 비교 표 */
    var usePV = r.discount > 0;
    setText('cmp-total-head', usePV ? '총액(현재가치)' : '총 수령액(명목)');
    setText('cmp-diff-head', '정상 대비');
    fillRow('early', r, usePV, r.early.monthsEarly > 0);
    fillRow('normal', r, usePV, true);
    fillRow('defer', r, usePV, r.defer.monthsDefer > 0);
    setText('compare-note', '받는 개월은 기대수명 ' + r.lifeAge + '세까지 실제로 지급되는 달 수입니다. ' +
      '조기 수령은 ' + (r.normalAge - 5) + '~' + (r.normalAge - 1) + '세 사이에 시작하고, 연기는 ' + r.normalAge + '~' +
      r.deferEndAge + '세 사이에 미룰 수 있습니다. ' + (usePV
        ? '총액은 정상 개시연령 시점의 현재가치(할인 ' + r.discount + '% 반영)입니다.'
        : '총액은 물가연동 ' + (Math.round(r.inflation * 1000) / 10) + '%를 반영한 명목 합계입니다.'));

    /* 손익분기 카드 */
    renderBreakEven(r);

    /* 소득 */
    renderWork(r, input);

    /* 건보 */
    renderHealth(r, input);

    /* 법령 표 */
    setText('law-mine', r.birthBand + ' 출생 → 정상 ' + r.normalAge + '세 · 조기 ' + r.earlyStartAge + '세 · 연기 ' + r.normalAge + '~' + r.deferEndAge + '세');
    ['age-1952', 'age-1956', 'age-1960', 'age-1964', 'age-1968', 'age-1969'].forEach(function (id) { setClass(id, ''); });
    var bandId = r.birthYear <= 1952 ? 'age-1952' : r.birthYear <= 1956 ? 'age-1956'
      : r.birthYear <= 1960 ? 'age-1960' : r.birthYear <= 1964 ? 'age-1964'
        : r.birthYear <= 1968 ? 'age-1968' : 'age-1969';
    setClass(bandId, 'on');

    renderWarnings(r, input);
    syncUrl();
    window.__last = r;
    return r;
  }

  function fillRow(key, r, usePV, active) {
    var t = r.totals[key];
    var total = usePV ? t.pv : t.nominal;
    var normalTotal = usePV ? r.totals.normal.pv : r.totals.normal.nominal;
    var label = key === 'early' ? 'early' : key === 'normal' ? 'normal' : 'defer';
    var startM = key === 'early' ? r.normalAge * 12 - r.early.monthsEarly : r.normalAge * 12;
    var startTxt;
    if (key === 'early') {
      startTxt = active ? ageText(startM) + ' (' + r.early.monthsEarly + '개월 앞당김)' : '선택 안 함';
    } else if (key === 'defer') {
      startTxt = r.defer.monthsDefer > 0
        ? ageText(startM) + '에 ' + r.defer.monthsDefer + '개월 연기'
        : ageText(startM);
    } else {
      startTxt = ageText(startM);
    }
    setText('cmp-' + label + '-start', startTxt);
    setText('cmp-' + label + '-monthly', active || key === 'normal' ? won(key === 'early' ? r.early.monthly : key === 'normal' ? r.normal.monthly : r.defer.monthly) : '—');
    var months = r.sim[label].paidMonths;
    setText('cmp-' + label + '-months', (active || key === 'normal') ? months + '개월' : '—');
    setText('cmp-' + label + '-total', (active || key === 'normal') ? won(total) : '—');
    if (key === 'normal') {
      setText('cmp-normal-diff', '기준');
    } else {
      setText('cmp-' + label + '-diff', (active ? signed(total - normalTotal) : '—'));
    }
  }

  function ageText(months) {
    return E.ageLabel(months);
  }

  function bestScenario(r) {
    var list = [{ key: 'normal', value: r.totals.normal.pv }, { key: 'defer', value: r.totals.defer.pv }];
    if (r.early.monthsEarly > 0 && r.insured10 && !r.flags.earlyStopped) {
      list.push({ key: 'early', value: r.totals.early.pv });
    }
    var bestRow = list[0];
    list.forEach(function (x) { if (x.value > bestRow.value + 0.5) bestRow = x; });
    return bestRow;
  }

  function renderBreakEven(r) {
    /* 조기 */
    if (r.early.monthsEarly === 0) {
      setText('be-early-status', '조기 미선택');
      setClass('be-early-status', 'v-status');
      setText('be-early-age', '—');
      setText('be-early-gap', '—');
      setText('be-early-total', '—');
      setText('be-early-note', '조기 수령 기간을 1년 이상으로 고르면 계산됩니다.');
      setClass('be-early-card', 'verdict');
    } else if (r.flags.earlyStopped) {
      setText('be-early-status', '지급 정지');
      setClass('be-early-status', 'v-status fail');
      setClass('be-early-card', 'verdict fail');
      setText('be-early-age', '계산 불가');
      setText('be-early-gap', signed(r.normal.monthly - r.early.monthly));
      setText('be-early-total', '—');
      setText('be-early-note', '현재 소득이 A값 ' + won(r.aValue) + '원을 넘어 조기 수령 자체가 정지됩니다. 표의 조기 금액은 소득이 없을 때 받는 금액입니다.');
    } else {
      var okEarly = !!r.breakEven.early;
      setText('be-early-status', okEarly ? '역전 ' + r.breakEven.early.label : '기대수명 내 역전 없음');
      setClass('be-early-status', 'v-status ' + (okEarly ? 'pass' : 'fail'));
      setClass('be-early-card', 'verdict ' + (okEarly ? 'pass' : 'fail'));
      setText('be-early-age', okEarly ? r.breakEven.early.label : '—');
      setText('be-early-gap', '월 ' + signed(r.normal.monthly - r.early.monthly));
      setText('be-early-total', signed(r.totals.early.pv - r.totals.normal.pv));
      setText('be-early-note', okEarly
        ? r.early.monthsEarly + '개월 앞당겨 ' + pct(r.early.rate) + '로 받습니다. ' + josa(r.breakEven.early.label) + ' 전에 세상을 떠나면 조기 수령이 유리하고, 그 뒤까지 살면 정상 수령이 유리합니다.'
        : '기대수명 ' + r.lifeAge + '세까지는 정상 수령이 조기 수령을 앞서지 못합니다.');
    }

    /* 연기 */
    if (r.defer.monthsDefer === 0) {
      setText('be-defer-status', '연기 미선택');
      setClass('be-defer-status', 'v-status');
      setText('be-defer-age', '—');
      setText('be-defer-gap', '—');
      setText('be-defer-total', '—');
      setText('be-defer-note', '연기 기간을 1년 이상으로 고르면 계산됩니다.');
      setClass('be-defer-card', 'verdict');
    } else {
      var okDefer = !!r.breakEven.defer;
      setText('be-defer-status', okDefer ? '역전 ' + r.breakEven.defer.label : '기대수명 내 회수 못 함');
      setClass('be-defer-status', 'v-status ' + (okDefer ? 'pass' : 'fail'));
      setClass('be-defer-card', 'verdict ' + (okDefer ? 'pass' : 'fail'));
      setText('be-defer-age', okDefer ? r.breakEven.defer.label : '—');
      setText('be-defer-gap', '월 ' + signed(r.defer.monthly - r.normal.monthly));
      setText('be-defer-total', signed(r.totals.defer.pv - r.totals.normal.pv));
      setText('be-defer-note', okDefer
        ? r.defer.monthsDefer + '개월 미뤄 ' + pct(r.defer.bonus) + ' 가산으로 받습니다. ' + josa(r.breakEven.defer.label) + ' 넘겨 살면 연기 수령이 유리합니다.'
        : '기대수명 ' + r.lifeAge + '세 안에는 미룬 연금을 회수하지 못합니다. 기대수명을 올리거나 연기 기간을 줄여 확인해 보세요.');
    }
  }

  function renderWork(r, input) {
    var A = r.aValue;
    setText('work-early-income', input.income ? won(input.income) : '없음(0원)');
    if (input.income > A) {
      setText('work-early-status', '지급 정지');
      setClass('work-early-status', 'v-status fail');
      setClass('work-early-card', 'verdict fail');
      setText('work-early-note', 'A값을 ' + won(input.income - A) + ' 넘습니다. 조기노령연금은 감액이 아니라 청구 불가·전액 지급 정지입니다(법 제61조제2항).');
    } else {
      setText('work-early-status', '지급 가능');
      setClass('work-early-status', 'v-status pass');
      setClass('work-early-card', 'verdict pass');
      setText('work-early-note', input.income === 0
        ? '소득이 없으면 A값과 관계없이 조기 수령을 받을 수 있습니다.'
        : 'A값보다 ' + won(A - input.income) + ' 적어 조기 수령을 받을 수 있습니다.');
    }

    var w = r.work;
    if (!input.income) {
      setText('work-normal-status', '감액 없음');
      setClass('work-normal-status', 'v-status pass');
      setClass('work-normal-card', 'verdict pass');
      setText('work-normal-deduction', '0원');
      setText('work-normal-note', '소득이 없으면 감액하지 않습니다. 소득을 넣으면 구간별 감액액을 계산합니다.');
    } else if (w.applied) {
      setText('work-normal-status', w.capped ? '한도 적용' : '감액');
      setClass('work-normal-status', 'v-status fail');
      setClass('work-normal-card', 'verdict fail');
      setText('work-normal-deduction', '월 ' + won(w.deduction));
      setText('work-normal-note', w.tierLabel + ' 구간입니다. ' + (w.capped ? '감액 한도(노령연금액의 1/2) ' + won(w.cap) + '에 걸렸습니다. ' : '') +
        '5년간 합계 약 ' + won(w.deduction * 60) + '이 줄어듭니다. 감액되는 달에는 부양가족연금도 지급되지 않습니다.');
    } else {
      setText('work-normal-status', '감액 없음');
      setClass('work-normal-status', 'v-status pass');
      setClass('work-normal-card', 'verdict pass');
      setText('work-normal-deduction', '0원');
      setText('work-normal-note', 'A값+200만원(' + won(A + 2000000) + ') 미만이라 감액하지 않습니다(2026-06-17 시행). 기준까지 ' + won(A + 2000000 - input.income) + ' 남았습니다.');
    }
  }

  function renderHealth(r, input) {
    var h = r.health;
    ['early', 'normal', 'defer'].forEach(function (k) {
      var x = h[k];
      setText('hl-' + k + '-year', won(x.pensionYear));
      setText('hl-' + k + '-total', won(x.incomeYear));
      setText('hl-' + k + '-limit', x.impossible ? '불가' : won(x.limit));
      var v = x.exceeded ? '탈락 위험' : '유지 가능';
      var el = $('hl-' + k + '-verdict');
      if (el) {
        el.textContent = v;
        el.className = x.exceeded ? 'fail' : 'pass';
        el.style.color = x.exceeded ? 'var(--high)' : 'var(--accent-deep)';
        el.style.fontWeight = '700';
      }
    });
    setText('health-asof', r.healthLimit.impossible ? '재산 기준 초과' : (r.healthLimit.bracket === 'mid' ? '연 1,000만원 구간' : '연 2,000만원 기준'));
    var note = r.healthLimit.label + '. 소득 합계에 연금 연액(월액×12)과 기타소득 ' + won(input.otherIncome) + '을 더했습니다.';
    if (h.normal.exceeded && !h.early.exceeded) {
      note += ' 정상 수령은 기준을 넘지만 조기 수령은 유지됩니다.';
    } else if (h.defer.exceeded && !h.normal.exceeded) {
      note += ' 연기 수령으로 넘어가면 피부양자에서 탈락합니다.';
    }
    if (input.married) note += ' 배우자도 소득요건을 함께 충족해야 하므로, 한 명이 넘으면 부부 모두 탈락할 수 있습니다.';
    setText('health-note', note);
  }

  /* ── 요약 텍스트 ───────────────────────────────────────────────── */
  function summaryText(r) {
    var lines = [];
    lines.push('[수령플랜] ' + r.birthBand + ' 출생 · 정상 ' + r.normalAge + '세 수령');
    lines.push('· 예상 연금(정상 기준) 월 ' + won(r.base) + (r.dep ? ' + 부양가족연금 ' + won(r.dep) : ''));
    lines.push('· 조기 ' + r.early.monthsEarly + '개월: 월 ' + won(r.early.monthly) + ' (지급률 ' + pct(r.early.rate) + ')');
    lines.push('· 정상: 월 ' + won(r.normal.monthly));
    lines.push('· 연기 ' + r.defer.monthsDefer + '개월 ' + r.defer.ratioPercent + '%: 월 ' + won(r.defer.monthly) + ' (가산 ' + pct(r.defer.bonus) + ')');
    lines.push('· 기대수명 ' + r.lifeAge + '세까지 ' + (r.discount > 0 ? '현재가치' : '명목') + ': 조기 ' + won(r.totals.early.pv) +
      ' / 정상 ' + won(r.totals.normal.pv) + ' / 연기 ' + won(r.totals.defer.pv));
    if (r.breakEven.early) lines.push('· 정상이 조기를 따라잡는 나이: ' + r.breakEven.early.label);
    if (r.breakEven.defer) lines.push('· 연기가 정상을 앞서는 나이: ' + r.breakEven.defer.label);
    lines.push('· 건보 피부양자: 정상 수령 연 ' + won(r.health.normal.incomeYear) + ' / 기준 ' + won(r.health.normal.limit) + ' → ' + (r.health.normal.exceeded ? '탈락 위험' : '유지 가능'));
    if (r.work.applied) lines.push('· 재직 감액: 월 ' + won(r.work.deduction) + ' (A값+200만원 이상)');
    lines.push('· 근거: 국민연금법 제61조·제62조·제63조의2, 2026년 A값 3,193,511원');
    lines.push('https://jkjh4214-art.github.io/pension-timing/');
    return lines.join('\n');
  }

  function copyText(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select && ta.select();
      var ok = document.execCommand ? document.execCommand('copy') : false;
      document.body.removeChild(ta);
      return ok ? true : false;
    } catch (e) { return false; }
  }

  /* ── 결과 이미지 (1080×1350) ───────────────────────────────────── */
  function exportCard() {
    var r = window.__last || render();
    var canvas = document.createElement('canvas');
    if (!canvas || !canvas.getContext) return false;
    var W = 1080, H = 1350;
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    if (!ctx) return false;

    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#f1f5fb');
    bg.addColorStop(1, '#e2ecf7');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1d4e89';
    ctx.fillRect(0, 0, W, 14);

    ctx.fillStyle = '#1d4e89';
    ctx.font = '700 34px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('수령플랜 PensionTiming', 70, 110);
    ctx.fillStyle = '#64717f';
    ctx.font = '500 26px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('국민연금 조기·정상·연기 수령 손익분기', 70, 152);

    var best = bestScenario(r);
    var bestLabel = best.key === 'normal' ? '정상 수령' : (best.key === 'defer' ? '연기 수령' : '조기 수령');
    ctx.fillStyle = '#141b24';
    ctx.font = '800 54px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('기대수명 ' + r.lifeAge + '세까지 ' + bestLabel, 70, 240);

    ctx.fillStyle = '#35414f';
    ctx.font = '600 30px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText(r.birthBand + ' 출생 · 정상 ' + r.normalAge + '세 · 예상 월 ' + comma(r.base) + '원', 70, 292);

    var cards = [
      ['조기 ' + r.early.monthsEarly + '개월', won(r.early.monthly), pct(r.early.rate)],
      ['정상 수령', won(r.normal.monthly), '지급률 100%'],
      ['연기 ' + r.defer.monthsDefer + '개월', won(r.defer.monthly), '가산 ' + pct(r.defer.bonus)]
    ];
    var cw = (W - 70 * 2 - 24 * 2) / 3, ch = 160;
    cards.forEach(function (c, i) {
      var x = 70 + i * (cw + 24);
      var y = 340;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#d3e0ef';
      ctx.lineWidth = 2;
      roundRect(ctx, x, y, cw, ch, 20);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#64717f';
      ctx.font = '600 22px system-ui, -apple-system, "Malgun Gothic", sans-serif';
      ctx.fillText(c[0], x + 22, y + 46);
      ctx.fillStyle = '#1d4e89';
      ctx.font = '800 34px system-ui, -apple-system, "Malgun Gothic", sans-serif';
      ctx.fillText(c[1], x + 22, y + 96);
      ctx.fillStyle = '#64717f';
      ctx.font = '600 20px system-ui, -apple-system, "Malgun Gothic", sans-serif';
      ctx.fillText(c[2], x + 22, y + 132);
    });

    var y0 = 570;
    ctx.fillStyle = '#141b24';
    ctx.font = '700 30px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('손익분기 나이', 70, y0);
    ctx.fillStyle = '#35414f';
    ctx.font = '500 27px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('정상이 조기를 따라잡는 나이 ' + (r.breakEven.early ? r.breakEven.early.label : '—'), 70, y0 + 46);
    ctx.fillText('연기가 정상을 앞서는 나이 ' + (r.breakEven.defer ? r.breakEven.defer.label : '—'), 70, y0 + 88);

    ctx.fillStyle = '#141b24';
    ctx.font = '700 30px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('기대수명 ' + r.lifeAge + '세까지', 70, y0 + 156);
    ctx.fillStyle = '#35414f';
    ctx.font = '500 27px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('조기 ' + comma(r.totals.early.pv) + '원 · 정상 ' + comma(r.totals.normal.pv) + '원', 70, y0 + 202);
    ctx.fillText('연기 ' + comma(r.totals.defer.pv) + '원 (' + (r.discount > 0 ? '현재가치 ' + r.discount + '%' : '명목') + ')', 70, y0 + 244);

    ctx.fillStyle = '#141b24';
    ctx.font = '700 30px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('건강보험 피부양자', 70, y0 + 312);
    ctx.fillStyle = '#35414f';
    ctx.font = '500 27px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('정상 수령 연 ' + comma(r.health.normal.incomeYear) + '원 / 기준 ' + comma(r.health.normal.limit) + '원 → ' +
      (r.health.normal.exceeded ? '탈락 위험' : '유지 가능'), 70, y0 + 356);

    ctx.fillStyle = '#1d4e89';
    ctx.font = '700 26px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('※ 2026년 A값 3,193,511원 · 재직 감액 A값+200만원 기준', 70, 1150);

    ctx.fillStyle = '#64717f';
    ctx.font = '500 23px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('근거: 국민연금법 제61조·제62조·제63조의2, 고시 제2026-12호', 70, 1210);
    ctx.fillStyle = '#1d4e89';
    ctx.font = '700 26px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('jkjh4214-art.github.io/pension-timing/', 70, 1288);

    try {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          if (!blob) return;
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'pension-timing-' + r.birthYear + '-' + r.early.monthsEarly + 'm.png';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        }, 'image/png');
      } else if (canvas.toDataURL) {
        var a2 = document.createElement('a');
        a2.href = canvas.toDataURL('image/png');
        a2.download = 'pension-timing.png';
        document.body.appendChild(a2);
        a2.click();
        document.body.removeChild(a2);
      }
      return true;
    } catch (e) { return false; }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /* ── 초기화 ───────────────────────────────────────────────────── */
  function init() {
    restoreFromUrl();

    FIELDS.forEach(function (id) {
      var el = $(id);
      if (!el || !el.addEventListener) return;
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });

    if (typeof document !== 'undefined' && document.querySelectorAll) {
      var chips = document.querySelectorAll('.chip');
      for (var i = 0; i < chips.length; i++) {
        chips[i].addEventListener('click', function (ev) {
          var btn = ev && ev.currentTarget ? ev.currentTarget : this;
          var box = btn && btn.parentNode;
          var target = box && box.getAttribute ? box.getAttribute('data-target') : null;
          var v = btn && btn.getAttribute ? btn.getAttribute('data-val') : null;
          if (target && v !== null && $(target)) { $(target).value = v; render(); }
        });
      }
    }

    var btnCopy = $('btn-copy');
    if (btnCopy && btnCopy.addEventListener) {
      btnCopy.addEventListener('click', function () {
        var r = window.__last || render();
        var ok = copyText(summaryText(r));
        setText('share-msg', ok === false ? '복사가 막혀 있습니다. 화면의 값을 직접 선택해 복사해 주세요.' : '요약을 복사했습니다. 카카오톡·메시지에 붙여 넣으세요.');
      });
    }
    var btnLink = $('btn-link');
    if (btnLink && btnLink.addEventListener) {
      btnLink.addEventListener('click', function () {
        var url = location.origin + location.pathname + '?' + buildQuery();
        var ok = copyText(url);
        setText('share-msg', ok === false ? '복사가 막혀 있습니다.' : '조건 링크를 복사했습니다.');
      });
    }
    var btnCard = $('btn-card');
    if (btnCard && btnCard.addEventListener) {
      btnCard.addEventListener('click', function () {
        var ok = exportCard();
        setText('share-msg', ok ? '결과 이미지를 저장했습니다(1080×1350).' : '이 브라우저에서는 이미지 저장을 지원하지 않습니다.');
      });
    }

    setText('share-msg', '결과 이미지는 1080×1350 크기로 저장됩니다. 이름·주소는 담기지 않습니다.');
    render();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading' && document.addEventListener) {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  if (typeof window !== 'undefined') {
    window.PensionTimingApp = { render: render, summaryText: summaryText, exportCard: exportCard, readInput: readInput };
  }
})();
