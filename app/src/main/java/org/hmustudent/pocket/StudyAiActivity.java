package org.hmustudent.pocket;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.content.ClipboardManager;
import android.os.Build;
import android.os.Bundle;
import android.content.res.ColorStateList;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.text.Editable;
import android.text.TextWatcher;
import android.text.InputFilter;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.*;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

/** Standalone native screen. No Intent extras, history, file access or WebView bridge. */
public final class StudyAiActivity extends Activity {
    private enum Provider {
        OPENAI(R.string.ai_openai, "https://api.openai.com/v1/chat/completions", "gpt-4o-mini"),
        DEEPSEEK(R.string.ai_deepseek, "https://api.deepseek.com/chat/completions", "deepseek-v4-flash"),
        QWEN(R.string.ai_qwen, "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", "qwen-plus"),
        CUSTOM(R.string.ai_custom, "", "");
        final int label;
        final String endpoint, model;
        Provider(int label, String endpoint, String model) {
            this.label = label; this.endpoint = endpoint; this.model = model;
        }
    }
    private static final int[] TASKS = {R.string.ai_summary, R.string.ai_cards, R.string.ai_plan};
    private static final String[] INSTRUCTIONS = {
        "请仅根据用户提供的材料，用中文总结核心概念和要点。",
        "请仅根据用户提供的材料，生成中文问答复习卡，逐张列出问题和答案。",
        "请根据用户提供的材料制定分阶段中文复习计划，列出任务与自测方法。"
    };
    private static final int MAX_RESPONSE = 256 * 1024;
    private LinearLayout form, section, customFields, presetFields;
    private RadioGroup providers, tasks;
    private EditText key, customKey, customEndpoint, model, material;
    private TextView endpoint, status, result;
    private Button send, copy;
    private Provider selected;
    private volatile boolean closed;
    private volatile HttpsURLConnection active;

    @Override protected void onCreate(Bundle state) {
        setTheme(R.style.XingkeMain);
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        setTitle(getString(R.string.ai_title));
        ScrollView scroll = new ScrollView(this);
        if (Build.VERSION.SDK_INT >= 26) scroll.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        if (Build.VERSION.SDK_INT >= 29) scroll.setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS);
        scroll.setSaveFromParentEnabled(false);
        form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        int pad = (int)(16 * getResources().getDisplayMetrics().density + .5f);
        form.setPadding(pad, pad, pad, pad);
        scroll.addView(form);
        ScreenInsets.setContentView(this, scroll);
        scroll.setBackgroundColor(getColor(R.color.xk_base));
        section = form;
        AppSurfaces.heading(text(getString(R.string.ai_lab)));
        text(getString(R.string.ai_privacy));
        beginSection(getString(R.string.ai_credentials));
        providers = chips(java.util.Arrays.stream(Provider.values()).mapToInt(p -> p.label).toArray());
        LinearLayout providerSection = section;
        presetFields = group(section); section = presetFields;
        endpoint = text("");
        int password = InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD;
        customFields = group(providerSection); section = customFields;
        customEndpoint = field(getString(R.string.ai_endpoint), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI, 2048);
        section = providerSection;
        model = field(getString(R.string.ai_model), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS, 128);
        text(getString(R.string.ai_rekey));
        key = secretField(getString(R.string.ai_preset_key), password);
        customKey = secretField(getString(R.string.ai_custom_key), password);
        beginSection(getString(R.string.ai_task));
        tasks = chips(TASKS);
        material = field(getString(R.string.ai_material), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE, 120000);
        material.setMinLines(4);
        Button pick = button(getString(R.string.ai_pick_file));
        pick.setOnClickListener(v -> {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            try { startActivityForResult(intent, 4211); }
            catch (RuntimeException noPicker) { toast(getString(R.string.ai_no_picker)); }
        });
        send = button(getString(R.string.ai_review)); send.setOnClickListener(v -> confirm());
        beginSection(getString(R.string.ai_results));
        status = text(getString(R.string.ai_empty)); status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        result = text("");
        AppSurfaces.card(result);
        copy = button(getString(R.string.ai_copy)); copy.setEnabled(false);
        copy.setOnClickListener(v -> {
            ClipboardManager clipboard = (ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
            if (clipboard != null) {
                clipboard.setPrimaryClip(ClipData.newPlainText(getString(R.string.ai_clip), result.getText()));
                status.setText(getString(R.string.ai_copied));
            }
        });
        TextWatcher targetEdited = new TextWatcher() {
            public void beforeTextChanged(CharSequence s, int start, int count, int after) { }
            public void onTextChanged(CharSequence s, int start, int before, int count) { clearKeys(); }
            public void afterTextChanged(Editable s) { }
        };
        customEndpoint.addTextChangedListener(targetEdited);
        model.addTextChangedListener(targetEdited);
        select(Provider.OPENAI);
        providers.setOnCheckedChangeListener((g, id) -> select(Provider.values()[chipIndex(g)]));
    }
    private void select(Provider p) {
        if (selected == p) return;
        selected = p;
        clearKeys();
        customEndpoint.setText("");
        model.setText(p.model);
        endpoint.setText(p.endpoint);
        customFields.setVisibility(p == Provider.CUSTOM ? View.VISIBLE : View.GONE);
        presetFields.setVisibility(p == Provider.CUSTOM ? View.GONE : View.VISIBLE);
        ((View)customKey.getParent()).setVisibility(p == Provider.CUSTOM ? View.VISIBLE : View.GONE);
        ((View)key.getParent()).setVisibility(p == Provider.CUSTOM ? View.GONE : View.VISIBLE);
    }
    private void clearKeys() {
        key.getText().clear();
        customKey.getText().clear();
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != 4211 || result != Activity.RESULT_OK || data == null || data.getData() == null) return;
        Uri uri = data.getData();
        new Thread(() -> {
            String note;
            try {
                byte[] bytes = read(uri, 8 * 1024 * 1024);
                String name = queryName(uri);
                String body = textOf(bytes);
                note = "\n\n" + getString(R.string.ai_file_block, name) + "\n" + body;
            } catch (Exception error) { note = "\n\n" + getString(R.string.ai_file_failed, String.valueOf(error.getMessage())); }
            final String append = note;
            runOnUiThread(() -> {
                material.setText(material.getText().toString() + append);
                material.setSelection(Math.max(0, material.getText().length() - 1));
                toast(getString(R.string.ai_file_added));
            });
        }).start();
    }
    private byte[] read(Uri uri, int cap) throws java.io.IOException {
        java.io.InputStream in = null;
        try {
            in = context().getContentResolver().openInputStream(uri);
            if (in == null) throw new java.io.IOException(getString(R.string.ai_file_denied));
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] buffer = new byte[8192]; int n;
            while ((n = in.read(buffer)) != -1) { if (out.size() + n > cap) throw new java.io.IOException(getString(R.string.ai_file_too_big)); out.write(buffer, 0, n); }
            return out.toByteArray();
        } finally { if (in != null) try { in.close(); } catch (java.io.IOException ignored) { } }
    }
    private android.content.Context context() { return this; }
    private String queryName(Uri uri) {
        try (android.database.Cursor c = getContentResolver().query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) { int i = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME); if (i >= 0) return String.valueOf(c.getString(i)); }
        } catch (RuntimeException ignored) { }
        return "file";
    }
    private String textOf(byte[] bytes) {
        for (byte b : bytes) if (b == 0) return getString(R.string.ai_file_binary) + "\n" + android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP);
        try { return new String(bytes, "UTF-8"); } catch (java.io.UnsupportedEncodingException impossible) { return ""; }
    }
    private void toast(String message) { android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_LONG).show(); }
    private int dp(int n) { return AppSurfaces.dp(this, n); }
    private LinearLayout group(LinearLayout parent) {
        LinearLayout v = new LinearLayout(this); v.setOrientation(LinearLayout.VERTICAL);
        parent.addView(v); return v;
    }
    private void beginSection(String title) {
        section = group(form);
        LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams)section.getLayoutParams();
        lp.topMargin = dp(16); section.setLayoutParams(lp);
        AppSurfaces.card(section);
        AppSurfaces.heading(text(title));
    }
    private TextView text(String value) {
        TextView v = new TextView(this); v.setText(value); section.addView(v); return v;
    }
    private EditText field(String label, int type, int max) {
        text(label);
        EditText v = new EditText(this); v.setContentDescription(label); v.setHint(label);
        v.setInputType(type); v.setSaveEnabled(false);
        if ((type & InputType.TYPE_TEXT_FLAG_MULTI_LINE) == 0) v.setSingleLine(true);
        if (Build.VERSION.SDK_INT >= 26) v.setImeOptions(v.getImeOptions() | EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        v.setFilters(new InputFilter[]{new InputFilter.LengthFilter(max)}); section.addView(v); return v;
    }
    private EditText secretField(String label, int type) {
        LinearLayout parent = section;
        section = group(parent);
        EditText secret = field(label, type, 2048);
        section = parent;
        return secret;
    }
    private RadioGroup chips(int[] choices) {
        HorizontalScrollView strip = new HorizontalScrollView(this);
        section.addView(strip);
        RadioGroup g = new RadioGroup(this); g.setOrientation(LinearLayout.HORIZONTAL); strip.addView(g);
        int[][] states = {{android.R.attr.state_checked}, {}};
        ColorStateList fill = new ColorStateList(states, new int[]{getColor(R.color.xk_accent), getColor(R.color.xk_container)});
        ColorStateList ink = new ColorStateList(states, new int[]{getColor(R.color.xk_on_accent), getColor(R.color.xk_ink)});
        for (int choice : choices) {
            RadioButton chip = new RadioButton(this); chip.setId(View.generateViewId()); chip.setText(choice);
            chip.setButtonDrawable((android.graphics.drawable.Drawable)null); chip.setTextColor(ink);
            GradientDrawable shape = new GradientDrawable(); shape.setCornerRadius(dp(24)); shape.setColor(fill);
            chip.setBackground(new RippleDrawable(ColorStateList.valueOf(getColor(R.color.xk_edge)), shape, null));
            chip.setGravity(android.view.Gravity.CENTER); chip.setPadding(dp(14), 0, dp(14), 0);
            RadioGroup.LayoutParams lp = new RadioGroup.LayoutParams(-2, -2); lp.setMarginEnd(dp(6));
            chip.setMinHeight(dp(48)); chip.setSaveEnabled(false); g.addView(chip, lp);
        }
        g.check(g.getChildAt(0).getId()); return g;
    }
    private static int chipIndex(RadioGroup g) { return g.indexOfChild(g.findViewById(g.getCheckedRadioButtonId())); }
    private Button button(String label) {
        Button v = new Button(this); v.setText(label); section.addView(v); return v;
    }
    private static URL checkedEndpoint(String raw) throws IOException, URISyntaxException {
        URI uri = new URI(raw).parseServerAuthority();
        if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null ||
                uri.getRawUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null ||
                uri.getPort() == 0 || uri.getPort() > 65535 || uri.getRawAuthority().endsWith(":") ||
                !raw.matches("[!-~]+")) throw new IOException();
        return uri.toURL();
    }
    private void confirm() {
        Provider p = selected;
        String m = model.getText().toString().trim();
        boolean custom = p == Provider.CUSTOM;
        URL target;
        try { target = checkedEndpoint(custom ? customEndpoint.getText().toString() : p.endpoint); }
        catch (IOException | URISyntaxException e) {
            customEndpoint.setError(getString(R.string.ai_invalid_endpoint)); return;
        }
        EditText credential = custom ? customKey : key;
        String token = credential.getText().toString();
        String input = material.getText().toString();
        int task = chipIndex(tasks);
        if (!token.matches("[!-~]+")) { credential.setError(getString(R.string.ai_invalid_key)); return; }
        if (m.isEmpty()) { model.setError(getString(R.string.ai_missing_model)); return; }
        if (input.trim().isEmpty()) { material.setError(getString(R.string.ai_missing_material)); return; }
        new AlertDialog.Builder(this).setTitle(getString(R.string.ai_confirm_title, getString(p.label)))
             .setMessage(getString(R.string.ai_confirm_body, target.toExternalForm(), m, getString(TASKS[task]), input.length()))
            .setNegativeButton(R.string.nav_cancel, null).setPositiveButton(R.string.ai_send, (d, w) -> start(p, target, m, token, task, input)).show();
    }
    private void start(Provider p, URL target, String m, String token, int task, String input) {
        if (!send.isEnabled() || closed) return;
        busy(true); status.setText(getString(R.string.ai_wait, getString(p.label))); result.setText(""); copy.setEnabled(false);
        new Thread(() -> {
            String answer = null, notice;
            try {
                answer = request(target, m, token, task, input); notice = getString(R.string.ai_received, getString(p.label));
            } catch (SocketTimeoutException e) { notice = getString(R.string.ai_timeout);
            } catch (DisplayError e) { notice = e.getMessage();
            } catch (JSONException e) { notice = getString(R.string.ai_format);
            } catch (IOException | RuntimeException e) { notice = getString(R.string.ai_network); }
            final String value = answer, message = notice;
            runOnUiThread(() -> {
                if (closed || isFinishing()) return;
                busy(false); status.setText(message);
                if (value != null) { result.setText(value); copy.setEnabled(true); }
            });
        }, "StudyAiRequest").start();
    }
    private void busy(boolean b) {
        for (RadioGroup g : new RadioGroup[]{providers, tasks}) {
            for (int i = 0; i < g.getChildCount(); i++) g.getChildAt(i).setEnabled(!b);
        }
        for (View v : new View[]{send, key, customKey, customEndpoint, model, material}) v.setEnabled(!b);
    }
    private static class DisplayError extends IOException {
        DisplayError(String message) { super(message); }
    }
    private String request(URL target, String m, String token, int task, String input) throws IOException, JSONException {
        JSONArray messages = new JSONArray().put(new JSONObject().put("role", "system").put("content", INSTRUCTIONS[task]))
            .put(new JSONObject().put("role", "user").put("content", input));
        byte[] body = new JSONObject().put("model", m).put("messages", messages).toString().getBytes(StandardCharsets.UTF_8);
        HttpsURLConnection c = (HttpsURLConnection)target.openConnection();
        active = c;
        try {
            if (closed) throw new IOException();
            c.setInstanceFollowRedirects(false); c.setUseCaches(false);
            c.setConnectTimeout(15000); c.setReadTimeout(45000);
            c.setRequestMethod("POST"); c.setDoOutput(true); c.setFixedLengthStreamingMode(body.length);
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            c.setRequestProperty("Authorization", "Bearer " + token);
            try (OutputStream out = c.getOutputStream()) { out.write(body); }
            int code = c.getResponseCode();
            if (code != 200) {
                String hint = code == 401 || code == 403 ? getString(R.string.ai_permissions) : code == 429 ? getString(R.string.ai_quota) : code >= 300 && code < 400 ? getString(R.string.ai_redirect) : getString(R.string.ai_http_hint);
                throw new DisplayError(getString(R.string.ai_http, code, hint));
            }
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                byte[] buf = new byte[4096]; int n;
                while ((n = in.read(buf)) != -1) {
                    if (closed) throw new IOException();
                    if (bytes.size() + n > MAX_RESPONSE) throw new DisplayError(getString(R.string.ai_oversize));
                    bytes.write(buf, 0, n);
                }
                JSONObject response = new JSONObject(bytes.toString("UTF-8"));
                Object content = response.getJSONArray("choices").getJSONObject(0).getJSONObject("message").get("content");
                if (!(content instanceof String) || ((String)content).trim().isEmpty()) throw new DisplayError(getString(R.string.ai_no_text));
                return (String)content;
            }
        } finally { c.disconnect(); active = null; }
    }
    @Override protected void onDestroy() {
        closed = true;
        HttpsURLConnection c = active;
        if (c != null) new Thread(c::disconnect, "StudyAiClose").start();
        if (key != null && customKey != null) clearKeys();
        super.onDestroy();
    }
}
