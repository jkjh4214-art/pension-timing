/* ==========================================================================
   수령플랜 PensionTiming — engine.js
   국민연금 조기·정상·연기(부분연기) 수령 손익분기 + 건강보험 피부양자 임계점 (의존성 없음)

   근거 (2026-12-17 확인)
   - 국민연금법(법률 제22096호, 시행 2026-10-20) 제61조(노령연금·조기노령연금),
     제62조(지급의 연기에 따른 가산), 제63조의2(소득활동에 따른 노령연금액), 제51조·제52조
   - 국민연금법 부칙(법률 제11143호) 제6조 : 출생연도별 지급개시연령 상향
     1952년 이전 60세 / 1953~56 61세 / 1957~60 62세 / 1961~64 63세 / 1965~68 64세 / 1969년 이후 65세
   - 국민연금법 부칙(법률 제13100호) 제4조 : 2015.7.29. 이후 연기 신청자부터 50~90% 부분연기
   - 보건복지부 고시 제2026-12호(2026-01-20) : 2026년 A값 3,193,511원, 부양가족연금 배우자 연 306,630원·자녀/부모 연 204,360원
   - 보건복지부 공고 제2026-46호(2026-01-13) : 2026년 A값 3,193,511원(2025년 3,089,062원 대비 3.4%↑)
   - 2025.12. 법 개정(2026-06-17 시행, 2025.1.1. 이후 소득부터 적용)
     : 소득활동에 따른 노령연금 감액 기준을 「A값 초과」 → 「A값+200만원 이상」으로 변경
   - 국민연금법 제88조 부칙(2025.3.20. 개정) : 보험료율 2026년 9.5% → 2033년 13%, 소득대체율 2026년부터 43%
   - 국민건강보험법 시행령 제41조·시행규칙 제2조 별표 1의2(2025.4.23. 개정)
     : 소득 합계 연 2,000만원 이하, 재산세 과세표준 5.4억 초과~9억 이하이면 연 1,000만원 이하
   - 기초연금법 제5조·제6조, 같은 법 시행령 제7조·제10조 : 조기·연기해도 소득재분배급여금액(A급여)은 가입기간 기준
   ========================================================================== */
(function (root) {
  'use strict';

  var RULES = {
    year: 2026,
    aValue: 3193511,              // 2026년 적용 A값 (전체가입자 3년 평균소득월액)
    aValue2025: 3089062,
    early: {
      cutPerMonth: 0.005,         // 1개월 0.5% (1년 6%)
      maxMonths: 60,              // 최대 5년
      maxCut: 0.30                // 최대 30%
    },
    defer: {
      bonusPerMonth: 0.006,       // 1개월 0.6% (1년 7.2%)
      maxMonths: 60,              // 지급개시연령부터 최대 5년
      maxBonus: 0.36,             // 최대 36%
      ratios: [100, 90, 80, 70, 60, 50] // 부분연기 비율(%) — 법 제62조제3항
    },
    work: {
      threshold: 2000000,         // A값 + 200만원 (2026-06-17 시행)
      months: 60,                 // 지급개시연령부터 5년
      tiers: [
        { from: 2000000, base: 150000, rate: 0.15 },
        { from: 3000000, base: 300000, rate: 0.20 },
        { from: 4000000, base: 500000, rate: 0.25 }
      ],
      capRate: 0.5                // 감액 한도 = 노령연금액의 1/2
    },
    dependents: {
      spouse: 25550,              // 연 306,630원
      childParent: 17030          // 연 204,360원 (1인당)
    },
    health: {
      incomeLimit: 20000000,        // 연 소득 합계 2,000만원
      incomeLimitHighProperty: 10000000, // 재산 5.4억 초과~9억 이하 구간 1,000만원
      propertyLow: 540000000,
      propertyHigh: 900000000,
      businessLimit: 5000000        // 사업소득 500만원(사업자등록 없는 경우)
    },
    premiumRate: { 2025: 0.09, 2026: 0.095, 2027: 0.10 },
    replacementRate: 0.43         // 2026년부터 명목소득대체율 43%
  };

  /* 출생연도별 노령연금 지급개시연령 — 국민연금법 부칙(법률 제11143호) 제6조 */
  function normalAgeOf(birthYear) {
    var y = Math.floor(num(birthYear, 1969));
    if (y <= 1952) return 60;
    if (y <= 1956) return 61;
    if (y <= 1960) return 62;
    if (y <= 1964) return 63;
    if (y <= 1968) return 64;
    return 65;
  }
  function birthBandOf(birthYear) {
    var y = Math.floor(num(birthYear, 1969));
    if (y <= 1952) return '1952년 이전';
    if (y <= 1956) return '1953~1956년';
    if (y <= 1960) return '1957~1960년';
    if (y <= 1964) return '1961~1964년';
    if (y <= 1968) return '1965~1968년';
    return '1969년 이후';
  }

  function num(v, d) {
    if (v === '' || v === null || v === undefined) return (d === undefined ? 0 : d);
    var n = Number(v);
    return isFinite(n) ? n : (d === undefined ? 0 : d);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function floor(v) { return Math.floor(v + 1e-9); }

  /* 월 나이 → { years, months } */
  function ageParts(months) {
    var m = Math.max(0, Math.round(months));
    return { years: Math.floor(m / 12), months: m % 12, totalMonths: m };
  }
  function ageLabel(months) {
    var p = ageParts(months);
    return p.years + '세' + (p.months ? ' ' + p.months + '개월' : '');
  }

  /* 조기 수령 — 법 제61조제2항, 지급률 = 1 - 0.5%×앞당긴 개월수 */
  function earlyPension(base, dep, monthsEarly) {
    var E = clamp(Math.round(num(monthsEarly, 0)), 0, RULES.early.maxMonths);
    var rate = 1 - RULES.early.cutPerMonth * E;
    var reduced = floor(base * rate);
    return {
      monthsEarly: E,
      rate: rate,
      cutRate: RULES.early.cutPerMonth * E,
      monthlyBase: reduced,
      monthly: reduced + dep,
      yearly: (reduced + dep) * 12
    };
  }

  /* 연기 수령 — 법 제62조제2항~제4항, 가산은 연기한 금액에만 0.6%×개월 (부양가족연금 제외) */
  function deferredPension(base, dep, monthsDefer, ratioPercent) {
    var D = clamp(Math.round(num(monthsDefer, 0)), 0, RULES.defer.maxMonths);
    var ratio = clamp(num(ratioPercent, 100), 50, 100) / 100;
    var deferredPart = base * ratio;
    var keptPart = base * (1 - ratio);
    var bonus = RULES.defer.bonusPerMonth * D;
    var afterBase = keptPart + deferredPart * (1 + bonus);
    var duringBase = keptPart;                 // 연기하지 않은 부분은 계속 지급
    return {
      monthsDefer: D,
      ratio: ratio,
      ratioPercent: Math.round(ratio * 100),
      bonus: bonus,
      deferredPart: floor(deferredPart),
      keptPart: floor(keptPart),
      monthlyBase: floor(afterBase),
      monthly: floor(afterBase) + dep,
      duringMonthly: floor(duringBase) + dep,
      yearly: (floor(afterBase) + dep) * 12
    };
  }

  /* 소득활동에 따른 노령연금 감액 — 법 제63조의2, 2026-06-17 시행 개정 반영 */
  function workDeduction(monthlyIncome, monthlyPensionBase) {
    var income = Math.max(0, num(monthlyIncome, 0));
    var over = income - RULES.aValue;             // A값 초과소득월액
    var threshold = RULES.work.threshold;         // A값+200만원 이상이면 과세
    var applied = over >= threshold;
    var amount = 0;
    var tierIndex = -1;
    var tierLabel = '';
    if (applied) {
      for (var i = RULES.work.tiers.length - 1; i >= 0; i--) {
        var t = RULES.work.tiers[i];
        if (over >= t.from) {
          amount = t.base + (over - t.from) * t.rate;
          tierIndex = i;
          break;
        }
      }
      tierLabel = ['200만~300만원 미만 (15만원 + 초과분 15%)',
        '300만~400만원 미만 (30만원 + 초과분 20%)',
        '400만원 이상 (50만원 + 초과분 25%)'][tierIndex] || '';
    }
    var cap = floor(Math.max(0, monthlyPensionBase) * RULES.work.capRate);
    var capped = amount > cap;
    var deduction = floor(Math.min(amount, cap));
    return {
      income: income,
      over: over,
      threshold: threshold,
      thresholdAbsolute: RULES.aValue + threshold,
      applied: applied,
      amount: floor(amount),
      deduction: deduction,
      cap: cap,
      capped: capped,
      tierIndex: tierIndex,
      tierLabel: tierLabel,
      monthlyNet: Math.max(0, floor(monthlyPensionBase) - deduction)
    };
  }

  /* 건강보험 피부양자 임계점 — 시행규칙 제2조 별표 1의2 */
  function dependentLimit(propertyTaxBase) {
    var p = Math.max(0, num(propertyTaxBase, 0));
    if (p > RULES.health.propertyHigh) {
      return { limit: 0, bracket: 'over9', impossible: true, label: '재산세 과세표준 9억 원 초과 — 소득과 관계없이 피부양자 불가' };
    }
    if (p > RULES.health.propertyLow) {
      return { limit: RULES.health.incomeLimitHighProperty, bracket: 'mid', impossible: false, label: '재산 과표 5.4억 초과~9억 이하 — 연 소득 1,000만 원 이하' };
    }
    return { limit: RULES.health.incomeLimit, bracket: 'low', impossible: false, label: '재산 과표 5.4억 원 이하 — 연 소득 2,000만 원 이하' };
  }

  function healthCheck(monthlyPension, otherIncome, propertyTaxBase) {
    var lim = dependentLimit(propertyTaxBase);
    var pensionYear = Math.round(monthlyPension) * 12;
    var total = pensionYear + Math.max(0, num(otherIncome, 0));
    var exceeded = lim.impossible || total > lim.limit;
    return {
      pensionYear: pensionYear,
      otherIncome: Math.max(0, num(otherIncome, 0)),
      incomeYear: total,
      limit: lim.limit,
      bracket: lim.bracket,
      bracketLabel: lim.label,
      impossible: lim.impossible,
      exceeded: exceeded,
      margin: lim.impossible ? -total : lim.limit - total,
      perMonthLimit: lim.impossible ? 0 : Math.floor(lim.limit / 12)
    };
  }

  /* 한 시나리오의 m개월(출생 후 개월) 지급액 */
  function paymentAt(scenario, m, ctx) {
    var normalM = ctx.normalMonths;
    var dep = ctx.dep;
    if (scenario.key === 'early' && m < normalM) {
      if (ctx.income > RULES.aValue) return { pay: 0, stopped: true, deducted: 0 };
      return { pay: scenario.monthly, stopped: false, deducted: 0 };
    }
    if (scenario.key === 'defer' && m < normalM + scenario.monthsDefer) {
      return { pay: scenario.duringMonthly, stopped: false, deducted: 0 };
    }
    var noDep = scenario.monthlyBase;
    if (ctx.income > 0 && m >= normalM && m < normalM + RULES.work.months) {
      var w = workDeduction(ctx.income, noDep);
      if (w.applied && w.deduction > 0) {
        return { pay: Math.max(0, noDep - w.deduction), stopped: false, deducted: w.deduction, dependentPaused: true };
      }
    }
    return { pay: scenario.monthly, stopped: false, deducted: 0 };
  }

  /* 누적 시뮬레이션 — 명목 누적과 정상 개시연령 시점 현재가치 */
  function simulate(scenarios, ctx) {
    var startM = Math.min.apply(null, scenarios.map(function (s) { return s.startMonths; }));
    var endM = ctx.lifeMonths;
    if (endM <= startM) endM = startM + 12;
    var p = ctx.inflation;
    var d = ctx.discount;
    var out = {};
    scenarios.forEach(function (s) {
      out[s.key] = { pv: 0, nominal: 0, series: [], paidMonths: 0, stoppedMonths: 0 };
    });
    for (var m = startM; m < endM; m++) {
      scenarios.forEach(function (s) {
        var acc = out[s.key];
        if (m < s.startMonths) { acc.series.push(acc.pv); return; }
        var pay = paymentAt(s, m, ctx);
        var nominalFactor = Math.pow(1 + p, (m - s.startMonths) / 12);
        var nominal = pay.pay * nominalFactor;
        var pvFactor = Math.pow(1 + d, -(m - ctx.normalMonths) / 12);
        acc.nominal += nominal;
        acc.pv += nominal * pvFactor;
        if (pay.pay > 0) acc.paidMonths++;
        if (pay.stopped) acc.stoppedMonths++;
        acc.series.push(acc.pv);
      });
    }
    return out;
  }

  function compute(input) {
    input = input || {};
    var birthYear = Math.floor(num(input.birthYear, 1969));
    var base = Math.max(0, num(input.base, 0));           // 정상 수령 기준 월액(기본연금액, 부양가족연금 제외)
    var dep = Math.max(0, num(input.dep, 0));             // 부양가족연금 월액
    var income = Math.max(0, num(input.income, 0));       // 월평균소득금액
    var otherIncome = Math.max(0, num(input.otherIncome, 0));
    var propertyTax = Math.max(0, num(input.propertyTax, 0));
    var lifeAge = clamp(Math.round(num(input.lifeAge, 85)), 60, 105);
    var inflation = clamp(num(input.inflation, 2.1), 0, 10) / 100;
    var discount = clamp(num(input.discount, 0), 0, 10) / 100;
    var insured10 = input.insured10 !== false;

    var normalAge = normalAgeOf(birthYear);
    var earlyStartAge = normalAge - 5;
    var normalMonths = normalAge * 12;
    var lifeMonths = lifeAge * 12;

    var early = earlyPension(base, dep, input.earlyMonths);
    var defer = deferredPension(base, dep, input.deferMonths, input.deferRatio);

    var scenarios = [
      { key: 'early', label: '조기 수령', startMonths: normalMonths - early.monthsEarly, monthly: early.monthly, monthlyBase: early.monthlyBase, monthsDefer: 0 },
      { key: 'normal', label: '정상 수령', startMonths: normalMonths, monthly: base + dep, monthlyBase: base, monthsDefer: 0 },
      { key: 'defer', label: '연기 수령', startMonths: normalMonths, monthly: defer.monthly, monthlyBase: defer.monthlyBase, duringMonthly: defer.duringMonthly, monthsDefer: defer.monthsDefer }
    ];

    var ctx = {
      normalMonths: normalMonths,
      lifeMonths: lifeMonths,
      dep: dep,
      income: income,
      inflation: inflation,
      discount: discount
    };
    var sim = simulate(scenarios, ctx);

    /* 손익분기: 조기는 정상이 따라잡는 나이, 연기는 연기가 따라잡는 나이 */
    var beEarly = null, beDefer = null;
    var normalSeries = sim.normal.series;
    var normalStartM = normalMonths;
    var offset = Math.min(normalMonths - early.monthsEarly, normalMonths);

    if (early.monthsEarly > 0) {
      beEarly = findCross(sim.early.series, normalSeries, offset, normalStartM, 'normalAhead');
    }
    if (defer.monthsDefer > 0) {
      beDefer = findCross(sim.defer.series, normalSeries, offset, normalStartM, 'deferAhead');
    }

    function findCross(aSeries, nSeries, off, fromM, how) {
      for (var m = fromM; m < lifeMonths; m++) {
        var i = m - off;
        if (i < 0 || i >= aSeries.length) break;
        var diff = aSeries[i] - nSeries[i];
        if (how === 'normalAhead' ? diff <= 0 : diff > 0) return m;
      }
      return null;
    }

    var w = workDeduction(income, base);

    var health = {
      early: healthCheck(early.monthly, otherIncome, propertyTax),
      normal: healthCheck(base + dep, otherIncome, propertyTax),
      defer: healthCheck(defer.monthly, otherIncome, propertyTax)
    };

    var result = {
      year: RULES.year,
      aValue: RULES.aValue,
      birthYear: birthYear,
      birthBand: birthBandOf(birthYear),
      normalAge: normalAge,
      earlyStartAge: earlyStartAge,
      deferEndAge: normalAge + 5,
      base: base,
      dep: dep,
      income: income,
      otherIncome: otherIncome,
      propertyTax: propertyTax,
      lifeAge: lifeAge,
      inflation: inflation,
      discount: discount,
      insured10: insured10,
      early: early,
      defer: defer,
      normal: { monthly: base + dep, monthlyBase: base, yearly: (base + dep) * 12 },
      sim: sim,
      totals: {
        early: { pv: Math.round(sim.early.pv), nominal: Math.round(sim.early.nominal) },
        normal: { pv: Math.round(sim.normal.pv), nominal: Math.round(sim.normal.nominal) },
        defer: { pv: Math.round(sim.defer.pv), nominal: Math.round(sim.defer.nominal) }
      },
      breakEven: {
        early: beEarly === null ? null : { months: beEarly, label: ageLabel(beEarly), age: ageParts(beEarly) },
        defer: beDefer === null ? null : { months: beDefer, label: ageLabel(beDefer), age: ageParts(beDefer) }
      },
      work: w,
      health: health,
      healthLimit: dependentLimit(propertyTax),
      flags: {
        earlyUnavailable: !insured10 || early.monthsEarly === 0,
        earlyStopped: income > RULES.aValue && early.monthsEarly > 0,
        deferNone: defer.monthsDefer === 0,
        workDeducted: w.applied && income > 0
      }
    };
    return result;
  }

  var api = {
    RULES: RULES,
    normalAgeOf: normalAgeOf,
    birthBandOf: birthBandOf,
    ageLabel: ageLabel,
    earlyPension: earlyPension,
    deferredPension: deferredPension,
    workDeduction: workDeduction,
    dependentLimit: dependentLimit,
    healthCheck: healthCheck,
    simulate: simulate,
    compute: compute
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PensionTiming = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
