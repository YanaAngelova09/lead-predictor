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

/* ---------- Formatting ---------- */

// Full digits fit the cards up to 999,999,999; larger values are abbreviated.
function formatPeople(value) {
  const people = toWholePeople(value);
  if (people < 1e9) {
    return people.toLocaleString('en-US');
  }
  if (people < 1e15) {
    return people.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 });
  }
  return people.toExponential(2);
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

function update() {
  const inputs = readInputs();
  validateInputs(inputs);
  renderStats(calculateFunnel(inputs));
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

  update();
}

document.addEventListener('DOMContentLoaded', init);
