package org.hmustudent.pocket;

import android.content.SharedPreferences;
import android.net.Uri;
import android.os.SystemClock;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

/** Read-only latest-release metadata. The port never accepts a URL or returns release assets. */
final class ReleaseUpdates {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private WebMessagePort port;
    private volatile boolean busy;
    private static boolean validRepo(String repo) {
        return repo.matches("[A-Za-z0-9-]{1,39}/[A-Za-z0-9_.-]{1,100}") && !repo.endsWith("/.") && !repo.endsWith("/..");
    }
    void attach(WebView view, String url, String start, String host) {
        detach();
        if (!start.equals(url) || !start.equals(view.getUrl())) return;
        WebMessagePort[] channel = view.createWebMessageChannel();
        port = channel[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort p, WebMessage message) {
                if (p != port || !start.equals(view.getUrl())) return;
                String data = message.getData();
                if (data == null || data.length() > 180) return;
                String[] parts = data.split("\\|", -1);
                if (parts.length != 3 || !parts[0].matches("[0-9]{1,12}") || !parts[1].matches("manual|startup") || !validRepo(parts[2])) return;
                String prefix = parts[0] + "|";
                SharedPreferences prefs = view.getContext().getSharedPreferences("release_checks", 0);
                long now = System.currentTimeMillis(), last = prefs.getLong("last", 0);
                long interval = parts[1].equals("startup") ? 86400000L : 60000L;
                if (busy || (last > 0 && now >= last && now - last < interval)) {
                    p.postMessage(new WebMessage(prefix + "limited")); return;
                }
                busy = true;
                prefs.edit().putLong("last", now).apply();
                worker.execute(() -> {
                    String result = fetch(parts[2]);
                    view.post(() -> {
                        busy = false;
                        if (p == port && start.equals(view.getUrl())) p.postMessage(new WebMessage(prefix + result));
                    });
                });
            }
        });
        view.postWebMessage(new WebMessage("xingke.update.v1", new WebMessagePort[]{channel[1]}), Uri.parse("https://" + host));
    }
    private static String fetch(String repo) {
        HttpsURLConnection c = null;
        long deadline = SystemClock.elapsedRealtime() + 10000;
        try {
            c = (HttpsURLConnection)new URL("https://api.github.com/repos/" + repo + "/releases/latest").openConnection();
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(4000); c.setReadTimeout(4000);
            c.setRequestProperty("Accept", "application/vnd.github+json");
            c.setRequestProperty("User-Agent", "Xingke-Release-Check");
            int status = c.getResponseCode();
            if (status == 404) return "not_found";
            if (status == 429 || status == 403) return "github_limited";
            if (status != 200) return "error";
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[4096]; int n;
                while ((n = in.read(buf)) != -1) {
                    if (SystemClock.elapsedRealtime() >= deadline) return "timeout";
                    if (out.size() + n > 262144) return "invalid";
                    out.write(buf, 0, n);
                }
                JSONObject body = new JSONObject(out.toString("UTF-8"));
                String tag = body.optString("tag_name", "");
                if (body.optBoolean("prerelease") || body.optBoolean("draft") || !tag.matches("[a-zA-Z0-9.+-]{1,120}")) return "invalid";
                return "tag|" + tag;
            }
        } catch (SocketTimeoutException e) { return "timeout"; }
        catch (org.json.JSONException e) { return "invalid"; }
        catch (java.io.IOException | RuntimeException e) { return "error"; }
        finally { if (c != null) c.disconnect(); }
    }
    void detach() { if (port != null) { port.close(); port = null; } }
    void close() { detach(); worker.shutdownNow(); }
}
