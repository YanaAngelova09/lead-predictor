# LeadPredictor

LeadPredictor is a sales and marketing campaign calculator built with vanilla HTML5, CSS3, and JavaScript. It has no frameworks, build tools, or npm dependencies, and it can be deployed as a static site on Netlify.

> Status: the desktop interface, funnel calculations, dynamic chart, language and currency switching, and campaign dates are in place. Mobile responsiveness will be added in a later stage.

## Calculations

Results update immediately when Total Revenue, Avg. Order Value, or either response rate slider changes:

- Customers = Total Revenue / Average Order Value
- Leads = Customers × 100 / Lead Response Rate
- Prospects = Leads × 100 / Prospect Response Rate

Formula results are kept unrounded internally and displayed as whole people using `Math.ceil`. Empty, negative, non-numeric, or zero-denominator inputs produce zeros instead of `NaN` or `Infinity`.

## Chart

The bar chart is generated from the calculated results and redraws on every change. It shows cumulative Prospects, Leads, and Customers for each month of the campaign, each month proportional to the campaign totals (the last month equals the statistics cards). The horizontal axis, tick labels, and grid lines adapt to the largest value. Hover a bar to see that month's values in a tooltip.

## Settings

- **Language:** English (default) and Bulgarian. All text, chart labels, and tooltips switch immediately; translations live in `translations.js`.
- **Currency:** USD (default), EUR, and BGN change the symbol next to Total Revenue and Avg. Order Value. No exchange rates are applied.
- **Campaign dates:** native date pickers (default 2026-05-08 to 2026-11-04). The campaign length is the number of months between the dates (at least 1), and the chart gets one row per month, so the defaults give six rows. Campaigns longer than 24 months are grouped into equal periods, and the last row is always the final month. An end date before the start date shows a localized message and keeps the previous chart.

## Project structure

- `index.html` – page structure (settings sidebar, chart, statistics cards, response rate sliders)
- `style.css` – styles
- `script.js` – application logic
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

## Deployment

Deploy to Netlify as a static site: no build command is needed, and the publish directory is the repository root.
