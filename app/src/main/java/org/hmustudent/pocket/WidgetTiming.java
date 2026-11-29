package org.hmustudent.pocket;

import java.util.Calendar;
import org.json.JSONObject;

/** Pure timing helper: computes the next synced lesson-end boundary. */
final class WidgetTiming {
    private WidgetTiming() {}
    static long nextBoundaryMillis(TodayWidget.Day day, Calendar now) {
        long next = Long.MAX_VALUE;
        for (JSONObject course : day.courses) {
            String date = course.optString("displayDate", day.date);
            String end = course.optString("timeEnd", "");
            if (date.equals(day.date) && end.matches("(?:[01][0-9]|2[0-3]):[0-5][0-9]")) {
                Calendar boundary = (Calendar) now.clone();
                String[] parts = end.split(":");
                boundary.set(Calendar.HOUR_OF_DAY, Integer.parseInt(parts[0]));
                boundary.set(Calendar.MINUTE, Integer.parseInt(parts[1]));
                boundary.set(Calendar.SECOND, 0);
                boundary.set(Calendar.MILLISECOND, 0);
                long at = boundary.getTimeInMillis();
                if (at > now.getTimeInMillis()) next = Math.min(next, at);
            }
        }
        return next;
    }
}
