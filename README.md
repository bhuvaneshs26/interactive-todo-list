# Live Weather Dashboard

A responsive, zero-dependency weather dashboard built with semantic HTML, modern CSS, and vanilla JavaScript. It fetches real-time current conditions and a 5-day daily forecast for any city using the free, keyless Open-Meteo Geocoding and Forecast APIs, and remembers your last searched city in `localStorage`.

## Features

- City search with form submission and debounced input handling
- Current temperature, location details, and plain-text WMO weather condition labels
- 5-day forecast with formatted dates, conditions, and max/min temperatures
- Request guard (`AbortController` and request IDs) to prevent stale responses from overwriting newer searches
- Accessible status announcements (`aria-live="polite"`) and responsive layout (mobile, tablet, desktop)

## How to Run with Live Server

1. Open the `live-weather-dashboard` folder in VS Code.
2. Install or enable the **Live Server** extension (by Ritwick Dey).
3. Right-click `index.html` and select **Open with Live Server** (or click **Go Live** in the bottom-right status bar).
4. Your browser will open the dashboard at `http://127.0.0.1:5500` (or the port shown by Live Server).

## How to Publish on GitHub Pages

1. Create a new repository on GitHub and push `index.html`, `style.css`, `script.js`, and `README.md` to the `main` branch.
2. Open your repository on GitHub and go to **Settings** > **Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Select the `main` branch and `/ (root)` folder, then click **Save**.
5. After a minute or two, GitHub Pages will publish your site at `https://<your-username>.github.io/<repo-name>/`.

## How I handle errors

Before sending any request, the input is trimmed and validated to reject empty text, strings shorter than 2 characters, and inputs with only numbers or symbols. During an active request, the search button is disabled and a neutral `"Loading..."` message is shown so duplicate submissions cannot pile up. Every `fetch` call checks `response.ok` before parsing JSON to turn non-2xx HTTP responses into a friendly service error instead of a raw crash. If the geocoding API returns no matches, a dedicated `"City not found."` error prompts the user to check the spelling. Offline states (`!navigator.onLine`) and `TypeError` failures from `fetch` are caught and reported as a network problem. All status and error messages are written exclusively with `textContent` rather than `innerHTML` to prevent HTML injection.
