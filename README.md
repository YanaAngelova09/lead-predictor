# LeadPredictor

LeadPredictor is a sales and marketing campaign calculator built with vanilla HTML5, CSS3, and JavaScript. It has no frameworks, build tools, or npm dependencies, and it can be deployed as a static site on Netlify.

> Status: the desktop interface, funnel calculations, and dynamic chart are in place. Language switching, currency switching, date pickers, and mobile responsiveness will be added in later stages.

## Calculations

Results update immediately when Total Revenue, Avg. Order Value, or either response rate slider changes:

- Customers = Total Revenue / Average Order Value
- Leads = Customers × 100 / Lead Response Rate
- Prospects = Leads × 100 / Prospect Response Rate

Formula results are kept unrounded internally and displayed as whole people using `Math.ceil`. Empty, negative, non-numeric, or zero-denominator inputs produce zeros instead of `NaN` or `Infinity`.

## Chart

The bar chart is generated from the calculated results and redraws on every change. It shows cumulative Prospects, Leads, and Customers over six months, each month proportional to the campaign totals (month 6 equals the statistics cards). The horizontal axis, tick labels, and grid lines adapt to the largest value. Hover a bar to see that month's values in a tooltip.

## Project structure

- `index.html` – page structure (settings sidebar, chart, statistics cards, response rate sliders)
- `style.css` – styles
- `script.js` – application logic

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
