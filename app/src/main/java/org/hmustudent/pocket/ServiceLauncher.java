package org.hmustudent.pocket;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

public final class ServiceLauncher {
    private ServiceLauncher() {}

    // Parse strictly before giving a URL to Chromium. A local asset origin (including
    // its trailing-dot spelling) must never become a remote browsing destination.
    static String remoteHost(String url) {
        if (url == null) return null;
        try {
            URI parsed = new URI(url);
            String host = parsed.getHost();
            if (!"https".equals(parsed.getScheme()) || host == null || parsed.getRawUserInfo() != null) return null;
            host = host.toLowerCase(Locale.ROOT);
            if (host.endsWith(".")) host = host.substring(0, host.length() - 1);
            if (host.equals("appassets.androidplatform.net") || host.endsWith(".appassets.androidplatform.net")) return null;
            return host;
        } catch (URISyntaxException ignored) { return null; }
    }

    public static void open(Activity activity, Uri uri) {
        String host = remoteHost(uri == null ? null : uri.toString());
        if (host == null) return;
        if ("client".equals(uri.getFragment())) {
            String pkg = null;
            switch (host) {
                case "www.taobao.com": pkg = "com.taobao.taobao"; break;
                case "www.yuketang.cn": case "xjzx.hrbmu.edu.cn": pkg = "com.tencent.mm"; break;
                case "www.chaoxing.com": pkg = "com.chaoxing.mobile"; break;
                case "www.zhihuishu.com": pkg = "com.able.wisdomtree"; break;
                case "www.5idream.net": pkg = "com.jingcai.apps.iam"; break;
            }
            if (pkg != null) {
                Intent launch = activity.getPackageManager().getLaunchIntentForPackage(pkg);
                if (launch != null) try { activity.startActivity(launch); return; }
                catch (ActivityNotFoundException | SecurityException ignored) { }
                Toast.makeText(activity, "未找到可用客户端，打开官方网页", Toast.LENGTH_SHORT).show();
            }
            uri = uri.buildUpon().fragment(null).build();
        }
        activity.startActivity(new Intent(activity, ServiceBrowserActivity.class).setData(uri));
    }
}
