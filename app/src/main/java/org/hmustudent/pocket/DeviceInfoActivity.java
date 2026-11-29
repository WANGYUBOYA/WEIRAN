package org.hmustudent.pocket;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.StatFs;
import android.webkit.WebView;
import android.widget.*;
import java.io.File;

/** Read-only local compatibility report. No shell, root request or telemetry. */
public final class DeviceInfoActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        setTheme(R.style.XingkeMain);
        super.onCreate(state);
        ScrollView scroll = new ScrollView(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int gap = AppSurfaces.dp(this, 16);
        box.setPadding(gap, gap, gap, gap);
        scroll.addView(box);
        ScreenInsets.setContentView(this, scroll);
        TextView title = new TextView(this);
        title.setText(getString(R.string.diag_title)); AppSurfaces.heading(title); box.addView(title);
        boolean visible = false;
        for (String path : new String[]{"/system/bin/su", "/system/xbin/su", "/sbin/su"}) visible |= new File(path).exists();
        String ver = getString(R.string.diag_unreported);
        if (Build.VERSION.SDK_INT >= 26) {
            PackageInfo pi = WebView.getCurrentWebViewPackage();
            if (pi != null) ver = pi.packageName + " · " + pi.versionName;
        }
        String pin = Build.VERSION.SDK_INT >= 26 && AppWidgetManager.getInstance(this).isRequestPinAppWidgetSupported()
                ? getString(R.string.diag_pin) : getString(R.string.diag_picker);
        TextView report = new TextView(this);
        report.setTextIsSelectable(true); report.setTextSize(16); AppSurfaces.card(report);
        report.setText(getString(R.string.diag_report,
                Build.VERSION.RELEASE, Build.VERSION.SDK_INT, ver, pin, new StatFs(getFilesDir().getPath()).getAvailableBytes()/1073741824d,
                visible ? getString(R.string.diag_visible) : getString(R.string.diag_hidden)));
        box.addView(report);
        Button close = new Button(this); close.setText(getString(R.string.nav_home)); close.setOnClickListener(v -> finish()); box.addView(close);
    }
}
