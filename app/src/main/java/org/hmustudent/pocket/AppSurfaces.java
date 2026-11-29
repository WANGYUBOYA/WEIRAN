package org.hmustudent.pocket;

import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.widget.TextView;
import java.util.Locale;

/** Semantic color resources resolve against the current OS palette and night mode. */
final class AppSurfaces {
    private AppSurfaces() {}
    static int dp(Context c, int units) {
        return Math.round(c.getResources().getDisplayMetrics().density * units);
    }
    static void card(View view) {
        Context c = view.getContext();
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(c.getColor(R.color.xk_surface));
        shape.setCornerRadius(dp(c, 18));
        shape.setStroke(dp(c, 1), c.getColor(R.color.xk_edge));
        view.setBackground(shape);
        int pad = dp(c, 16);
        view.setPadding(pad, pad, pad, pad);
    }
    static void heading(TextView v) {
        v.setTextSize(24);
        v.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        v.setTextColor(v.getContext().getColor(R.color.xk_ink));
        v.setPadding(0, dp(v.getContext(), 8), 0, dp(v.getContext(), 12));
    }
    static String paletteMessage(Context c) {
        boolean dark = (c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        StringBuilder message = new StringBuilder("xingke.palette.v1:").append(dark ? "dark" : "light");
        for (int id : new int[]{R.color.xk_base, R.color.xk_surface, R.color.xk_container,
                R.color.xk_ink, R.color.xk_muted, R.color.xk_accent, R.color.xk_on_accent, R.color.xk_edge}) {
            message.append(String.format(Locale.ROOT, ":#%06x", c.getColor(id) & 0xffffff));
        }
        return message.toString();
    }
}
