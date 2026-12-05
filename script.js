const CONFIG = {
  GEOCODING_API_URL: "https://geocoding-api.open-meteo.com/v1/search",
  FORECAST_API_URL: "https://api.open-meteo.com/v1/forecast",
  GEOCODING_COUNT: 1,
  FORECAST_DAYS: 5,
  DEBOUNCE_DELAY_MS: 500,
  MIN_QUERY_LENGTH: 2,
  STORAGE_KEY: "live_weather_dashboard_last_city",
};

const WEATHER_CODES = {
  0: "Clear",
  1: "Mostly clear",
  2: "Partly cloudy",
  3: "Cloudy",
  45: "Fog",
  48: "Fog",
  51: "Drizzle",
  52: "Drizzle",
  53: "Drizzle",
  54: "Drizzle",
  55: "Drizzle",
  56: "Freezing drizzle",
  57: "Freezing drizzle",
  61: "Rain",
  62: "Rain",
  63: "Rain",
  64: "Rain",
  65: "Rain",
  66: "Freezing rain",
  67: "Freezing rain",
  71: "Snow",
  72: "Snow",
  73: "Snow",
  74: "Snow",
  75: "Snow",
  76: "Snow",
  77: "Snow",
  80: "Showers",
  81: "Showers",
  82: "Showers",
  85: "Snow showers",
  86: "Snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm",
  97: "Thunderstorm",
  98: "Thunderstorm",
  99: "Thunderstorm",
};

class ApiError extends Error {
  constructor(message) {
    super(message);
    this.name = "ApiError";
  }
}

const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchButton = document.getElementById("search-btn");
const statusMessage = document.getElementById("status-message");
const currentWeatherEl = document.getElementById("current-weather");
const forecastContainerEl = document.getElementById("forecast-container");

let latestRequestId = 0;
let activeController = null;

/**
 * Delays invoking fn until after waitMs milliseconds have elapsed
 * since the last time the debounced function was called.
 */
function debounce(fn, waitMs) {
  let timerId = null;

  function debounced(...args) {
    clearTimeout(timerId);
    timerId = setTimeout(() => {
      timerId = null;
      fn(...args);
    }, waitMs);
  }

  debounced.cancel = () => {
    clearTimeout(timerId);
    timerId = null;
  };

  return debounced;
}

/**
 * Looks up a city by name using the Open-Meteo geocoding API.
 */
async function findCity(name, signal) {
  const url = `${CONFIG.GEOCODING_API_URL}?count=${CONFIG.GEOCODING_COUNT}&name=${encodeURIComponent(name)}`;
  const response = await fetch(url, { signal });

  if (!response.ok) {
    throw new ApiError("Geocoding service unavailable.");
  }

  const data = await response.json();
  if (!data.results || data.results.length === 0) {
    throw new Error("City not found.");
  }

  const first = data.results[0];
  return {
    name: first.name,
    country: first.country || "",
    lat: first.latitude,
    lon: first.longitude,
  };
}

/**
 * Fetches current weather and 5-day daily forecast for the given coordinates.
 */
async function getWeather(lat, lon, signal) {
  const url =
    `${CONFIG.FORECAST_API_URL}?latitude=${encodeURIComponent(lat)}` +
    `&longitude=${encodeURIComponent(lon)}` +
    "&current=temperature_2m,weather_code" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min" +
    `&forecast_days=${CONFIG.FORECAST_DAYS}&timezone=auto`;

  const response = await fetch(url, { signal });

  if (!response.ok) {
    throw new ApiError("Forecast service unavailable.");
  }

  return response.json();
}

function getWeatherLabel(code) {
  return WEATHER_CODES[code] || "Unknown";
}

function validateCityInput(rawInput) {
  const trimmed = rawInput.trim();

  if (!trimmed) {
    return { valid: false, message: "Please type a city name." };
  }

  if (trimmed.length < CONFIG.MIN_QUERY_LENGTH) {
    return {
      valid: false,
      message: "City name must be at least 2 characters.",
    };
  }

  // Reject inputs that contain only numbers, whitespace, or symbols.
  if (!/\p{L}/u.test(trimmed)) {
    return {
      valid: false,
      message: "Please enter a valid city name using letters.",
    };
  }

  return { valid: true, value: trimmed };
}

function setStatus(message, variant) {
  statusMessage.className = "status-message";
  if (variant) {
    statusMessage.classList.add(`status-message--${variant}`);
  }
  statusMessage.textContent = message;
}

function setLoadingState(isLoading) {
  searchButton.disabled = isLoading;
  if (isLoading) {
    setStatus("Loading...", "loading");
  }
}

function clearWeatherCards() {
  currentWeatherEl.replaceChildren();
  forecastContainerEl.replaceChildren();
}

function createTextElement(tag, className, text) {
  const el = document.createElement(tag);
  if (className) {
    el.className = className;
  }
  el.textContent = text;
  return el;
}

function formatForecastDate(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const localDate = new Date(year, month - 1, day);
  return localDate.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function renderCurrentWeather(city, weatherData) {
  currentWeatherEl.replaceChildren();

  const header = document.createElement("div");
  header.className = "current-header";

  const cityHeading = createTextElement("h2", "current-city", city.name);
  header.appendChild(cityHeading);

  if (city.country) {
    const countryEl = createTextElement("p", "current-country", city.country);
    header.appendChild(countryEl);
  }

  const unit = weatherData.current_units?.temperature_2m || "°C";
  const currentTemp = `${weatherData.current.temperature_2m}${unit}`;
  const conditionLabel = getWeatherLabel(weatherData.current.weather_code);

  const metrics = document.createElement("div");
  metrics.className = "current-metrics";
  metrics.appendChild(createTextElement("p", "current-temp", currentTemp));
  metrics.appendChild(
    createTextElement("p", "current-condition", conditionLabel)
  );

  currentWeatherEl.appendChild(header);
  currentWeatherEl.appendChild(metrics);
}

function renderForecast(weatherData) {
  forecastContainerEl.replaceChildren();

  const daily = weatherData.daily;
  const maxUnit = weatherData.daily_units?.temperature_2m_max || "°C";
  const minUnit = weatherData.daily_units?.temperature_2m_min || "°C";

  if (!daily || !Array.isArray(daily.time)) {
    return;
  }

  const fragment = document.createDocumentFragment();
  const count = Math.min(daily.time.length, CONFIG.FORECAST_DAYS);

  for (let i = 0; i < count; i += 1) {
    const card = document.createElement("article");
    card.className = "forecast-card";

    const formattedDate = formatForecastDate(daily.time[i]);
    const conditionLabel = getWeatherLabel(daily.weather_code[i]);
    const highTemp = `Max: ${daily.temperature_2m_max[i]}${maxUnit}`;
    const lowTemp = `Min: ${daily.temperature_2m_min[i]}${minUnit}`;

    card.appendChild(createTextElement("h3", "forecast-date", formattedDate));
    card.appendChild(
      createTextElement("p", "forecast-condition", conditionLabel)
    );

    const tempsRow = document.createElement("div");
    tempsRow.className = "forecast-temps";
    tempsRow.appendChild(createTextElement("span", "forecast-high", highTemp));
    tempsRow.appendChild(createTextElement("span", "forecast-low", lowTemp));

    card.appendChild(tempsRow);
    fragment.appendChild(card);
  }

  forecastContainerEl.appendChild(fragment);
}

function saveLastCity(cityName) {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEY, cityName);
  } catch {
    // Ignore storage errors (e.g., private browsing or quota limits).
  }
}

function loadLastCity() {
  try {
    return localStorage.getItem(CONFIG.STORAGE_KEY);
  } catch {
    return null;
  }
}

async function searchCity(cityName) {
  if (activeController) {
    activeController.abort();
    activeController = null;
  }

  const requestId = ++latestRequestId;

  if (!navigator.onLine) {
    setLoadingState(false);
    clearWeatherCards();
    setStatus("Network problem. Check your connection and try again.", "error");
    return;
  }

  const controller = new AbortController();
  activeController = controller;

  setLoadingState(true);

  try {
    const city = await findCity(cityName, controller.signal);
    if (requestId !== latestRequestId) {
      return;
    }

    const weatherData = await getWeather(city.lat, city.lon, controller.signal);
    if (requestId !== latestRequestId) {
      return;
    }

    renderCurrentWeather(city, weatherData);
    renderForecast(weatherData);
    saveLastCity(city.name);

    const locationLabel = city.country
      ? `${city.name}, ${city.country}`
      : city.name;
    setStatus(`Showing weather for ${locationLabel}`, "success");
  } catch (error) {
    if (error.name === "AbortError" || requestId !== latestRequestId) {
      return;
    }

    clearWeatherCards();

    if (!navigator.onLine || error instanceof TypeError) {
      setStatus(
        "Network problem. Check your connection and try again.",
        "error"
      );
    } else if (error.message === "City not found.") {
      setStatus("City not found. Check the spelling and try again.", "error");
    } else if (error instanceof ApiError) {
      setStatus(
        "Weather service is temporarily unavailable. Please try again later.",
        "error"
      );
    } else {
      setStatus(
        "Unable to load weather details right now. Please try again.",
        "error"
      );
    }
  } finally {
    if (requestId === latestRequestId) {
      setLoadingState(false);
      activeController = null;
    }
  }
}

const handleDebouncedInput = debounce(() => {
  const validation = validateCityInput(cityInput.value);
  if (validation.valid) {
    searchCity(validation.value);
  }
}, CONFIG.DEBOUNCE_DELAY_MS);

function handleFormSubmit(event) {
  event.preventDefault();
  handleDebouncedInput.cancel();

  const validation = validateCityInput(cityInput.value);
  if (!validation.valid) {
    clearWeatherCards();
    setStatus(validation.message, "error");
    return;
  }

  searchCity(validation.value);
}

function init() {
  searchForm.addEventListener("submit", handleFormSubmit);
  cityInput.addEventListener("input", handleDebouncedInput);

  const savedCity = loadLastCity();
  if (savedCity) {
    cityInput.value = savedCity;
    searchCity(savedCity);
  } else {
    setStatus(
      "Search for a city above to view current weather and a 5-day forecast.",
      "info"
    );
  }
}

init();
