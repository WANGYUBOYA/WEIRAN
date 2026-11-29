# weiran-094 weather/chart recovery

Active target: `weiran-094/app/src/main/assets/{weather.js,charts.js,charts.css,effects.js,effects.css}` and `weiran-094/tests/{weather.test.js,charts.test.js}`.

Observed: `charts.js` and `weather.js` had over-escaped timestamp regex literals, so valid timestamps failed parsing. `charts.js` expected 25 hourly entries, matching `WeatherApi.java` (`currentIndex - 1`, then 25 total). Existing test fixture had 25 rows, device timezone in Node is not pinned, and chart test DOM stubs may omit `dataset`.

Changes in flight: regex correction; charts data attribute helper supports optional dataset; local-instant selection by supplied slot; marker spans; marker/historical styles; cloud premium animation styling gated by weather scene; summary window clocks are formatted in device local zone. Cache key, coordinate checks, TTL unchanged.

Next: check live tree after collaborator writes; remove duplicate fallback lists in weather.js; revise weather/charts tests to assert deterministic device-local time, cross-day labels, previous-hour selection, marker flags, and no-dataset DOM. Run `node --test tests/charts.test.js tests/weather.test.js`. Build explicitly deferred to user.
