package org.hmustudent.pocket;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.widget.RemoteViews;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The original receiver is also the common renderer. Keep its component and old cache key stable. */
public class TodayWidget extends AppWidgetProvider {
    private static final String KEY = "week", UNAVAILABLE = "unavailable";
    static final String ACTION_BOUNDARY = "org.hmustudent.pocket.WIDGET_BOUNDARY";
    private static final String ACTION_SCREEN_ON = "android.intent.action.SCREEN_ON";
    private enum Style {
        LEGACY(TodayWidget.class, R.layout.today_widget, 4, R.string.wdg_legacy),
        COMPACT(TodayCompactWidget.class, R.layout.today_compact, 2, R.string.wdg_compact),
        DETAIL(TodayDetailWidget.class, R.layout.today_detail, 3, R.string.wdg_detail),
        TIMELINE(TimelineWidget.class, R.layout.timeline_widget, 0, R.string.wdg_small),
        TIMELINE_DETAIL(TimelineDetailWidget.class, R.layout.timeline_widget, 0, R.string.wdg_tall);
        final Class<? extends TodayWidget> receiver;
        final int layout, limit;
        final int label;
        Style(Class<? extends TodayWidget> receiver, int layout, int limit, int label) {
            this.receiver = receiver; this.layout = layout; this.limit = limit; this.label = label;
        }
    }
    private static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences("today_widget", Context.MODE_PRIVATE); }
    private Style style() {
        for (Style s : Style.values()) if (getClass() == s.receiver) return s;
        return Style.LEGACY;
    }

    static void sync(Context ctx, String json) {
        if (json == null || json.length() > 524288) return;
        Day day = snapshot(json, Calendar.getInstance());
        if (day.invalid && !UNAVAILABLE.equals(json)) return;
        SharedPreferences p = prefs(ctx);
        if (!json.equals(p.getString(KEY, null))) p.edit().putString(KEY, json).apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        for (Style s : Style.values()) {
            int[] ids = manager.getAppWidgetIds(new ComponentName(ctx, s.receiver));
            if (ids.length > 0) render(ctx, manager, ids, s, day);
        }
        scheduleBoundary(ctx, day);
    }
    private static void scheduleBoundary(Context ctx, Day day) {
        AlarmManager alarms = ctx.getSystemService(AlarmManager.class);
        PendingIntent intent = PendingIntent.getBroadcast(ctx, 941, new Intent(ctx, TodayWidget.class).setAction(ACTION_BOUNDARY), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        long at = WidgetTiming.nextBoundaryMillis(day, Calendar.getInstance());
        if (at == Long.MAX_VALUE) alarms.cancel(intent);
        else { try { alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent); } catch (SecurityException denied) { alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent); } }
    }
    static void requestPin(Activity activity) { pin(activity, Style.LEGACY); }
    static void requestPin(Activity activity, String kind) {
        if ("compact".equals(kind)) pin(activity, Style.COMPACT);
        else if ("detail".equals(kind)) pin(activity, Style.DETAIL);
        else if ("timeline".equals(kind)) pin(activity, Style.TIMELINE);
        else if ("timeline-detail".equals(kind)) pin(activity, Style.TIMELINE_DETAIL);
    }
    private static void pin(Activity activity, Style s) {
        AppWidgetManager manager = AppWidgetManager.getInstance(activity);
        if (Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported()
                && manager.requestPinAppWidget(new ComponentName(activity, s.receiver), null, null)) return;
        Toast.makeText(activity, activity.getString(R.string.wdg_pin, activity.getString(s.label)), Toast.LENGTH_LONG).show();
    }
    @Override public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        if (ACTION_BOUNDARY.equals(action) || Intent.ACTION_LOCALE_CHANGED.equals(action) || Intent.ACTION_DATE_CHANGED.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action) || Intent.ACTION_SCREEN_ON.equals(action)) {
            refreshAll(ctx);
        } else super.onReceive(ctx, intent);
    }
    static void refreshAll(Context ctx) {
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        Day day = snapshot(prefs(ctx).getString(KEY, null), Calendar.getInstance());
        for (Style s : Style.values()) {
            int[] ids = manager.getAppWidgetIds(new ComponentName(ctx, s.receiver));
            if (ids.length > 0) render(ctx, manager, ids, s, day);
        }
        scheduleBoundary(ctx, day);
    }
    @Override public void onUpdate(Context ctx, AppWidgetManager manager, int[] ids) {
        if (ids.length > 0) render(ctx, manager, ids, style(), snapshot(prefs(ctx).getString(KEY, null), Calendar.getInstance()));
        scheduleBoundary(ctx, snapshot(prefs(ctx).getString(KEY, null), Calendar.getInstance()));
    }

    static final class Day {
        final int weekday;
        final List<JSONObject> courses = new ArrayList<>();
        final List<String> legacy = new ArrayList<>();
        final DayTimeline timeline = new DayTimeline();
        String date; int message;
        boolean structured;
        int count;
        boolean invalid;
        Day(int weekday) { this.weekday = weekday; }
    }
    static Day snapshot(String json, Calendar now) { return snapshot(json, now, now, true); }
    /** `day` decides which date is rendered; `clock` decides what already ended. They differ
     *  when the widget rolls over to a later day and must not drop that day's morning lessons. */
    private static Day snapshot(String json, Calendar day, Calendar clock, boolean allowTomorrow) {
        int weekday = (day.get(Calendar.DAY_OF_WEEK) + 5) % 7;
        Day result = new Day(weekday);
        result.date = String.format(Locale.ROOT, "%04d-%02d-%02d", day.get(Calendar.YEAR), day.get(Calendar.MONTH)+1, day.get(Calendar.DAY_OF_MONTH));
        if (json == null) { result.message = R.string.wdg_sync; return result; }
        boolean empty = true;
        try {
            if (json.startsWith("[")) {
                JSONArray days = new JSONArray(json);
                if (days.length() != 7) throw new JSONException("week length");
                for (int i = 0; i < 7; i++) {
                    JSONObject entry = days.getJSONObject(i); int n = entry.getInt("count");
                    JSONArray rows = entry.getJSONArray("lines");
                    if (n < 0 || rows.length() != Math.min(n, 4)) throw new JSONException("legacy rows");
                    if (n > 0) empty = false;
                    if (i == weekday) result.count = n;
                    for (int j = 0; j < rows.length(); j++) {
                        Object row = rows.get(j);
                        if (!(row instanceof String) || ((String)row).length() > 120) throw new JSONException("legacy line");
                        if (i == weekday) result.legacy.add((String) row);
                    }
                }
            } else {
                JSONObject data = new JSONObject(json);
                if (data.getInt("v") != 2) throw new JSONException("version");
                JSONArray courses = data.getJSONArray("courses"); empty = courses.length() == 0;
                JSONObject clocks = data.optJSONObject("clocks");
                for (int p = 1; clocks != null && p <= DayTimeline.MAX; p++) {
                    JSONArray pair = clocks.optJSONArray(Integer.toString(p));
                    if (pair != null && pair.length() == 2) result.timeline.setClock(p, pair.optString(0), pair.optString(1));
                }
                for (int i = 0; i < courses.length(); i++) {
                    JSONObject c = courses.getJSONObject(i);
                    int d = c.getInt("day"), start = c.getInt("start"), end = c.getInt("end");
                    if (d < 1 || d > 7 || start < 1 || start > end || end > 24 || !(c.get("name") instanceof String) || !(c.get("room") instanceof String)
                            || c.getString("name").length() > 48 || c.getString("room").length() > 48) throw new JSONException("course");
                    // A dated lesson never recurs just because it shares a weekday with today.
                    result.timeline.includePeriod(end);
                    String courseDate = c.has("date") ? c.getString("date") : null;
                    if (DayTimeline.matches(result.date, weekday + 1, courseDate, d)) {
                         JSONArray endClock = clocks == null ? null : clocks.optJSONArray(Integer.toString(end));
                         String syncedEnd = endClock != null && endClock.length() == 2 ? endClock.optString(1) : null;
                         if (DayTimeline.finished(result.date, syncedEnd, clock)) continue;
                         JSONObject detail = new JSONObject(c.toString());
                         detail.put("displayDate", c.optString("date", result.date));
                         JSONArray first = clocks == null ? null : clocks.optJSONArray(Integer.toString(start));
                         JSONArray last = clocks == null ? null : clocks.optJSONArray(Integer.toString(end));
                         detail.put("timeStart", first != null && first.length() == 2 ? first.optString(0) : "");
                         detail.put("timeEnd", last != null && last.length() == 2 ? last.optString(1) : "");
                         StringBuilder fullTime = new StringBuilder();
                         for (int period=start; period<=end; period++) {
                             JSONArray pair = clocks == null ? null : clocks.optJSONArray(Integer.toString(period));
                             if (pair != null && pair.length() == 2) { if (fullTime.length()>0) fullTime.append("、"); fullTime.append(pair.optString(0)).append("–").append(pair.optString(1)); }
                         }
                         detail.put("timeDisplay", fullTime.toString());
                         result.courses.add(detail);
                     }
                }
                result.courses.sort(Comparator.comparingInt((JSONObject c) -> c.optInt("start")).thenComparingInt(c -> c.optInt("end")));
                for (JSONObject c : result.courses) result.timeline.add(c.optInt("start"), c.optInt("end"), c.optString("name"), c.optString("room"));
                result.structured = true;
                result.count = result.courses.size();
            }
            if (result.count == 0) result.message = empty ? R.string.wdg_empty : R.string.wdg_off;
        } catch (JSONException e) { result.message = R.string.wdg_invalid; result.invalid = true; }
        // Once every lesson of today has ended, the widget rolls on to tomorrow's list.
        if (allowTomorrow && result.structured && result.count == 0) {
            for (int ahead = 1; ahead <= 7; ahead++) {
                Calendar next = (Calendar) day.clone();
                next.add(Calendar.DAY_OF_MONTH, ahead);
                Day later = snapshot(json, next, clock, false);
                if (later.structured && later.count > 0) return later;
            }
        }
        return result;
    }
    private static String timeOf(Context ctx, JSONObject course) {
        int start = course.optInt("start"), end = course.optInt("end");
        String from = course.optString("timeStart"), to = course.optString("timeEnd");
        if (!from.isEmpty() && !to.isEmpty()) return from + "–" + to;
        String period = start == end ? String.valueOf(start) : start + "–" + end;
        return ctx.getString(R.string.wdg_period_only, period);
    }

    private static String dayLabel(Context ctx, Day day) {
        java.util.Calendar now = java.util.Calendar.getInstance();
        String today = String.format(java.util.Locale.ROOT, "%04d-%02d-%02d",
                now.get(java.util.Calendar.YEAR), now.get(java.util.Calendar.MONTH) + 1, now.get(java.util.Calendar.DAY_OF_MONTH));
        if (today.equals(day.date)) return ctx.getString(R.string.wdg_today);
        now.add(java.util.Calendar.DAY_OF_MONTH, 1);
        String tomorrow = String.format(java.util.Locale.ROOT, "%04d-%02d-%02d",
                now.get(java.util.Calendar.YEAR), now.get(java.util.Calendar.MONTH) + 1, now.get(java.util.Calendar.DAY_OF_MONTH));
        if (tomorrow.equals(day.date)) return ctx.getString(R.string.wdg_tomorrow);
        return day.date.length() >= 10 ? day.date.substring(5) : day.date;
    }

    private static String row(Context ctx, Day day, int index, Style s) {
        if (day.courses.isEmpty()) return day.legacy.get(index);
        JSONObject c = day.courses.get(index); int start = c.optInt("start"), end = c.optInt("end");
        String period = start == end ? String.valueOf(start) : start + "–" + end;
        String name = c.optString("name"), room = c.optString("room");
        String from = c.optString("timeStart"), to = c.optString("timeEnd");
        // Prefer the real clock range; fall back to period numbers when no times are configured.
        String when = (!from.isEmpty() && !to.isEmpty()) ? from + "–" + to : ctx.getString(R.string.wdg_period_only, period);
        if (s == Style.COMPACT) return when + "　" + name;
        if (s == Style.DETAIL) return name + "\n" + when + (room.isEmpty() ? "" : " · " + room);
        // Two lines keep a long classroom readable instead of squeezing it to one clipped line.
        // Time and course share the first line; the classroom gets the next one.
        return when + "  " + name + (room.isEmpty() ? "" : "\n" + room);
    }
    private static void render(Context ctx, AppWidgetManager manager, int[] ids, Style s, Day day) {
        RemoteViews views = new RemoteViews(ctx.getPackageName(), s.layout);
        String weekday = new java.text.DateFormatSymbols(ctx.getResources().getConfiguration().getLocales().get(0)).getShortWeekdays()[(day.weekday + 1) % 7 + 1];
        if (s == Style.TIMELINE || s == Style.TIMELINE_DETAIL) {
            for (int id : ids) {
                RemoteViews timeline = new RemoteViews(ctx.getPackageName(), s.layout);
                Intent adapter = new Intent(ctx, TimelineService.class).setData(android.net.Uri.parse("xingke://timeline/" + id)).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,id).putExtra("dayDate",day.date);
                timeline.setRemoteAdapter(R.id.timeline_list, adapter);
                timeline.setTextViewText(R.id.timeline_title, day.date.substring(5) + " · " + weekday
                        + (day.count > 0 ? " · " + ctx.getString(R.string.wdg_count_title, day.count) : ""));
                int hint = day.structured ? R.string.wdg_scroll : day.message == 0 ? R.string.wdg_sync : day.message;
                if (day.structured && day.count == 0) {
                    // Nothing to show: keep the date strip and hide the hint entirely.
                    timeline.setTextViewText(R.id.timeline_hint, "");
                    try { timeline.setViewVisibility(R.id.timeline_hint, android.view.View.GONE); } catch (RuntimeException ignored) { }
                } else {
                    try { timeline.setViewVisibility(R.id.timeline_hint, android.view.View.VISIBLE); } catch (RuntimeException ignored) { }
                    timeline.setTextViewText(R.id.timeline_hint, ctx.getString(hint));
                }
                timeline.setPendingIntentTemplate(R.id.timeline_list, openScheduleTemplate(ctx, id));
                timeline.setOnClickPendingIntent(R.id.timeline_title, openSchedule(ctx));
                timeline.setOnClickPendingIntent(R.id.timeline_hint, openSchedule(ctx));
                manager.updateAppWidget(id, timeline);
            }
            manager.notifyAppWidgetViewDataChanged(ids, R.id.timeline_list);
            return;
        }
        String label = s == Style.LEGACY ? ctx.getString(R.string.wdg_legacy) : dayLabel(ctx, day);
        views.setTextViewText(R.id.widget_title, label + " · " + weekday
                + (day.count > 0 ? " · " + ctx.getString(R.string.wdg_count_title, day.count) : ""));
        String footer = ctx.getString(R.string.wdg_open);
        views.removeAllViews(R.id.widget_courses);
        if (day.message != 0 && day.message != R.string.wdg_empty && day.message != R.string.wdg_off) {
            RemoteViews item = new RemoteViews(ctx.getPackageName(), R.layout.widget_course_row);
            item.setTextViewText(R.id.widget_course_text, ctx.getString(day.message));
            if (day.message != R.string.wdg_empty && day.message != R.string.wdg_off) item.setOnClickPendingIntent(R.id.widget_course_text, openSchedule(ctx));
            views.addView(R.id.widget_courses, item);
        } else {
            int n = Math.min(s.limit, day.count);
            if (day.courses.isEmpty()) {
                if (day.legacy.isEmpty()) {
                    RemoteViews item = new RemoteViews(ctx.getPackageName(), R.layout.widget_course_row);
                    item.setTextViewText(R.id.widget_course_text, ctx.getString(day.message == 0 ? R.string.wdg_off : day.message));
                    views.addView(R.id.widget_courses, item);
                } else {
                    StringBuilder body = new StringBuilder();
                    for (int i = 0; i < n; i++) { if (i > 0) body.append('\n'); body.append(row(ctx, day, i, s)); }
                    views.setTextViewText(R.id.widget_courses, body.toString());
                }
            } else {
                int[] tints = {R.drawable.widget_card_1, R.drawable.widget_card_2, R.drawable.widget_card_3,
                        R.drawable.widget_card_4, R.drawable.widget_card_5, R.drawable.widget_card_6};
                for (int i = 0; i < n; i++) {
                    JSONObject course = day.courses.get(i);
                    RemoteViews item = new RemoteViews(ctx.getPackageName(), R.layout.widget_course_card);
                    item.setTextViewText(R.id.widget_card_name, course.optString("name"));
                    item.setTextViewText(R.id.widget_card_time, timeOf(ctx, course));
                    String room = course.optString("room").trim();
                    item.setTextViewText(R.id.widget_card_room, room.isEmpty() ? ctx.getString(R.string.wdg_no_room) : room);
                    item.setInt(R.id.widget_card_root, "setBackgroundResource", tints[Math.abs(course.optString("name").hashCode()) % tints.length]);
                    item.setOnClickPendingIntent(R.id.widget_card_root, openCourse(ctx, course, i));
                    views.addView(R.id.widget_courses, item);
                }
            }
            footer = day.count == 0 ? "" : ctx.getString(R.string.wdg_total, day.count);
        }
        views.setTextViewText(R.id.widget_footer, footer);
        views.setOnClickPendingIntent(R.id.widget_panel, openSchedule(ctx));
        manager.updateAppWidget(ids, views);
    }
    static Day cachedDay(Context ctx) { return snapshot(prefs(ctx).getString(KEY, null), Calendar.getInstance()); }
    private static PendingIntent openCourse(Context ctx, JSONObject course, int index) {
        Intent open = scheduleIntent(ctx).setData(android.net.Uri.parse("xingke://widget/detail/" + index))
                .putExtra("showCourse", course.toString()).putExtra("showCourseIndex", index);
        return PendingIntent.getActivity(ctx, 1000 + index, open, PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
    static Intent courseIntent(Context ctx, JSONObject course, int index) {
        return new Intent().putExtra("showCourse", course.toString()).putExtra("showCourseIndex", index);
    }
    private static PendingIntent openScheduleTemplate(Context ctx, int id) {
        Intent intent = new Intent(ctx, MainActivity.class).setData(android.net.Uri.parse("xingke://widget/course/" + id))
                .putExtra("showSchedule", true).putExtra("widgetCourseTemplate", true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, 2000 + id, intent, PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
    private static PendingIntent openSchedule(Context ctx) {
        return PendingIntent.getActivity(ctx, 0, scheduleIntent(ctx), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
    private static Intent scheduleIntent(Context ctx) {
        return new Intent(ctx, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .putExtra("showSchedule", true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    }
}
