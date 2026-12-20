'use strict';

/* LeadPredictor - funnel calculations, campaign dates, chart, language and currency.
   Translations live in translations.js. */

const PRECISION_DIGITS = 12;
const AVERAGE_DAYS_PER_MONTH = 30.4375;
const DATE_LIMITS = Object.freeze({ min: '2000-01-01', max: '2100-12-31' });
const MAX_AMOUNT = 1e15;

// Symbols only: switching currency never converts amounts.
const CURRENCIES = Object.freeze({
  USD: { symbol: '$' },
  EUR: { symbol: '€' },
  BGN: { symbol: 'лв' },
});

const state = {
  language: 'en',
  currency: 'USD',
  campaignMonths: 6,
};

/* ---------- Pure calculation helpers ---------- */

// Returns a finite number, or null for empty and non-numeric input.
function parseNumber(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return null;
  }
  const number = Number(raw);
  return Number.isFinite(number) ? number : null;
}

// numerator * scale / denominator. Invalid operands (empty, negative, zero denominator) give 0.
// The result may be Infinity if it overflows; calculateFunnel handles that.
function divide(numerator, denominator, scale = 1) {
  if (numerator === null || denominator === null || numerator < 0 || denominator <= 0) {
    return 0;
  }
  return (numerator * scale) / denominator;
}

const isAmountInvalid = (amount) => amount !== null && (amount < 0 || amount > MAX_AMOUNT);

// The three mandatory formulas. Results are kept unrounded.
// Amounts above MAX_AMOUNT are rejected, and if any step overflows the whole result is zero,
// so the three numbers never contradict each other.
function calculateFunnel({ revenue, averageOrderValue, leadRate, prospectRate }) {
  const amountsOk = ![revenue, averageOrderValue].some((amount) => amount > MAX_AMOUNT);
  const customers = amountsOk ? divide(revenue, averageOrderValue) : 0;
  const leads = divide(customers, leadRate, 100);
  const prospects = divide(leads, prospectRate, 100);
  const funnel = { customers, leads, prospects };
  return Object.values(funnel).every(Number.isFinite)
    ? funnel
    : { customers: 0, leads: 0, prospects: 0 };
}

// Whole people for display. Rounding to 12 significant digits first removes floating point
// noise (e.g. 20.000000000000004) so Math.ceil does not add a person by accident.
function toWholePeople(value) {
  return Math.ceil(Number(value.toPrecision(PRECISION_DIGITS)));
}

function calculatePercentages({ customers, leads, prospects }) {
  if (prospects <= 0) {
    return { prospects: 0, leads: 0, customers: 0 };
  }
  return {
    prospects: 100,
    leads: (leads / prospects) * 100,
    customers: (customers / prospects) * 100,
  };
}

/* ---------- Campaign dates ---------- */

// Parses a yyyy-mm-dd value (as produced by date inputs) into a UTC timestamp, or null.
function parseIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(time) ? null : time;
}

// Campaign length in whole months (at least 1), e.g. 08-May-2026 to 04-Nov-2026 is 6 months.
function calculateCampaignMonths(startTime, endTime) {
  const days = (endTime - startTime) / 86400000;
  return Math.max(1, Math.round(days / AVERAGE_DAYS_PER_MONTH));
}

function checkDateLimits(value) {
  return value < DATE_LIMITS.min || value > DATE_LIMITS.max ? 'errorDateOutOfRange' : null;
}

// Empty fields are not errors (the user may be typing); they just leave `months` unset.
function validateCampaignDates(startValue, endValue) {
  const startTime = parseIsoDate(startValue);
  const endTime = parseIsoDate(endValue);
  const startError = startTime === null ? null : checkDateLimits(startValue);
  let endError = endTime === null ? null : checkDateLimits(endValue);

  if (!startError && !endError && startTime !== null && endTime !== null && endTime < startTime) {
    endError = 'errorEndBeforeStart';
  }

  const isValid = !startError && !endError && startTime !== null && endTime !== null;
  return {
    startError,
    endError,
    months: isValid ? calculateCampaignMonths(startTime, endTime) : null,
  };
}

/* ---------- Chart calculations ---------- */

// Chart geometry in percent of the chart size, matching the reference layout (six rows).
const CHART = Object.freeze({
  plotLeft: 5.926,
  plotRight: 97.778,
  gridTop: 3.659,
  gridBottom: 89.512,
  labelX: 3.889,
  titleX: 2.2,
  labelOffset: 0.732,
  tickLength: 1.111,
  xLabelY: 94.878,
  rowsTop: 4.4385,
  rowsHeight: 85.7565,
  barRatio: 0.9044,
  minRowSlots: 3,
  maxRows: 24,
  maxTickCount: 6,
  minTickCount: 3,
  tickSpacingRem: 5,
  emptyAxisMax: 10,
  compactGutterRem: 2,
  compactGutterPerDigitRem: 0.45,
  compactMinGutterRem: 3,
  compactLabelGapRem: 0.5,
  compactTitleXRem: 0.875,
  compactTickLengthRem: 0.375,
});

// Must match the responsive breakpoint in style.css.
const COMPACT_LAYOUT_QUERY = '(max-width: 1100px)';

const BAR_SERIES = Object.freeze(['prospects', 'leads', 'customers']);

// Month numbers shown as chart rows. Campaigns longer than CHART.maxRows months are grouped
// into equal periods; the last row is always the final month.
function buildChartMonths(totalMonths) {
  const step = Math.ceil(totalMonths / CHART.maxRows);
  const rowCount = Math.ceil(totalMonths / step);
  return Array.from({ length: rowCount }, (_, index) => Math.min((index + 1) * step, totalMonths));
}

// Cumulative whole-people totals per row, proportional to the campaign totals.
// The last row uses the full totals, so it always matches the statistics cards.
function calculateMonthlyTotals(funnel, totalMonths) {
  return buildChartMonths(totalMonths).map((month) => {
    const share = month / totalMonths;
    return {
      month,
      prospects: toWholePeople(funnel.prospects * share),
      leads: toWholePeople(funnel.leads * share),
      customers: toWholePeople(funnel.customers * share),
    };
  });
}

// Vertical position (in percent) of each row. Short campaigns keep the row height of a
// three-row chart instead of stretching a single bar over the whole chart.
function calculateRowLayout(rowCount) {
  const pitch = CHART.rowsHeight / Math.max(rowCount, CHART.minRowSlots);
  const height = pitch * CHART.barRatio;
  return Array.from({ length: rowCount }, (_, index) => {
    const center = CHART.rowsTop + (index + 0.5) * pitch;
    return { center, top: center - height / 2, height };
  });
}

// Smallest 1/2/5 x 10^n step that keeps the tick count within `maxTickCount`.
function findTickStep(axisMax, maxTickCount) {
  for (let power = 1; Number.isFinite(power); power *= 10) {
    for (const multiplier of [1, 2, 5]) {
      const step = power * multiplier;
      if (axisMax / step < maxTickCount + 1) {
        return step;
      }
    }
  }
  return axisMax;
}

// The plot width maps to 0..max, so the longest bar always reaches the right edge.
function calculateAxisScale(maxValue, maxTickCount = CHART.maxTickCount) {
  const max = maxValue > 0 ? maxValue : CHART.emptyAxisMax;
  const step = findTickStep(max, maxTickCount);
  const tickCount = Math.floor(max / step);
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => index * step);
  return { max, step, ticks };
}

// Horizontal geometry in percent of the chart width. Desktop uses the reference values; compact
// layouts, and labels with three or more digits, reserve a left gutter (sized in rem) that grows
// with the number of digits in the month labels.
function calculateGeometry({ width, rem, compact, labelDigits }) {
  if (!(compact || labelDigits >= 3) || !width) {
    return {
      plotLeft: CHART.plotLeft,
      labelX: CHART.labelX,
      labelAnchor: 'middle',
      tickLength: CHART.tickLength,
      titleX: CHART.titleX,
    };
  }
  const toPercent = (rems) => ((rems * rem) / width) * 100;
  const gutterRem = Math.max(
    CHART.compactMinGutterRem,
    CHART.compactGutterRem + labelDigits * CHART.compactGutterPerDigitRem,
  );
  const plotLeft = Math.max(CHART.plotLeft, toPercent(gutterRem));
  return {
    plotLeft,
    labelX: plotLeft - toPercent(CHART.compactLabelGapRem),
    labelAnchor: 'end',
    tickLength: toPercent(CHART.compactTickLengthRem),
    titleX: toPercent(CHART.compactTitleXRem),
  };
}

function valueToPercent(value, axisMax, plotLeft) {
  const ratio = Math.min(1, Math.max(0, value / axisMax));
  return plotLeft + ratio * (CHART.plotRight - plotLeft);
}

/* ---------- Translation and formatting ---------- */

const t = (key) => TRANSLATIONS[state.language][key];
const getLocale = () => t('locale');

// Full digits up to `compactFrom`, then abbreviated (1.25B), then exponential.
function formatWholeNumber(people, compactFrom = 1e9) {
  if (people < compactFrom) {
    return people.toLocaleString(getLocale());
  }
  if (people < 1e15) {
    return people.toLocaleString(getLocale(), { notation: 'compact', maximumFractionDigits: 2 });
  }
  return people.toExponential(2);
}

function formatPeople(value) {
  return formatWholeNumber(toWholePeople(value));
}

function formatAxisLabel(value) {
  const unit = value === 1 ? t('peopleSingular') : t('peoplePlural');
  return `${formatWholeNumber(value, 1e6)} ${unit}`;
}

function formatPercent(value) {
  return `${value.toLocaleString(getLocale(), { maximumFractionDigits: 2 })}%`;
}

function formatRate(value) {
  const digits = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return `${value.toLocaleString(getLocale(), digits)}%`;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/* ---------- DOM references ---------- */

const elements = {
  language: document.getElementById('language'),
  currency: document.getElementById('currency'),
  campaignStart: document.getElementById('campaign-start'),
  campaignEnd: document.getElementById('campaign-end'),
  revenue: document.getElementById('total-revenue'),
  averageOrderValue: document.getElementById('avg-order-value'),
  leadRate: document.getElementById('lead-response-rate'),
  prospectRate: document.getElementById('prospect-response-rate'),
};

const statCards = {
  prospects: document.querySelector('.stat-prospects'),
  leads: document.querySelector('.stat-leads'),
  customers: document.querySelector('.stat-customers'),
};

const chart = {
  svg: document.querySelector('.chart'),
  area: document.getElementById('chart-area'),
  gridY: document.getElementById('chart-grid-y'),
  gridX: document.getElementById('chart-grid-x'),
  bars: document.getElementById('chart-bars'),
  ticks: document.getElementById('chart-ticks'),
  yLabels: document.getElementById('chart-y-labels'),
  xLabels: document.getElementById('chart-x-labels'),
  tooltip: document.getElementById('chart-tooltip'),
  title: document.querySelector('.axis-title'),
  months: [],
  activeMonth: null,
  width: 0,
};

/* ---------- Inputs ---------- */

function readInputs() {
  return {
    revenue: parseNumber(elements.revenue.value),
    averageOrderValue: parseNumber(elements.averageOrderValue.value),
    leadRate: parseNumber(elements.leadRate.value),
    prospectRate: parseNumber(elements.prospectRate.value),
  };
}

function setInvalid(input, isInvalid) {
  input.setAttribute('aria-invalid', String(isInvalid));
  input.closest('.control').classList.toggle('is-invalid', isInvalid);
}

// Empty fields are not flagged while the user is typing; they simply produce zero results.
function validateInputs({ revenue, averageOrderValue }) {
  setInvalid(elements.revenue, isAmountInvalid(revenue));
  setInvalid(elements.averageOrderValue, isAmountInvalid(averageOrderValue) || averageOrderValue === 0);
}

/* ---------- Statistics ---------- */

function renderStatCard(card, people, percent) {
  const width = clamp(percent, 0, 100);
  card.querySelector('.stat-value').textContent = formatPeople(people);
  card.querySelector('.stat-percent').textContent = formatPercent(percent);
  card.querySelector('.progress-fill').style.width = `${width}%`;
  card.querySelector('.progress').setAttribute('aria-valuenow', String(Math.round(width)));
}

function renderStats(funnel) {
  const percentages = calculatePercentages(funnel);
  Object.keys(statCards).forEach((key) => {
    renderStatCard(statCards[key], funnel[key], percentages[key]);
  });
}

function renderSlider(slider) {
  const value = parseNumber(slider.value) ?? 0;
  slider.style.setProperty('--value', String(value));
  slider.parentElement.querySelector('output').textContent = formatRate(value);
}

/* ---------- Campaign dates ---------- */

function renderDateError(input, errorKey) {
  const message = document.getElementById(`${input.id}-error`);
  message.textContent = errorKey ? t(errorKey) : '';
  message.hidden = !errorKey;
  setInvalid(input, Boolean(errorKey));
}

// Applies the selected dates. An invalid or incomplete range keeps the last valid duration.
function applyCampaignDates() {
  const start = elements.campaignStart;
  const end = elements.campaignEnd;
  const result = validateCampaignDates(start.value, end.value);

  // The pickers disable dates that would create an invalid range.
  end.min = start.value && !checkDateLimits(start.value) ? start.value : DATE_LIMITS.min;
  start.max = end.value && !checkDateLimits(end.value) ? end.value : DATE_LIMITS.max;

  renderDateError(start, result.startError);
  renderDateError(end, result.endError);
  if (result.months !== null) {
    state.campaignMonths = result.months;
  }
}

function openDatePicker(input) {
  if (typeof input.showPicker !== 'function') {
    return;
  }
  try {
    input.showPicker();
  } catch (error) {
    // The browser refused to open the picker (for example without a user gesture); typing still works.
  }
}

/* ---------- Chart rendering ---------- */

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgElement(name, attributes) {
  const element = document.createElementNS(SVG_NS, name);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
  return element;
}

const percentage = (value) => `${value.toFixed(3)}%`;

function renderAxis(scale, geometry) {
  const gridLines = [];
  const labels = [];

  scale.ticks.forEach((tick) => {
    const x = percentage(valueToPercent(tick, scale.max, geometry.plotLeft));
    gridLines.push(createSvgElement('line', {
      x1: x,
      x2: x,
      y1: percentage(CHART.gridTop),
      y2: percentage(CHART.gridBottom),
    }));
    const label = createSvgElement('text', { x, y: percentage(CHART.xLabelY) });
    label.textContent = formatAxisLabel(tick);
    labels.push(label);
  });

  chart.gridX.replaceChildren(...gridLines);
  chart.xLabels.replaceChildren(...labels);
}

function renderRowGuides(months, layout, geometry) {
  const gridLines = [];
  const ticks = [];
  const labels = [];

  months.forEach(({ month }, index) => {
    const y = percentage(layout[index].center);
    gridLines.push(createSvgElement('line', {
      x1: percentage(geometry.plotLeft),
      x2: percentage(CHART.plotRight),
      y1: y,
      y2: y,
    }));
    ticks.push(createSvgElement('line', {
      x1: percentage(geometry.plotLeft - geometry.tickLength),
      x2: percentage(geometry.plotLeft),
      y1: y,
      y2: y,
    }));
    const label = createSvgElement('text', {
      x: percentage(geometry.labelX),
      y: percentage(layout[index].center + CHART.labelOffset),
    });
    label.textContent = String(month);
    labels.push(label);
  });

  chart.gridY.replaceChildren(...gridLines);
  chart.ticks.replaceChildren(...ticks);
  chart.yLabels.replaceChildren(...labels);
  chart.yLabels.setAttribute('text-anchor', geometry.labelAnchor);
  chart.title.setAttribute('x', percentage(geometry.titleX));
}

function renderBars(months, layout, scale, geometry) {
  const plotWidth = CHART.plotRight - geometry.plotLeft;

  const groups = months.map((monthTotals, index) => {
    const group = createSvgElement('g', { class: 'month-bar', 'data-month': monthTotals.month });
    BAR_SERIES.forEach((series) => {
      const width = Math.min(1, monthTotals[series] / scale.max) * plotWidth;
      group.append(createSvgElement('rect', {
        class: `bar-${series}`,
        x: percentage(geometry.plotLeft),
        y: percentage(layout[index].top),
        width: percentage(width),
        height: percentage(layout[index].height),
      }));
    });
    return group;
  });

  chart.bars.replaceChildren(...groups);
}

function measureChart() {
  return {
    width: chart.area.clientWidth,
    rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16,
    compact: window.matchMedia(COMPACT_LAYOUT_QUERY).matches,
  };
}

// Number of x-axis ticks that fit the chart width, so labels never overlap on narrow screens.
function calculateTickLimit({ width, rem }) {
  if (!width) {
    return CHART.maxTickCount;
  }
  const fitting = Math.floor(width / (CHART.tickSpacingRem * rem));
  return clamp(fitting, CHART.minTickCount, CHART.maxTickCount);
}

function renderChart(funnel) {
  const size = measureChart();
  const months = calculateMonthlyTotals(funnel, state.campaignMonths);
  const last = months[months.length - 1];
  const geometry = calculateGeometry({ ...size, labelDigits: String(last.month).length });
  const layout = calculateRowLayout(months.length);
  const maxValue = Math.max(last.prospects, last.leads, last.customers);
  const scale = calculateAxisScale(maxValue, calculateTickLimit(size));

  chart.months = months;
  chart.width = size.width;
  chart.area.style.setProperty('--rows', String(months.length));
  hideTooltip();
  renderAxis(scale, geometry);
  renderRowGuides(months, layout, geometry);
  renderBars(months, layout, scale, geometry);
}

/* ---------- Chart tooltip ---------- */

const TOOLTIP_OFFSET = 12;
const TOUCH_TOOLTIP_OFFSET = 24;

function fillTooltip(monthTotals) {
  const lines = [
    `${t('month')} #${monthTotals.month}`,
    `${t('prospects')}: ${formatWholeNumber(monthTotals.prospects)}`,
    `${t('leads')}: ${formatWholeNumber(monthTotals.leads)}`,
    `${t('customers')}: ${formatWholeNumber(monthTotals.customers)}`,
  ];
  chart.tooltip.replaceChildren(...lines.map((text) => {
    const line = document.createElement('div');
    line.textContent = text;
    return line;
  }));
}

// Places the tooltip next to the pointer, flipping and clamping it to stay inside the chart area.
// For touch input it prefers the space above the finger so the finger does not cover it.
function positionTooltip(event) {
  const area = chart.area.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = chart.tooltip;
  const pointerX = event.clientX - area.left;
  const pointerY = event.clientY - area.top;
  const isTouch = event.pointerType === 'touch' || event.pointerType === 'pen';

  let left = pointerX + TOOLTIP_OFFSET;
  let top = isTouch ? pointerY - height - TOUCH_TOOLTIP_OFFSET : pointerY + TOOLTIP_OFFSET;
  if (left + width > area.width) {
    left = pointerX - TOOLTIP_OFFSET - width;
  }
  if (isTouch && top < 0) {
    top = pointerY + TOUCH_TOOLTIP_OFFSET;
  } else if (!isTouch && top + height > area.height) {
    top = pointerY - TOOLTIP_OFFSET - height;
  }

  chart.tooltip.style.left = `${clamp(left, 0, Math.max(0, area.width - width))}px`;
  chart.tooltip.style.top = `${clamp(top, 0, Math.max(0, area.height - height))}px`;
}

function hideTooltip() {
  chart.tooltip.hidden = true;
  chart.activeMonth = null;
}

function handleChartPointer(event) {
  const bar = event.target.closest('.month-bar');
  if (!bar) {
    hideTooltip();
    return;
  }

  const month = Number(bar.dataset.month);
  if (month !== chart.activeMonth) {
    chart.activeMonth = month;
    fillTooltip(chart.months.find((row) => row.month === month));
    chart.tooltip.hidden = false;
  }
  positionTooltip(event);
}

/* ---------- Language and currency ---------- */

function renderLanguage() {
  document.documentElement.lang = state.language;
  document.querySelectorAll('[data-i18n]').forEach((element) => {
    element.textContent = t(element.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
    element.setAttribute('aria-label', t(element.dataset.i18nAriaLabel));
  });
  document.querySelectorAll('[data-flag]').forEach((flag) => {
    if (flag.dataset.flag === state.language) {
      flag.removeAttribute('display');
    } else {
      flag.setAttribute('display', 'none');
    }
  });
}

function renderCurrency() {
  document.querySelectorAll('[data-currency-symbol]').forEach((element) => {
    element.textContent = CURRENCIES[state.currency].symbol;
  });
}

/* ---------- Application ---------- */

// Recalculates and redraws everything that depends on the inputs.
function update() {
  const inputs = readInputs();
  validateInputs(inputs);
  applyCampaignDates();
  const funnel = calculateFunnel(inputs);
  renderStats(funnel);
  renderChart(funnel);
}

function handleLanguageChange() {
  if (Object.hasOwn(TRANSLATIONS, elements.language.value)) {
    state.language = elements.language.value;
  }
  renderLanguage();
  [elements.leadRate, elements.prospectRate].forEach(renderSlider);
  update();
}

function handleCurrencyChange() {
  if (Object.hasOwn(CURRENCIES, elements.currency.value)) {
    state.currency = elements.currency.value;
  }
  renderCurrency();
}

function init() {
  [elements.leadRate, elements.prospectRate].forEach((slider) => {
    slider.addEventListener('input', () => {
      renderSlider(slider);
      update();
    });
  });

  [elements.revenue, elements.averageOrderValue].forEach((input) => {
    input.addEventListener('input', update);
  });

  [elements.campaignStart, elements.campaignEnd].forEach((input) => {
    input.addEventListener('input', update);
    input.addEventListener('change', update);
    input.addEventListener('click', () => openDatePicker(input));
  });

  elements.language.addEventListener('change', handleLanguageChange);
  elements.currency.addEventListener('change', handleCurrencyChange);
  // Mouse and touch: hover or tap a bar to see its tooltip. Touch tooltips stay until another tap.
  chart.svg.addEventListener('pointermove', handleChartPointer);
  chart.svg.addEventListener('pointerdown', handleChartPointer);
  chart.svg.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') {
      hideTooltip();
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (!chart.area.contains(event.target)) {
      hideTooltip();
    }
  });

  // The chart geometry and tick count depend on its width, so redraw when it changes.
  new ResizeObserver(() => {
    if (chart.area.clientWidth !== chart.width) {
      update();
    }
  }).observe(chart.area);

  elements.language.value = state.language;
  elements.currency.value = state.currency;
  renderCurrency();
  handleLanguageChange();
}

document.addEventListener('DOMContentLoaded', init);
