package org.hmustudent.pocket;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/assets/index.html";
    private WebView web;
    private WebMessagePort widgetPort, reminderPort;
    private boolean showAgenda, requestingNotifications;
    private static final int REQUEST_NOTIFY=802;
    private void reminderStatus() {
        if (reminderPort!=null) reminderPort.postMessage(new WebMessage(!CountdownReminders.enabled(this) ? "通知未开启；可在系统通知设置中开启，再保存未来的提醒。" : CountdownReminders.exact(this) ? "系统通知已开启。" : "已启用普通提醒，系统可能延迟送达；可开启准点提醒。"));
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results) {
        super.onRequestPermissionsResult(code,permissions,results);
        if (code==REQUEST_NOTIFY) { requestingNotifications=false; reminderStatus(); }
    }
    private static boolean hasVisibleSuMarker() {
        for (String path : new String[]{"/system/bin/su", "/system/xbin/su", "/sbin/su"}) {
            if (new java.io.File(path).exists()) return true;
        }
        return false;
    }
    private void closeFilePort() {
        if (filePort != null) { filePort.close(); filePort = null; }
    }
    private void connectFilePicker(WebView view, String url) {
        if (!START.equals(url) || !START.equals(view.getUrl())) return;
        closeFilePort();
        WebMessagePort[] ports = view.createWebMessageChannel();
        filePort = ports[0];
        filePort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort port, WebMessage message) {
                if (port != filePort || !START.equals(view.getUrl()) || !"pick".equals(message.getData())) return;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(pick, PICK_NATIVE_FILE); }
                catch (ActivityNotFoundException missing) { replyFile("error", null, 0, "没有可用的文件选择器"); }
            }
        });
        view.postWebMessage(new WebMessage("xingke.filepick.v1", new WebMessagePort[]{ports[1]}), Uri.parse("https://" + HOST));
    }
    private void replyFile(String state, String name, long size, String extra) {
        if (filePort == null) return;
        try {
            org.json.JSONObject body = new org.json.JSONObject().put("state", state);
            if ("ok".equals(state)) body.put("name", name).put("size", size).put("base64", extra);
            else body.put("reason", extra);
            filePort.postMessage(new WebMessage(body.toString()));
        } catch (org.json.JSONException impossible) { throw new IllegalStateException(impossible); }
    }
    private void deliverFile(Uri uri) {
        new Thread(() -> {
            try {
                org.json.JSONObject ignored;
                java.io.InputStream in = getContentResolver().openInputStream(uri);
                if (in == null) { replyFile("error", null, 0, "无法打开文件"); return; }
                java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                byte[] buffer = new byte[8192]; int n;
                while ((n = in.read(buffer)) != -1) {
                    if (out.size() + n > 16 * 1024 * 1024) { in.close(); replyFile("error", null, 0, "文件超过 16 MiB"); return; }
                    out.write(buffer, 0, n);
                }
                in.close();
                String name = "file.xls";
                try (android.database.Cursor c = getContentResolver().query(uri, null, null, null, null)) {
                    if (c != null && c.moveToFirst()) {
                        int i = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                        if (i >= 0) name = String.valueOf(c.getString(i));
                    }
                } catch (RuntimeException ignoredQuery) { }
                final String encoded = android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP);
                final String finalName = name; final long finalSize = out.size();
                final String json = new org.json.JSONObject()
                        .put("state", "ok").put("name", finalName).put("size", finalSize).put("base64", encoded).toString();
                runOnUiThread(() -> {
                    replyFile("ok", finalName, finalSize, encoded);
                    try { web.evaluateJavascript("window.WeiranFile&&window.WeiranFile(" + json + ")", null); }
                    catch (RuntimeException bridgeGone) { }
                });
            } catch (Exception error) {
                runOnUiThread(() -> replyFile("error", null, 0, String.valueOf(error.getMessage())));
            }
        }).start();
    }
    private void connectReminders(WebView view, String url) {
        if (!START.equals(url) || !START.equals(view.getUrl())) return;
        WebMessagePort[] ports=view.createWebMessageChannel(); reminderPort=ports[0];
        reminderPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort p,WebMessage message) {
                if (p!=reminderPort || !START.equals(view.getUrl())) return;
                try {
                    org.json.JSONObject body=new org.json.JSONObject(message.getData());
                    if (body.has("settings")) {
                        Intent settings;
                        if ("exact".equals(body.optString("settings")) && android.os.Build.VERSION.SDK_INT>=31 && !CountdownReminders.exact(MainActivity.this))
                            settings=new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName()));
                        else if ("notifications".equals(body.optString("settings")))
                            settings=new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName()));
                        else { reminderStatus(); return; }
                        startActivity(settings); return;
                    }
                    org.json.JSONArray rows=body.getJSONArray("rows");
                    CountdownReminders.replace(MainActivity.this,rows);
                    if (rows.length()==0) { p.postMessage(new WebMessage("")); return; }
                    if (body.optBoolean("ask") && android.os.Build.VERSION.SDK_INT>=33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED && !requestingNotifications) {
                        requestingNotifications=true; requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},REQUEST_NOTIFY);
                    } else reminderStatus();
                } catch (RuntimeException|org.json.JSONException e) { p.postMessage(new WebMessage("提醒同步或设置打开失败，请重试。")); }
            }
        });
        view.postWebMessage(new WebMessage("xingke.reminders.v1",new WebMessagePort[]{ports[1]}),Uri.parse("https://"+HOST));
    }
    private final WeatherApi weather = new WeatherApi();
    private final QuoteApi quote = new QuoteApi();
    private final ReleaseUpdates updates = new ReleaseUpdates();
    private boolean pageReady, showSchedule;
    private String pendingCourse;
    private int pendingCourseIndex = -1;
    private ValueCallback<Uri[]> selectedFile;
    private static final int PICK_TIMETABLE = 801;
    private static final int PICK_NATIVE_FILE = 802;
    private WebMessagePort filePort;
    /** Android 12+ needs a special toggle for exact alarms; ask once, then respect the choice. */
    private void ensureExactAlarmAccess() {
        if (android.os.Build.VERSION.SDK_INT < 31) return;
        android.app.AlarmManager am = getSystemService(android.app.AlarmManager.class);
        if (am == null || am.canScheduleExactAlarms()) return;
        android.content.SharedPreferences prefs = getSharedPreferences("weiran.permissions", MODE_PRIVATE);
        if (prefs.getBoolean("exact_asked", false)) return;
        prefs.edit().putBoolean("exact_asked", true).apply();
        new android.app.AlertDialog.Builder(this)
                .setTitle(R.string.perm_exact_title)
                .setMessage(R.string.perm_exact_body)
                .setPositiveButton(R.string.perm_exact_open, (dialog, which) -> {
                    try {
                        startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                                android.net.Uri.parse("package:" + getPackageName())));
                    } catch (RuntimeException ignored) { }
                })
                .setNegativeButton(R.string.perm_later, null)
                .show();
    }

    @Override protected void onResume() {
        super.onResume();
        ensureExactAlarmAccess();
        // Re-attach every web channel after the activity returns to the foreground:
        // a widget pinned while the app was backgrounded otherwise waits for data.
        if (pageReady && web != null) {
            String url = web.getUrl();
            try { connectWidget(web, url); } catch (RuntimeException ignored) { }
            try { connectFilePicker(web, url); } catch (RuntimeException ignored) { }
            try { TodayWidget.refreshAll(this); } catch (RuntimeException ignored) { }
        }
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == PICK_NATIVE_FILE) {
            if (result == RESULT_OK && data != null && data.getData() != null) deliverFile(data.getData());
            else replyFile("error", null, 0, "已取消选择");
            return;
        }
        if (code != PICK_TIMETABLE || selectedFile == null) return;
        Uri file = result == RESULT_OK && data != null ? data.getData() : null;
        ValueCallback<Uri[]> done = selectedFile; selectedFile = null;
        done.onReceiveValue(file != null && START.equals(web.getUrl()) && "content".equals(file.getScheme()) ? new Uri[]{file} : null);
    }

    private void consumeShortcut() {
        if ((showSchedule || showAgenda) && pageReady && START.equals(web.getUrl())) {
            showSchedule = false;
            web.evaluateJavascript(showAgenda ? "window.show && window.show('agenda')" : "window.show && window.show('schedule')", null); showAgenda=false;
            if (pendingCourse != null) {
                String json = pendingCourse; int index=pendingCourseIndex;
                pendingCourse = null; pendingCourseIndex=-1;
                web.postDelayed(() -> showCourseDetails(json,index), 350);
            }
        }
    }
    private void showCourseDetails(String raw, int index) {
        try {
            org.json.JSONObject c = WidgetCourseIntent.validate(raw, index);
            String name=c.getString("name"), date=c.getString("displayDate"), room=c.optString("room");
            int start=c.getInt("start"), end=c.getInt("end");
            String time=c.optString("timeDisplay");
            if(time.isEmpty()) time=getString(R.string.wdg_no_time);
            String location=room.isEmpty()?getString(R.string.wdg_no_room):room;
            new android.app.AlertDialog.Builder(this).setTitle(name)
                    .setMessage(getString(R.string.wdg_course_date, date)+"\n"+getString(R.string.wdg_course_period,start,end)+" · "+time+"\n"+location)
                    .setPositiveButton(android.R.string.ok,null).show();
        } catch (org.json.JSONException | RuntimeException ignored) { }
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent); showAgenda=intent.getBooleanExtra("showAgenda",false);
        showSchedule = intent.getBooleanExtra("showSchedule", false);
        pendingCourse=intent.getStringExtra("showCourse");pendingCourseIndex=intent.getIntExtra("showCourseIndex",-1);
        showSchedule = showSchedule || pendingCourse != null || intent.getBooleanExtra("widgetCourseTemplate",false);
        consumeShortcut();
    }

    private boolean widgetAnswered;
    private void postWidgetChannel(WebView view, WebMessagePort pagePort) {
        view.postWebMessage(new WebMessage("xingke.widget.v1", new WebMessagePort[]{pagePort}), Uri.parse("https://" + HOST));
    }
    private void closeWidgetPort() {
        if (reminderPort != null) { reminderPort.close(); reminderPort=null; }
        if (widgetPort != null) { widgetPort.close(); widgetPort = null; }
    }

    // Transfer a one-purpose port to the packaged top-level page only, not to every frame.
    private void connectWidget(WebView view, String url) {
        if (!START.equals(url)) return;
        closeWidgetPort();
        WebMessagePort[] ports = view.createWebMessageChannel();
        widgetPort = ports[0];
        widgetPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort port, WebMessage message) {
                if (port != widgetPort) return;
                widgetAnswered = true;
                if ("pin".equals(message.getData())) TodayWidget.requestPin(MainActivity.this);
                else if ("pin:compact".equals(message.getData())) TodayWidget.requestPin(MainActivity.this,"compact");
                else if ("pin:detail".equals(message.getData())) TodayWidget.requestPin(MainActivity.this,"detail");
                else if ("pin:timeline".equals(message.getData())) TodayWidget.requestPin(MainActivity.this,"timeline");
                else if ("pin:timeline-detail".equals(message.getData())) TodayWidget.requestPin(MainActivity.this,"timeline-detail");
                else if ("file:port".equals(message.getData())) { try { connectFilePicker(view, view.getUrl()); } catch (RuntimeException ignored) { } }
                else TodayWidget.sync(MainActivity.this, message.getData());
            }
        });
        postWidgetChannel(view, ports[1]);
        // If the page never answers (slow WebView, listener not ready), post once more.
        view.postDelayed(() -> {
            if (widgetPort == null) return;
            if (!widgetAnswered) {
                try { postWidgetChannel(view, view.createWebMessageChannel()[1]); } catch (RuntimeException ignored) { }
            }
        }, 900);
    }

    private static boolean local(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getEncodedAuthority())
                && uri.getPath() != null && uri.getPath().startsWith("/assets/");
    }

    private static WebResourceResponse denied() {
        return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", null,
                new ByteArrayInputStream(new byte[0]));
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (android.os.Build.VERSION.SDK_INT >= 31) {
            getSplashScreen().setOnExitAnimationListener(splash -> {
                android.view.View icon = splash.getIconView();
                icon.animate().alpha(0f).setDuration(120L).withEndAction(splash::remove).start();
            });
        }
        // Ask for the notification permission on first launch instead of waiting for the web layer.
        if (state == null && android.os.Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestingNotifications = true;
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFY);
        }
        showSchedule = getIntent().getBooleanExtra("showSchedule", false) && state == null;
        showAgenda = getIntent().getBooleanExtra("showAgenda",false) && state==null;
        if(state==null){pendingCourse=getIntent().getStringExtra("showCourse");pendingCourseIndex=getIntent().getIntExtra("showCourseIndex",-1);showSchedule=showSchedule||pendingCourse!=null;}
        web = new WebView(this);
        web.setBackgroundColor(getResources().getColor(R.color.xk_base));
        ScreenInsets.setContentView(this, web);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setDomStorageEnabled(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // A WebChromeClient enables WebView's standard alert/confirm/prompt dialogs.
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!START.equals(view.getUrl())) {callback.onReceiveValue(null); return true;}
                if (selectedFile != null) selectedFile.onReceiveValue(null);
                selectedFile = callback;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try {startActivityForResult(pick, PICK_TIMETABLE);} catch (ActivityNotFoundException e) {selectedFile=null;callback.onReceiveValue(null);}
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                pageReady = false; closeWidgetPort(); closeFilePort(); weather.detach(); quote.detach(); updates.detach();
            }
            @Override public void onPageFinished(WebView view, String url) {
                pageReady = START.equals(url) && START.equals(view.getUrl());
                // Every channel is independent: a failure in one must not leave the
                // widget without its payload (that shows as a permanent "loading").
                try { connectWidget(view, url); } catch (RuntimeException ignored) { }
                try { connectReminders(view, url); } catch (RuntimeException ignored) { }
                try { connectFilePicker(view, url); } catch (RuntimeException ignored) { }
                try { weather.attach(view, url, START, HOST); } catch (RuntimeException ignored) { }
                try { quote.attach(view, url, START, HOST); } catch (RuntimeException ignored) { }
                try { updates.attach(view, url, START, HOST); } catch (RuntimeException ignored) { }
                if (pageReady) view.postWebMessage(new WebMessage(AppSurfaces.paletteMessage(MainActivity.this)), Uri.parse("https://" + HOST));
                if (pageReady) view.postWebMessage(new WebMessage("xingke.root-theme.v1:" + hasVisibleSuMarker()), Uri.parse("https://" + HOST));
                consumeShortcut();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (req.isForMainFrame() && req.hasGesture() && START.equals(view.getUrl()) && "xingke:import".equals(uri.toString())) {
                    try {
                        startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                                .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_NATIVE_FILE);
                    } catch (ActivityNotFoundException missing) { replyFile("error", null, 0, "没有可用的文件选择器"); }
                    return true;
                }
                if (req.isForMainFrame() && req.hasGesture() && START.equals(view.getUrl()) && "xingke:study".equals(uri.toString())) { startActivity(new Intent(MainActivity.this, StudyAiActivity.class)); return true; }
                if (req.isForMainFrame() && req.hasGesture() && START.equals(view.getUrl()) && "xingke:device".equals(uri.toString())) { startActivity(new Intent(MainActivity.this,DeviceInfoActivity.class)); return true; }
                if (req.isForMainFrame() && req.hasGesture() && START.equals(view.getUrl()) && "xingke:card-snapshot".equals(uri.toString())) { startActivity(new Intent(MainActivity.this, CardSnapshotActivity.class)); return true; }
                if (local(uri)) return false;
                if (req.isForMainFrame() && "https".equals(uri.getScheme()) && uri.getHost() != null
                        && !HOST.equalsIgnoreCase(uri.getHost())) {
                    try {
                        ServiceLauncher.open(MainActivity.this, uri);
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(MainActivity.this, "未找到可打开链接的浏览器", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (!local(uri) || !"GET".equals(req.getMethod())) return denied();
                String name = uri.getPath().substring("/assets/".length());
                for (String segment : name.split("/", -1)) {
                    if (segment.isEmpty() || segment.equals(".") || segment.equals("..") || segment.indexOf('\\') >= 0 || segment.indexOf('\0') >= 0) return denied();
                }
                String ext = MimeTypeMap.getFileExtensionFromUrl(uri.getEncodedPath()).toLowerCase(Locale.ROOT);
                String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                if ("js".equals(ext)) mime = "application/javascript";
                if ("css".equals(ext)) mime = "text/css";
                if ("html".equals(ext)) mime = "text/html";
                try {
                    return new WebResourceResponse(mime == null ? "application/octet-stream" : mime,
                            mime != null && (mime.startsWith("text/") || mime.equals("application/javascript")) ? "UTF-8" : null,
                            getAssets().open(name));
                } catch (IOException ignored) { return denied(); }
            }
        });
        web.loadUrl(START);
    }
    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
    @Override protected void onDestroy() {
        weather.close(); quote.close(); updates.close(); closeWidgetPort();
        ((android.view.ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
