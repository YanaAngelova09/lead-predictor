'use strict';

/* LeadPredictor - funnel calculations, campaign dates, chart, language and currency.
   Translations live in translations.js. */

const PRECISION_DIGITS = 12;
const AVERAGE_DAYS_PER_MONTH = 30.4375;
const DATE_LIMITS = Object.freeze({ min: '2000-01-01', max: '2100-12-31' });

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

// numerator * scale / denominator, or 0 when the inputs cannot produce a valid, finite result.
function safeDivide(numerator, denominator, scale = 1) {
  if (numerator === null || denominator === null || numerator < 0 || denominator <= 0) {
    return 0;
  }
  const result = (numerator * scale) / denominator;
  return Number.isFinite(result) ? result : 0;
}

// The three mandatory formulas. Results are kept unrounded.
function calculateFunnel({ revenue, averageOrderValue, leadRate, prospectRate }) {
  const customers = safeDivide(revenue, averageOrderValue);
  const leads = safeDivide(customers, leadRate, 100);
  const prospects = safeDivide(leads, prospectRate, 100);
  return { customers, leads, prospects };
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
  labelOffset: 0.732,
  tickLength: 1.111,
  xLabelY: 94.878,
  rowsTop: 4.4385,
  rowsHeight: 85.7565,
  barRatio: 0.9044,
  minRowSlots: 3,
  maxRows: 24,
  maxTickCount: 6,
  emptyAxisMax: 10,
});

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

// Smallest 1/2/5 x 10^n step that keeps the tick count within CHART.maxTickCount.
function findTickStep(axisMax) {
  for (let power = 1; Number.isFinite(power); power *= 10) {
    for (const multiplier of [1, 2, 5]) {
      const step = power * multiplier;
      if (axisMax / step < CHART.maxTickCount + 1) {
        return step;
      }
    }
  }
  return axisMax;
}

// The plot width maps to 0..max, so the longest bar always reaches the right edge.
function calculateAxisScale(maxValue) {
  const max = maxValue > 0 ? maxValue : CHART.emptyAxisMax;
  const step = findTickStep(max);
  const tickCount = Math.floor(max / step);
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => index * step);
  return { max, step, ticks };
}

function valueToPercent(value, axisMax) {
  const ratio = Math.min(1, Math.max(0, value / axisMax));
  return CHART.plotLeft + ratio * (CHART.plotRight - CHART.plotLeft);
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
  months: [],
  activeMonth: null,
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
  setInvalid(elements.revenue, revenue !== null && revenue < 0);
  setInvalid(elements.averageOrderValue, averageOrderValue !== null && averageOrderValue <= 0);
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

function renderAxis(scale) {
  const gridLines = [];
  const labels = [];

  scale.ticks.forEach((tick) => {
    const x = percentage(valueToPercent(tick, scale.max));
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

function renderRowGuides(months, layout) {
  const gridLines = [];
  const ticks = [];
  const labels = [];

  months.forEach(({ month }, index) => {
    const y = percentage(layout[index].center);
    gridLines.push(createSvgElement('line', {
      x1: percentage(CHART.plotLeft),
      x2: percentage(CHART.plotRight),
      y1: y,
      y2: y,
    }));
    ticks.push(createSvgElement('line', {
      x1: percentage(CHART.plotLeft - CHART.tickLength),
      x2: percentage(CHART.plotLeft),
      y1: y,
      y2: y,
    }));
    const label = createSvgElement('text', {
      x: percentage(CHART.labelX),
      y: percentage(layout[index].center + CHART.labelOffset),
    });
    label.textContent = String(month);
    labels.push(label);
  });

  chart.gridY.replaceChildren(...gridLines);
  chart.ticks.replaceChildren(...ticks);
  chart.yLabels.replaceChildren(...labels);
}

function renderBars(months, layout, scale) {
  const plotWidth = CHART.plotRight - CHART.plotLeft;

  const groups = months.map((monthTotals, index) => {
    const group = createSvgElement('g', { class: 'month-bar', 'data-month': monthTotals.month });
    BAR_SERIES.forEach((series) => {
      const width = Math.min(1, monthTotals[series] / scale.max) * plotWidth;
      group.append(createSvgElement('rect', {
        class: `bar-${series}`,
        x: percentage(CHART.plotLeft),
        y: percentage(layout[index].top),
        width: percentage(width),
        height: percentage(layout[index].height),
      }));
    });
    return group;
  });

  chart.bars.replaceChildren(...groups);
}

function renderChart(funnel) {
  const months = calculateMonthlyTotals(funnel, state.campaignMonths);
  const layout = calculateRowLayout(months.length);
  const last = months[months.length - 1];
  const scale = calculateAxisScale(Math.max(last.prospects, last.leads, last.customers));

  chart.months = months;
  hideTooltip();
  renderAxis(scale);
  renderRowGuides(months, layout);
  renderBars(months, layout, scale);
}

/* ---------- Chart tooltip ---------- */

const TOOLTIP_OFFSET = 12;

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
function positionTooltip(event) {
  const area = chart.area.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = chart.tooltip;
  const pointerX = event.clientX - area.left;
  const pointerY = event.clientY - area.top;

  let left = pointerX + TOOLTIP_OFFSET;
  let top = pointerY + TOOLTIP_OFFSET;
  if (left + width > area.width) {
    left = pointerX - TOOLTIP_OFFSET - width;
  }
  if (top + height > area.height) {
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
  chart.svg.addEventListener('mousemove', handleChartPointer);
  chart.svg.addEventListener('mouseleave', hideTooltip);

  elements.language.value = state.language;
  elements.currency.value = state.currency;
  renderCurrency();
  handleLanguageChange();
}

document.addEventListener('DOMContentLoaded', init);
