package org.hmustudent.pocket;

import org.json.JSONException;
import org.json.JSONObject;
import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.Locale;

/** Validates the small JSON payload carried from a widget row to the schedule screen. */
final class WidgetCourseIntent {
    private WidgetCourseIntent() { }
    static JSONObject validate(String json, int index) {
        if (json == null || json.length() > 4096 || index < -1 || index > 10000)
            throw new IllegalArgumentException("invalid widget course payload");
        try {
            JSONObject c = new JSONObject(json);
            String name = c.getString("name"), room = c.getString("room"), date = c.getString("displayDate");
            int start = c.getInt("start"), end = c.getInt("end");
            if (name.trim().isEmpty() || name.length() > 48 || room.length() > 48 || start < 1 || end < start || end > 24)
                throw new IllegalArgumentException("invalid widget course fields");
            String time = c.optString("timeDisplay");
            if (time.length() > 128) throw new IllegalArgumentException("invalid widget course time");
            SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
            format.setLenient(false);
            ParsePosition position = new ParsePosition(0);
            if (date.length() != 10 || format.parse(date, position) == null || position.getIndex() != date.length())
                throw new IllegalArgumentException("invalid widget course date");
            return c;
        } catch (JSONException e) { throw new IllegalArgumentException("invalid widget course JSON", e); }
    }
}
