package org.hmustudent.pocket;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayInputStream;

/** Remote websites only. Runs in :services without timetable assets or native ports. */
public final class ServiceBrowserActivity extends Activity {
    private android.content.Context chrome; // Keep the remote WebView on its original Activity context.
    private static boolean profileReady;
    private WebView web;
    private TextView domain, note;
    private ProgressBar progress;
    private Button back, forward, refresh, retry;
    private LinearLayout notice;
    private FrameLayout content;
    private String current;
    private boolean failed;
    private Button snapshot;
    private boolean committed, resumed, snapshotBusy;
    private long pageRevision;

    private boolean cardPage() {
        return web != null && committed && !failed && notice.getVisibility() == View.GONE
                && CardSnapshotOrigin.trusted(current) && current.equals(web.getUrl());
    }
    private boolean captureAllowed(long revision) {
        if (!resumed || isFinishing() || isDestroyed() || pageRevision != revision || !cardPage() || !web.isShown()) return false;
        if ((getWindow().getAttributes().flags & android.view.WindowManager.LayoutParams.FLAG_SECURE) != 0) return false;
        if (Build.VERSION.SDK_INT >= 35 && web.getContentSensitivity() == View.CONTENT_SENSITIVITY_SENSITIVE) return false;
        android.app.admin.DevicePolicyManager policy = getSystemService(android.app.admin.DevicePolicyManager.class);
        try { return policy != null && !policy.getScreenCaptureDisabled(null); }
        catch (SecurityException restricted) { return false; }
    }
    private void snapshotMenu() {
        if (!cardPage() || snapshotBusy) return;
        final long revision = pageRevision;
        new AlertDialog.Builder(chrome).setTitle(getString(R.string.browser_snapshot_title))
                .setMessage(getString(R.string.browser_snapshot_warning))
                .setPositiveButton(getString(R.string.browser_save), (d,w) -> capture(revision))
                .setNeutralButton(getString(R.string.browser_view), (d,w) -> { if (resumed && cardPage() && revision == pageRevision) startActivity(new Intent(this, CardSnapshotActivity.class)); })
                .setNegativeButton(getString(R.string.nav_cancel),null).show();
    }
    private android.graphics.Rect visibleWebRect() {
        android.graphics.Rect rect = new android.graphics.Rect();
        // Root coordinates do not include the document's WebView scroll offset.
        if (!web.getGlobalVisibleRect(rect) || rect.isEmpty()) return null;
        int[] pos = new int[2]; web.getRootView().getLocationInWindow(pos); rect.offset(pos[0],pos[1]); return rect;
    }
    private void capture(long revision) {
        if (snapshotBusy || !captureAllowed(revision)) { toast(getString(R.string.browser_changed)); return; }
        android.graphics.Rect rect = visibleWebRect();
        if (rect == null) { toast(getString(R.string.browser_no_area)); return; }
        float scale = Math.min(1f, CardSnapshotStore.MAX_SIDE / (float)Math.max(rect.width(),rect.height()));
        long capturedAt = System.currentTimeMillis();
        try {
            Bitmap bitmap = Bitmap.createBitmap(Math.max(1, Math.round(rect.width()*scale)), Math.max(1, Math.round(rect.height()*scale)), Bitmap.Config.ARGB_8888);
            snapshotBusy = true; syncNavigation();
            // Copy composited visible window pixels, never redraw protected views or offscreen DOM.
            android.view.PixelCopy.request(getWindow(), rect, bitmap, result -> {
                if (result != android.view.PixelCopy.SUCCESS || !captureAllowed(revision) || !rect.equals(visibleWebRect())) {
                    bitmap.recycle(); finishCapture(getString(R.string.browser_changed)); return;
                }
                CardSnapshotStore store = new CardSnapshotStore(this);
                CardSnapshotStore.IO.execute(() -> {
                    boolean saved = false;
                    try { store.save(bitmap, capturedAt); saved = true; }
                    catch (java.io.IOException | RuntimeException | OutOfMemoryError ignored) { }
                    finally { bitmap.recycle(); }
                    final String message = saved ? getString(R.string.browser_saved) : getString(R.string.browser_failed);
                    runOnUiThread(() -> finishCapture(message));
                });
            }, new android.os.Handler(getMainLooper()));
        } catch (IllegalArgumentException | IllegalStateException | OutOfMemoryError error) { finishCapture(getString(R.string.browser_failed)); }
    }
    private void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_SHORT).show(); }
    private void finishCapture(String message) {
        snapshotBusy = false;
        if (!isDestroyed() && !isFinishing()) { syncNavigation(); if (resumed) toast(message); }
    }
    // Sample native progress without installing a chrome client or enabling its dialogs.
    private final Runnable sampleProgress = new Runnable() {
        @Override public void run() {
            if (web == null || failed || progress.getVisibility() != View.VISIBLE) return;
            progress.setProgress(web.getProgress());
            progress.postDelayed(this, 160);
        }
    };

    private static WebResourceResponse filter(WebResourceRequest request) {
        if (ServiceLauncher.remoteHost(request.getUrl().toString()) != null) return null;
        return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", null,
                new ByteArrayInputStream(new byte[0]));
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        String initial = getIntent().getDataString();
        if (ServiceLauncher.remoteHost(initial) == null) { finish(); return; }
        chrome = new android.view.ContextThemeWrapper(this, R.style.XingkeMain);
        buildChrome();
        showDomain(initial);
        syncNavigation();
        if (Build.VERSION.SDK_INT < 28) {
            note.setText(getString(R.string.browser_unsupported));
            notice.setVisibility(View.VISIBLE);
            return;
        }
        // Must precede ALL WebView APIs in this private process (once per process, not per visit).
        if (!profileReady) {
            WebView.setDataDirectorySuffix("campus_services");
            profileReady = true;
        }
        ServiceWorkerController workers = ServiceWorkerController.getInstance();
        workers.getServiceWorkerWebSettings().setAllowFileAccess(false);
        workers.getServiceWorkerWebSettings().setAllowContentAccess(false);
        workers.setServiceWorkerClient(new ServiceWorkerClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) { return filter(request); }
        });
        web = new WebView(this);
        content.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(true); // No window creation, file or permission grants.
        settings.setGeolocationEnabled(false);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return ServiceLauncher.remoteHost(request.getUrl().toString()) == null;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return filter(request);
            }
            @Override public void onPageStarted(WebView view, String url, Bitmap icon) {
                if (view != web) return;
                if (ServiceLauncher.remoteHost(url) == null) { view.stopLoading(); finish(); return; }
                // Hide old pixels before labeling the new destination, including redirects.
                view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
                pageRevision++;
                committed = false;
                failed = false;
                note.setText(getString(R.string.browser_connect));
                retry.setVisibility(View.GONE);
                notice.setVisibility(View.VISIBLE);
                progress.setVisibility(View.VISIBLE);
                progress.removeCallbacks(sampleProgress);
                sampleProgress.run();
                showDomain(url);
                syncNavigation();
            }
            @Override public void onPageCommitVisible(WebView view, String url) {
                if (web != view || failed || !url.equals(view.getUrl()) || ServiceLauncher.remoteHost(url) == null) return;
                showDomain(url);
                committed = true;
                notice.setVisibility(View.GONE);
                view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
                syncNavigation();
            }
            @Override public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
                if (web == view && !failed && url.equals(view.getUrl())) showDomain(url);
                syncNavigation();
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (view == web && url.equals(view.getUrl())) progress.setVisibility(View.INVISIBLE);
                syncNavigation();
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                showFailure(view, request, getString(R.string.browser_net_error));
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                showFailure(view, request, getString(R.string.browser_http, response.getStatusCode()));
            }
        });
        web.loadUrl(initial);
    }

    private int dp(int n) { return Math.round(getResources().getDisplayMetrics().density * n); }

    private void buildChrome() {
        getWindow().setStatusBarColor(getColor(R.color.xk_accent));
        getWindow().setNavigationBarColor(getColor(R.color.xk_accent));
        LinearLayout root = new LinearLayout(chrome);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(getColor(R.color.xk_base));
        ScreenInsets.setContentView(this, root);
        LinearLayout header = new LinearLayout(chrome);
        header.setBackgroundColor(getColor(R.color.xk_surface));
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(12), dp(4), dp(6), dp(4));
        root.addView(header, -1, -2);
        domain = new TextView(chrome);
        GradientDrawable capsule = new GradientDrawable();
        capsule.setColor(getColor(R.color.xk_container));
        capsule.setCornerRadius(dp(32));
        domain.setBackground(capsule);
        domain.setGravity(Gravity.CENTER_VERTICAL);
        domain.setMinHeight(dp(48));
        domain.setPadding(dp(16), dp(4), dp(16), dp(4));
        domain.setTextColor(getColor(R.color.xk_ink));
        domain.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        domain.setTextSize(16);
        domain.setSingleLine(true);
        domain.setTextDirection(View.TEXT_DIRECTION_LTR);
        domain.setEllipsize(TextUtils.TruncateAt.START); // Keep the host suffix visible.
        domain.setOnClickListener(v -> new AlertDialog.Builder(chrome).setTitle(getString(R.string.nav_domain))
                .setMessage(domain.getText()).setPositiveButton(getString(R.string.nav_close), null).show());
        domain.setFocusable(true);
        header.addView(domain, new LinearLayout.LayoutParams(0, -2, 1));
        snapshot = button(getString(R.string.nav_snapshot), v -> snapshotMenu());
        snapshot.setContentDescription(getString(R.string.nav_snapshot_desc));
        snapshot.setVisibility(View.GONE);
        header.addView(snapshot);
        header.addView(button(getString(R.string.nav_close), v -> finish()));
        progress = new ProgressBar(chrome, null, android.R.attr.progressBarStyleHorizontal);
        progress.setProgressTintList(ColorStateList.valueOf(getColor(R.color.xk_accent)));
        progress.setContentDescription(getString(R.string.nav_progress));
        progress.setVisibility(View.INVISIBLE);
        root.addView(progress, -1, dp(3));
        content = new FrameLayout(chrome);
        root.addView(content, new LinearLayout.LayoutParams(-1, 0, 1));
        notice = new LinearLayout(chrome);
        notice.setOrientation(LinearLayout.VERTICAL);
        notice.setBackgroundColor(getColor(R.color.xk_base));
        notice.setClickable(true); // Consume touches instead of forwarding to the obscured page.
        notice.setGravity(Gravity.CENTER);
        notice.setPadding(dp(24), 0, dp(24), 0);
        note = new TextView(chrome);
        note.setGravity(Gravity.CENTER);
        note.setTextColor(getColor(R.color.xk_ink));
        note.setTextSize(16);
        note.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        notice.addView(note);
        retry = button(getString(R.string.nav_retry), v -> reloadPage());
        retry.setVisibility(View.GONE);
        notice.addView(retry);
        notice.setVisibility(View.GONE);
        content.addView(notice, -1, -1);
        LinearLayout bar = new LinearLayout(chrome);
        bar.setElevation(dp(3));
        bar.setBackgroundColor(getColor(R.color.xk_surface));
        root.addView(bar, -1, -2);
        back = button(getString(R.string.nav_browser_back), v -> { if (web != null && web.canGoBack()) web.goBack(); });
        forward = button(getString(R.string.nav_forward), v -> { if (web != null && web.canGoForward()) web.goForward(); });
        refresh = button(getString(R.string.nav_refresh), v -> reloadPage());
        for (Button b : new Button[]{back, forward, refresh, button(getString(R.string.nav_external), v -> openExternal())}) {
            bar.addView(b, new LinearLayout.LayoutParams(0, -2, 1));
        }
    }

    private Button button(String label, View.OnClickListener action) {
        Button b = new Button(chrome, null, android.R.attr.borderlessButtonStyle);
        b.setText(label);
        b.setMinHeight(dp(48));
        b.setMinWidth(dp(48));
        b.setPadding(dp(4), 0, dp(4), 0);
        b.setTextColor(ColorStateList.valueOf(getColor(R.color.xk_accent)));
        b.setTextSize(14);
        b.setOnClickListener(action);
        return b;
    }

    private void syncNavigation() {
        setAvailable(back, web != null && web.canGoBack());
        setAvailable(forward, web != null && web.canGoForward());
        setAvailable(refresh, web != null);
        snapshot.setVisibility(cardPage() ? View.VISIBLE : View.GONE);
        setAvailable(snapshot, !snapshotBusy);
    }

    private void setAvailable(Button b, boolean enabled) {
        b.setEnabled(enabled);
        b.setAlpha(enabled ? 1f : .42f);
    }

    private void showDomain(String url) {
        String host = ServiceLauncher.remoteHost(url);
        if (host == null) return;
        if (!url.equals(current)) pageRevision++;
        current = url;
        int port = Uri.parse(url).getPort();
        String origin = port >= 0 && port != 443 ? host + ":" + port : host;
        domain.setText(origin);
        domain.setContentDescription(getString(R.string.nav_domain_desc, origin));
        setTitle(origin);
    }

    private void showFailure(WebView view, WebResourceRequest request, String message) {
        if (web != view || !request.isForMainFrame()) return;
        String url = request.getUrl().toString();
        if (ServiceLauncher.remoteHost(url) == null || (!url.equals(current) && !url.equals(view.getUrl()))) return;
        failed = true;
        view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        showDomain(url);
        progress.setVisibility(View.INVISIBLE);
        note.setText(message);
        retry.setVisibility(View.VISIBLE);
        notice.setVisibility(View.VISIBLE);
        syncNavigation();
    }

    private void reloadPage() {
        if (web == null || ServiceLauncher.remoteHost(current) == null) return;
        if (failed) web.loadUrl(current); else web.reload();
    }

    private void openExternal() {
        if (ServiceLauncher.remoteHost(current) == null) return;
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(current)).addCategory(Intent.CATEGORY_BROWSABLE);
        try { startActivity(Intent.createChooser(open, getString(R.string.nav_choose_app))); }
        catch (ActivityNotFoundException | SecurityException e) {
            Toast.makeText(this, getString(R.string.nav_no_app), Toast.LENGTH_SHORT).show();
        }
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
    @Override protected void onPause() {
        resumed = false;
        pageRevision++;
        if (web != null) {
            progress.removeCallbacks(sampleProgress);
            web.onPause(); CookieManager.getInstance().flush();
        }
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (web != null) {
            web.onResume();
            progress.removeCallbacks(sampleProgress);
            sampleProgress.run();
        }
    }
    @Override protected void onDestroy() {
        if (web != null) {
            ((ViewGroup)web.getParent()).removeView(web);
            web.stopLoading(); web.destroy(); web = null;
        }
        super.onDestroy();
    }
}
