// LeadPredictor - calculation logic and chart functionality will be added in later stages.
'use strict';

document.addEventListener('DOMContentLoaded', () => {
  // Keep the slider fill and value label in sync (visual only for this stage).
  document.querySelectorAll('.slider-field input[type="range"]').forEach((slider) => {
    const output = slider.parentElement.querySelector('output');
    const sync = () => {
      slider.style.setProperty('--value', slider.value);
      output.textContent = `${Number(slider.value).toFixed(2)}%`;
    };
    slider.addEventListener('input', sync);
    sync();
  });
});
