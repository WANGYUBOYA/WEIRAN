package org.hmustudent.pocket;

import java.util.ArrayList;
import java.util.List;
import java.util.Calendar;

/** One list item per (period, lesson); conflicts never collapse into a truncated text blob. */
final class DayTimeline {
    static final int MAX = 24;
    static final class Lesson {
        final String name, room;
        Lesson(String name, String room) { this.name = name; this.room = room; }
    }
    static final class Row {
        final int period;
        final String time;
        final Lesson lesson;
        final boolean conflict;
        Row(int p, String time, Lesson lesson, boolean conflict) {
            this.period = p; this.time = time; this.lesson = lesson; this.conflict = conflict;
        }
    }
    private final String[] clocks = new String[MAX + 1];
    private final List<List<Lesson>> lessons = new ArrayList<>();
    private int last = 12;
    DayTimeline() {
        for (int i = 0; i <= MAX; i++) lessons.add(new ArrayList<>());
        setDefault(1, "08:10", "08:55"); setDefault(2, "09:00", "09:45");
        setDefault(3, "10:05", "10:50"); setDefault(4, "10:55", "11:40");
        setDefault(5, "13:30", "14:15"); setDefault(6, "14:20", "15:05");
        setDefault(7, "15:25", "16:10"); setDefault(8, "16:15", "17:00");
        setDefault(9, "18:00", "18:45");
    }
    private void setDefault(int p, String start, String end) { clocks[p] = start + "–" + end; }
    static boolean matches(String today, int weekday, String date, int lessonDay) {
        return date != null ? today.equals(date) : weekday == lessonDay;
    }
    /** Returns true once a lesson's synced end clock has passed. Missing clocks stay visible. */
    static boolean finished(String date, String end, Calendar now) {
        if (date == null || end == null || !end.matches("(?:[01][0-9]|2[0-3]):[0-5][0-9]")) return false;
        String today = String.format(java.util.Locale.ROOT, "%04d-%02d-%02d", now.get(Calendar.YEAR), now.get(Calendar.MONTH) + 1, now.get(Calendar.DAY_OF_MONTH));
        if (!today.equals(date)) return today.compareTo(date) > 0;
        int split = end.indexOf(':');
        int endMinute = Integer.parseInt(end.substring(0, split)) * 60 + Integer.parseInt(end.substring(split + 1));
        return now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE) >= endMinute;
    }
    void includePeriod(int p) { if (p >= 1 && p <= MAX) last = Math.max(last, p); }
    void clearClock(int p) { if (p >= 1 && p <= MAX) clocks[p] = null; }
    void setClock(int p, String start, String end) {
        String format = "(?:[01][0-9]|2[0-3]):[0-5][0-9]";
        if (p < 1 || p > MAX || !start.matches(format) || !end.matches(format) || start.compareTo(end) >= 0) return;
        includePeriod(p); clocks[p] = start + "–" + end;
    }
    String clock(int period) { return period >= 1 && period <= MAX ? clocks[period] : null; }
    String endClock(int period) {
        String value = clock(period); return value == null ? null : value.substring(value.indexOf('\u2013') + 1);
    }
    String startClock(int period) {
        String value = clock(period); return value == null ? null : value.substring(0, value.indexOf('\u2013'));
    }
    void add(int start, int end, String name, String room) {
        if (start < 1 || end < start || end > MAX) return;
        includePeriod(end);
        Lesson lesson = new Lesson(name, room);
        for (int i = start; i <= end; i++) lessons.get(i).add(lesson);
    }
    List<Row> rows() {
        List<Row> result = new ArrayList<>();
        for (int i = 1; i <= last; i++) {
            List<Lesson> slot = lessons.get(i);
            String time = clocks[i];
            if (slot.isEmpty()) result.add(new Row(i, time, null, false));
            else for (Lesson l : slot) result.add(new Row(i, time, l, slot.size() > 1));
        }
        return result;
    }
}
