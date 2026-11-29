package org.hmustudent.pocket;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Insets;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.FrameLayout;

/** One owner for bar, notch and keyboard space; individual screens keep their own padding. */
final class ScreenInsets {
    private ScreenInsets() {}

    static void setContentView(Activity activity, View content) {
        if (Build.VERSION.SDK_INT < 30) {
            activity.setContentView(content); // Legacy decor already fits system windows.
            return;
        }
        Window window = activity.getWindow();
        window.setDecorFitsSystemWindows(false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        window.setStatusBarContrastEnforced(false);
        window.setNavigationBarContrastEnforced(false);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        FrameLayout frame = new FrameLayout(activity);
        int background = activity.getColor(R.color.xk_base);
        frame.setBackgroundColor(background);
        frame.addView(content);
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            // getInsets takes the maximum for each edge, not nav bar + keyboard height.
            Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return WindowInsets.CONSUMED;
        });
        activity.setContentView(frame);
        int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        WindowInsetsController controller = window.getInsetsController();
        if (controller != null) controller.setSystemBarsAppearance(Color.luminance(background) > .5f ? mask : 0, mask);
        frame.requestApplyInsets();
    }
}
