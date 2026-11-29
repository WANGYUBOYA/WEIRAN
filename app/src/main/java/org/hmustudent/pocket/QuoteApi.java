package org.hmustudent.pocket;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

/** Retrieves one short Chinese quote from a fixed HTTPS endpoint. */
final class QuoteApi {
    private static final String ENDPOINT = "https://v1.hitokoto.cn/?c=a&encode=json";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebMessagePort active;
    private boolean loading;

    void attach(WebView view, String page, String start, String host) {
        if (!start.equals(page) || !start.equals(view.getUrl())) return;
        detach();
        WebMessagePort[] ports = view.createWebMessageChannel();
        active = ports[0];
        active.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort port, WebMessage message) {
                if (port != active || !start.equals(view.getUrl()) || loading || !"daily".equals(message.getData())) return;
                loading = true;
                worker.execute(() -> {
                    String text = null;
                    try { text = download(); } catch (Exception ignored) { }
                    final String result = text;
                    main.post(() -> {
                        if (active != port) return;
                        loading = false;
                        if (start.equals(view.getUrl())) reply(port, result);
                    });
                });
            }
        });
        view.postWebMessage(new WebMessage("xingke.quote.v1", new WebMessagePort[]{ports[1]}), Uri.parse("https://" + host));
    }

    private static void reply(WebMessagePort port, String quote) {
        try { port.postMessage(new WebMessage(new JSONObject().put("quote", quote).toString())); }
        catch (org.json.JSONException impossible) { throw new IllegalStateException(impossible); }
    }

    private static String download() throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(ENDPOINT).openConnection();
        try {
            connection.setConnectTimeout(4000);
            connection.setReadTimeout(5000);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(false);
            if (connection.getResponseCode() != 200) throw new IOException("HTTP status");
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[1024]; int count;
                while ((count = input.read(buffer)) != -1) {
                    if (output.size() + count > 8192) throw new IOException("oversize");
                    output.write(buffer, 0, count);
                }
                JSONObject body = new JSONObject(output.toString("UTF-8"));
                String hitokoto = body.optString("hitokoto", "").trim();
                if (hitokoto.isEmpty() || hitokoto.length() > 160 || !containsChinese(hitokoto)) throw new IOException("invalid quote");
                return hitokoto;
            }
        } finally { connection.disconnect(); }
    }

    private static boolean containsChinese(String value) {
        for (int i = 0; i < value.length(); i++) if (Character.UnicodeScript.of(value.charAt(i)) == Character.UnicodeScript.HAN) return true;
        return false;
    }

    void detach() { if (active != null) { active.close(); active = null; } loading = false; }
    void close() { detach(); worker.shutdownNow(); }
}
