package org.hmustudent.pocket;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.*;
import java.io.IOException;
import java.text.DateFormat;
import java.util.Date;

/** Offline viewer. Never accepts image paths, URLs, or caller-supplied content. */
public final class CardSnapshotActivity extends Activity {
    private CardSnapshotStore store;
    private ImageView image;
    private TextView status;
    private Button delete;
    private int generation;

    @Override public void onCreate(Bundle state) {
        setTheme(R.style.XingkeMain);
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        store = new CardSnapshotStore(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = Math.round(16 * getResources().getDisplayMetrics().density);
        root.setPadding(pad,pad,pad,pad);
        TextView title = new TextView(this); AppSurfaces.heading(title); title.setText(getString(R.string.snapshot_title)); root.addView(title);
        TextView warning = new TextView(this); AppSurfaces.card(warning); warning.setText(getString(R.string.snapshot_warning)); root.addView(warning);
        status = new TextView(this); status.setPadding(0,pad,0,pad); status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE); root.addView(status);
        image = new ImageView(this); image.setContentDescription(getString(R.string.snapshot_image)); image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        root.addView(image, new LinearLayout.LayoutParams(-1,0,1));
        LinearLayout bar = new LinearLayout(this); bar.setGravity(Gravity.END); root.addView(bar);
        delete = new Button(this); delete.setText(getString(R.string.snapshot_delete)); delete.setEnabled(false); bar.addView(delete);
        delete.setOnClickListener(v -> new AlertDialog.Builder(this).setTitle(getString(R.string.snapshot_confirm)).setMessage(getString(R.string.snapshot_irreversible))
                .setNegativeButton(getString(R.string.nav_cancel),null).setPositiveButton(getString(R.string.nav_delete),(d,w) -> remove()).show());
        Button close = new Button(this); close.setText(getString(R.string.nav_back)); bar.addView(close); close.setOnClickListener(v -> finish());
        ScreenInsets.setContentView(this, root);
    }
    @Override protected void onResume() { super.onResume(); load(); }
    private boolean active(int ticket) { return ticket == generation && !isFinishing() && !isDestroyed(); }
    private void load() {
        int ticket = ++generation;
        image.setImageDrawable(null); delete.setEnabled(false); status.setText(getString(R.string.snapshot_loading));
        CardSnapshotStore.IO.execute(() -> {
            try {
                CardSnapshotStore.Entry entry = store.read();
                runOnUiThread(() -> {
                    if (!active(ticket)) return;
                    if (entry == null) { status.setText(getString(R.string.snapshot_empty)); return; }
                    String date = DateFormat.getDateTimeInstance().format(new Date(entry.time));
                    status.setText(getString(R.string.snapshot_saved_at, date)); image.setImageBitmap(entry.image); delete.setEnabled(true);
                });
            } catch (IOException | RuntimeException | OutOfMemoryError error) {
                runOnUiThread(() -> { if (active(ticket)) { status.setText(getString(R.string.snapshot_error)); delete.setEnabled(true); } });
            }
        });
    }
    private void remove() {
        int ticket = ++generation; delete.setEnabled(false);
        CardSnapshotStore.IO.execute(() -> {
            try { store.delete(); runOnUiThread(() -> { if (active(ticket)) load(); }); }
            catch (IOException | RuntimeException e) { runOnUiThread(() -> { if (active(ticket)) { status.setText(getString(R.string.snapshot_delete_error)); delete.setEnabled(true); } }); }
        });
    }
}
