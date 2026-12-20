'use strict';

/* LeadPredictor - funnel calculations.
   Chart rendering, translations and currency switching are added in later stages. */

const DEFAULT_VALUES = Object.freeze({
  revenue: 10000,
  averageOrderValue: 1000,
  leadRate: 40,
  prospectRate: 20,
});

const PRECISION_DIGITS = 12;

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

/* ---------- Chart calculations ---------- */

// Chart geometry in percent of the chart size, matching the reference layout.
const CHART = Object.freeze({
  months: 6,
  plotLeft: 5.926,
  plotRight: 97.778,
  gridTop: 3.659,
  gridBottom: 89.512,
  labelY: 94.878,
  barTops: Object.freeze([5.122, 19.39, 33.659, 47.927, 62.317, 76.585]),
  barHeight: 12.927,
  maxTickCount: 6,
  emptyAxisMax: 10,
});

const BAR_SERIES = Object.freeze(['prospects', 'leads', 'customers']);

// Cumulative whole-people totals per month, proportional to the campaign totals.
// The last month uses the full totals, so it always matches the statistics cards.
function calculateMonthlyTotals(funnel, months = CHART.months) {
  return Array.from({ length: months }, (_, index) => {
    const share = (index + 1) / months;
    return {
      month: index + 1,
      prospects: toWholePeople(funnel.prospects * share),
      leads: toWholePeople(funnel.leads * share),
      customers: toWholePeople(funnel.customers * share),
    };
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

/* ---------- Formatting ---------- */

// Full digits up to `compactFrom`, then abbreviated (1.25B), then exponential.
function formatWholeNumber(people, compactFrom = 1e9) {
  if (people < compactFrom) {
    return people.toLocaleString('en-US');
  }
  if (people < 1e15) {
    return people.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 });
  }
  return people.toExponential(2);
}

function formatPeople(value) {
  return formatWholeNumber(toWholePeople(value));
}

function formatAxisLabel(value) {
  return value === 1 ? '1 person' : `${formatWholeNumber(value, 1e6)} people`;
}

function formatPercent(value) {
  return `${Number(value.toFixed(2))}%`;
}

function formatRate(value) {
  return `${value.toFixed(2)}%`;
}

function clampPercent(value) {
  return Math.min(100, Math.max(0, value));
}

/* ---------- DOM ---------- */

const elements = {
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

function renderStatCard(card, people, percent) {
  const width = clampPercent(percent);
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

/* ---------- Chart rendering ---------- */

const SVG_NS = 'http://www.w3.org/2000/svg';

const chart = {
  svg: document.querySelector('.chart'),
  area: document.getElementById('chart-area'),
  grid: document.getElementById('chart-grid-x'),
  bars: document.getElementById('chart-bars'),
  labels: document.getElementById('chart-x-labels'),
  tooltip: document.getElementById('chart-tooltip'),
  months: [],
  activeMonth: null,
};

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
    const label = createSvgElement('text', { x, y: percentage(CHART.labelY) });
    label.textContent = formatAxisLabel(tick);
    labels.push(label);
  });

  chart.grid.replaceChildren(...gridLines);
  chart.labels.replaceChildren(...labels);
}

function renderBars(months, scale) {
  const plotWidth = CHART.plotRight - CHART.plotLeft;

  const groups = months.map((monthTotals, index) => {
    const group = createSvgElement('g', { class: 'month-bar', 'data-month': monthTotals.month });
    BAR_SERIES.forEach((series) => {
      const width = Math.min(1, monthTotals[series] / scale.max) * plotWidth;
      group.append(createSvgElement('rect', {
        class: `bar-${series}`,
        x: percentage(CHART.plotLeft),
        y: percentage(CHART.barTops[index]),
        width: percentage(width),
        height: percentage(CHART.barHeight),
      }));
    });
    return group;
  });

  chart.bars.replaceChildren(...groups);
}

function renderChart(funnel) {
  const months = calculateMonthlyTotals(funnel);
  const last = months[months.length - 1];
  const scale = calculateAxisScale(Math.max(last.prospects, last.leads, last.customers));

  chart.months = months;
  hideTooltip();
  renderAxis(scale);
  renderBars(months, scale);
}

/* ---------- Chart tooltip ---------- */

const TOOLTIP_OFFSET = 12;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function fillTooltip(monthTotals) {
  const lines = [
    `Month #${monthTotals.month}`,
    `Prospects: ${formatWholeNumber(monthTotals.prospects)}`,
    `Leads: ${formatWholeNumber(monthTotals.leads)}`,
    `Customers: ${formatWholeNumber(monthTotals.customers)}`,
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
    fillTooltip(chart.months[month - 1]);
    chart.tooltip.hidden = false;
  }
  positionTooltip(event);
}

function update() {
  const inputs = readInputs();
  validateInputs(inputs);
  const funnel = calculateFunnel(inputs);
  renderStats(funnel);
  renderChart(funnel);
}

function init() {
  [elements.leadRate, elements.prospectRate].forEach((slider) => {
    slider.addEventListener('input', () => {
      renderSlider(slider);
      update();
    });
    renderSlider(slider);
  });

  [elements.revenue, elements.averageOrderValue].forEach((input) => {
    input.addEventListener('input', update);
  });

  chart.svg.addEventListener('mousemove', handleChartPointer);
  chart.svg.addEventListener('mouseleave', hideTooltip);

  update();
}

document.addEventListener('DOMContentLoaded', init);
