package org.hmustudent.pocket;

import java.util.List;

/** Host JVM test: no Android SDK, emulator, or launcher needed. */
public final class DayTimelineTest {
    static void check(boolean value, String message) { if (!value) throw new AssertionError(message); }
    public static void main(String[] args) {
        String today = "2026-11-25";
        java.util.Calendar clock = new java.util.GregorianCalendar(2026, java.util.Calendar.NOVEMBER, 25, 9, 45);
        check(DayTimeline.finished(today, "09:45", clock), "end boundary is finished");
        clock.set(java.util.Calendar.MINUTE, 44);
        check(!DayTimeline.finished(today, "09:45", clock), "lesson stays visible before end");
        check(!DayTimeline.finished(today, null, clock), "missing synced end remains visible");
        check(DayTimeline.finished("2026-11-24", "23:59", clock), "past dated lesson is finished");
        check(!DayTimeline.finished("2026-11-26", "08:00", clock), "future dated lesson remains visible");
        check(!DayTimeline.matches(today, 3, "2026-12-02", 3), "same weekday next week");
        check(DayTimeline.matches(today, 3, today, 3), "exact date");
        check(DayTimeline.matches(today, 3, null, 3), "recurring");
        check(!DayTimeline.matches(today, 3, null, 2), "other weekday");
        DayTimeline table = new DayTimeline();
        check(table.rows().size() == 12 && table.rows().get(11).lesson == null, "empty day remains browsable");
        table.setClock(2, "08:10", "08:55"); table.setClock(3, "24:00", "24:45");
        table.setClock(14, "10:45", "10:00"); table.setClock(20, "19:00", "19:45");
        check(table.rows().size() == 20, "extend by configured hours");
        table.add(2, 3, "Anatomy", "A1"); table.add(3, 3, "Biology", "B2");
        table.add(24, 24, "Late course", "");
        List<DayTimeline.Row> rows = table.rows();
        check(rows.size() == 25 && rows.get(24).period == 24, "last period reachable");
        check(rows.get(0).lesson == null && rows.get(1).time.equals("08:10–08:55"), "free and configured rows");
        check(!rows.get(1).conflict && rows.get(2).conflict && rows.get(3).conflict, "only overlapping periods marked");
        check(rows.get(2).period == rows.get(3).period && rows.get(2).lesson.room.equals("A1") && rows.get(3).lesson.room.equals("B2"), "aligned conflict rows");
        check(rows.get(2).time.equals("10:05–10:50") && rows.get(14).time == null, "defaults remain and invalid ranges omitted");
        System.out.println("PASS: calendar filters, empty day, clocks, conflicts, and period 24");
    }
}
