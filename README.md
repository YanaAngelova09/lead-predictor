# LeadPredictor

LeadPredictor is a sales and marketing campaign calculator. It turns a revenue goal into the number of customers, leads, and prospects a campaign needs, and shows how they build up month by month.

It is built with vanilla HTML5, CSS3, and JavaScript only: no frameworks, build tools, or npm dependencies. It is a static site and works on Netlify static hosting.

## Features

- **Settings:** language (English, Bulgarian), currency (USD, EUR, BGN), campaign start and end dates, total revenue, and average order value.
- **Statistics cards:** Prospects, Leads, and Customers with whole-person counts, percentages, and progress bars.
- **Response rate sliders:** Lead Response Rate and Prospect Response Rate (0–100%, two decimals).
- **Interactive chart:** cumulative results per month as horizontal bars, with a color legend, an axis that adapts to the values, and a tooltip on hover or tap.
- **Responsive:** a proportional desktop layout, and stacked tablet and mobile layouts with touch-friendly controls and no horizontal scrolling.

## Calculations

Results update immediately when Total Revenue, Avg. Order Value, or either response rate slider changes:

- Customers = Total Revenue / Average Order Value
- Leads = Customers × 100 / Lead Response Rate
- Prospects = Leads × 100 / Prospect Response Rate

Formula results are kept unrounded internally and displayed as whole people using `Math.ceil`. Percentages are relative to Prospects (Prospects is 100% when above zero).

Invalid input never produces `NaN` or `Infinity`: empty, negative, non-numeric, or zero-denominator values give zero results, and amounts above 1,000,000,000,000,000 are rejected. If a calculation would overflow, all three results are zero so they never contradict each other. Very large counts are abbreviated (for example `1.25B`).

Defaults: revenue 10000, order value 1000, lead rate 40%, prospect rate 20% give 10 customers, 25 leads, and 125 prospects.

## Chart

The chart shows cumulative Prospects, Leads, and Customers for each month of the campaign. Each month is proportional to the campaign totals, and the last month always equals the statistics cards. The horizontal axis, tick labels, and grid lines adapt to the largest value and to the width of the chart.

Hover a bar (mouse) or tap it (touch) to see that month's values. Touch tooltips stay until you tap elsewhere.

## Settings

- **Language:** English (default) and Bulgarian. All text, chart labels, and tooltips switch immediately; translations live in `translations.js`.
- **Currency:** USD (default), EUR, and BGN change the symbol next to Total Revenue and Avg. Order Value. No exchange rates are applied.
- **Campaign dates:** native date pickers (default 2026-05-08 to 2026-11-04). The campaign length is the number of months between the dates (at least 1), and the chart gets one row per month, so the defaults give six rows. Campaigns longer than 24 months are grouped into equal periods, and the last row is always the final month. An end date before the start date shows a localized message and keeps the previous chart. Dates must be between 2000 and 2100.

## Project structure

- `index.html` – page structure
- `style.css` – styles, including the responsive layouts
- `script.js` – calculations, chart, dates, and interaction
- `translations.js` – English and Bulgarian texts

## Running locally

No installation or build step is required.

1. Clone or download this repository.
2. Open `index.html` in a web browser.

Optionally, serve the folder with any static file server, for example:

```
python -m http.server 8000
```

Then open <http://localhost:8000>.

## Browser support

Current versions of Chrome, Edge, and Firefox. The date picker popup and the date format come from the browser.

## Deployment

Deploy to Netlify as a static site: no build command is needed, and the publish directory is the repository root.
