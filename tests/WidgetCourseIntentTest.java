package org.hmustudent.pocket;

/** Verifies the widget detail intent contract with literal examples. */
public final class WidgetCourseIntentTest {
    public static void main(String[] args) {
        String course = "{\"name\":\"Anatomy\",\"displayDate\":\"2026-11-26\",\"timeStart\":\"08:10\",\"timeEnd\":\"09:45\",\"start\":2,\"end\":3,\"room\":\"A201\"}";
        WidgetCourseIntent.validate(course, 2);
        WidgetCourseIntent.validate("{\"name\":\"Seminar\",\"displayDate\":\"2026-11-27\",\"start\":1,\"end\":1,\"room\":\"\"}", 0);
        rejects(null, 0); rejects("{}", 0); rejects(course, -1); rejects(course, 3);
        rejects("{\"name\":\"x\",\"displayDate\":\"2026-02-31\",\"start\":1,\"end\":1,\"room\":\"\"}", 0);
        System.out.println("PASS: valid dated/weekly course details and reject malformed input");
    }
    private static void rejects(String json, int index) {
        try { WidgetCourseIntent.validate(json, index); throw new AssertionError("accepted invalid detail"); }
        catch (IllegalArgumentException expected) { }
    }
}
