package org.hmustudent.pocket;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

/** Only explicitly supplied numeric coordinates leave the app, never a URL or city label. */
final class WeatherApi {
    private static final String ENDPOINT = "https://api.open-meteo.com/v1/forecast?latitude=";
    private static final String FIELDS = "&current=temperature_2m,weather_code,wind_speed_10m&hourly=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_min,temperature_2m_max,weather_code,wind_speed_10m_max&wind_speed_unit=ms&forecast_days=7&timezone=auto";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebMessagePort active;
    private boolean loading; // Only for the currently attached port.

    void attach(WebView view, String page, String start, String host) {
        if (!start.equals(page) || !start.equals(view.getUrl())) return;
        detach();
        WebMessagePort[] ports = view.createWebMessageChannel();
        active = ports[0];
        active.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort port, WebMessage msg) {
                if (port != active || !start.equals(view.getUrl())) return;
                String raw = msg.getData();
                final double latitude, longitude;
                int id = 0;
                try {
                    if (raw == null || raw.length() > 256) throw new IOException();
                    JSONObject q = new JSONObject(raw);
                    id = q.getInt("id");
                    if (!"forecast".equals(q.getString("type")) || id <= 0) throw new IOException();
                    latitude = numeric(q.get("lat"), -90, 90); longitude = numeric(q.get("lon"), -180, 180);
                } catch (Exception e) { reply(port, id, "error", null); return; }
                final int request = id;
                // Each app opening needs a network attempt; the page owns the durable fallback.
                if (loading) { reply(port, id, "busy", null); return; }
                loading = true;
                worker.execute(() -> {
                    JSONObject result = null;
                    try { result = download(latitude, longitude); } catch (Exception ignored) { /* Offline or invalid response. */ }
                    final JSONObject reading = result;
                    main.post(() -> {
                        if (active != port) return;
                        loading = false;
                        if (start.equals(view.getUrl())) {
                            reply(port, request, reading == null ? "error" : "ok", reading);
                        }
                    });
                });
            }
        });
        view.postWebMessage(new WebMessage("xingke.weather.v1", new WebMessagePort[]{ports[1]}), Uri.parse("https://" + host));
    }

    private static void reply(WebMessagePort port, int id, String state, JSONObject reading) {
        try { port.postMessage(new WebMessage(new JSONObject().put("state", state).put("id", id).put("reading", reading).toString())); }
        catch (org.json.JSONException impossible) { throw new IllegalStateException(impossible); }
    }

    private static double numeric(Object o, double low, double high) throws IOException {
        if (!(o instanceof Number)) throw new IOException("missing number");
        double n = ((Number) o).doubleValue();
        if (!Double.isFinite(n) || n < low || n > high) throw new IOException("number out of range");
        return n;
    }
    private static int code(Object o) throws IOException {
        double c = numeric(o, 0, 99);
        if (c != (int)c) throw new IOException("invalid WMO code");
        return (int)c;
    }
    private static String time(String s) throws IOException {
        if (!s.matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}")) throw new IOException("invalid time");
        return s;
    }
    static JSONObject parse(JSONObject data, double requestLat, double requestLon) throws Exception {
        double gridLat = numeric(data.get("latitude"), -90, 90), gridLon = numeric(data.get("longitude"), -180, 180);
        double a = Math.pow(Math.sin(Math.toRadians(gridLat-requestLat)/2), 2)
                + Math.cos(Math.toRadians(gridLat))*Math.cos(Math.toRadians(requestLat))*Math.pow(Math.sin(Math.toRadians(gridLon-requestLon)/2), 2);
        if (a > Math.pow(Math.sin(50.0/6371/2), 2)) throw new IOException("unrelated forecast grid");
        String zone = data.getString("timezone");
        if (!java.util.Arrays.asList(java.util.TimeZone.getAvailableIDs()).contains(zone)) throw new IOException("unknown time zone");
        for (String group : new String[]{"current_units", "hourly_units", "daily_units"}) {
            JSONObject units = data.getJSONObject(group);
            for(String field : group.equals("daily_units") ? new String[]{"temperature_2m_max","temperature_2m_min"} : new String[]{"temperature_2m"})
                if (!"°C".equals(units.getString(field))) throw new IOException("unexpected temperature unit");
        }
        JSONObject now = data.getJSONObject("current"), h = data.getJSONObject("hourly"), d = data.getJSONObject("daily");
        if (!"m/s".equals(data.getJSONObject("current_units").getString("wind_speed_10m")) ||
                !"m/s".equals(data.getJSONObject("hourly_units").getString("wind_speed_10m")) ||
                !"m/s".equals(data.getJSONObject("daily_units").getString("wind_speed_10m_max")))
            throw new IOException("unexpected wind speed unit");
        String current = time(now.getString("time"));
        String currentHour = current.substring(0, 13) + ":00";
        JSONArray times = h.getJSONArray("time"), hours = new JSONArray(), days = new JSONArray();
        int currentIndex = -1;
        for (int i = 0; i < times.length(); i++) if (currentHour.equals(time(times.getString(i)))) { currentIndex=i; break; }
        if (currentIndex < 1) throw new IOException("missing historical observation hour");
        int first = currentIndex - 1;
        for (int i = first; i < times.length() && hours.length() < 25; i++) {
            String t = time(times.getString(i));
            hours.put(new JSONObject().put("time",t).put("temp",numeric(h.getJSONArray("temperature_2m").get(i),-100,70)).put("wind",numeric(h.getJSONArray("wind_speed_10m").get(i),0,150)).put("code",code(h.getJSONArray("weather_code").get(i))));
        }
        for (int i = 0; i < 7; i++) {
            String t = d.getJSONArray("time").getString(i);
            if (!t.matches("\\d{4}-\\d{2}-\\d{2}")) throw new IOException("invalid date");
            double low = numeric(d.getJSONArray("temperature_2m_min").get(i),-100,70), high = numeric(d.getJSONArray("temperature_2m_max").get(i),-100,70);
            if (low > high) throw new IOException("invalid range");
            days.put(new JSONObject().put("time",t).put("min",low).put("max",high).put("windMax",numeric(d.getJSONArray("wind_speed_10m_max").get(i),0,150)).put("code",code(d.getJSONArray("weather_code").get(i))));
        }
        if (hours.length() != 25) throw new IOException("incomplete historical + forecast hours");
        return new JSONObject().put("time",current).put("temp",numeric(now.get("temperature_2m"),-100,70)).put("code",code(now.get("weather_code")))
                .put("wind",numeric(now.get("wind_speed_10m"),0,150)).put("windUnit","m/s")
                .put("requestLat",requestLat).put("requestLon",requestLon).put("gridLat",gridLat).put("gridLon",gridLon)
                .put("timezone",zone).put("hourly",hours).put("daily",days);
    }
    private static JSONObject download(double lat, double lon) throws Exception {
        HttpsURLConnection c = (HttpsURLConnection) new URL(ENDPOINT + lat + "&longitude=" + lon + FIELDS).openConnection();
        try {
            c.setConnectTimeout(4000); c.setReadTimeout(5000); c.setUseCaches(false);
            c.setInstanceFollowRedirects(false);
            if (c.getResponseCode() != 200) throw new IOException("HTTP status");
            try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[2048]; int n;
                while ((n = in.read(buf)) != -1) {
                    if (out.size() + n > 65536) throw new IOException("oversize");
                    out.write(buf, 0, n);
                }
                return parse(new JSONObject(out.toString("UTF-8")),lat,lon);
            }
        } finally { c.disconnect(); }
    }
    void detach() { if (active != null) { active.close(); active = null; } loading = false; }
    void close() { detach(); worker.shutdownNow(); }
}
