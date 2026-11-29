package org.hmustudent.pocket;

import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.util.Collections;
import java.util.List;

public final class TimelineService extends RemoteViewsService {
    @Override public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new RemoteViewsFactory() {
            private List<DayTimeline.Row> rows = Collections.emptyList();
            private TodayWidget.Day day;
            private String displayDate;
            private final String requestedDate=intent.getStringExtra("dayDate");
            @Override public void onCreate() { onDataSetChanged(); }
            @Override public void onDataSetChanged() {
                day = TodayWidget.cachedDay(TimelineService.this);
                displayDate = requestedDate;
                if (!day.structured) { rows = Collections.emptyList(); return; }
                // Empty periods are noise in a widget: only real lessons are listed.
                java.util.List<DayTimeline.Row> onlyLessons = new java.util.ArrayList<>();
                for (DayTimeline.Row row : day.timeline.rows()) if (row.lesson != null) onlyLessons.add(row);
                rows = onlyLessons;
            }
            @Override public void onDestroy() { rows = Collections.emptyList(); }
            @Override public int getCount() { return rows.size(); }
            @Override public RemoteViews getViewAt(int position) {
                if (position < 0 || position >= rows.size()) return null;
                DayTimeline.Row row = rows.get(position);
                RemoteViews view = new RemoteViews(getPackageName(), R.layout.timeline_row);
                view.setTextViewText(R.id.timeline_period, getString(R.string.wdg_period, row.period));
                view.setTextViewText(R.id.timeline_time, row.time == null ? getString(R.string.wdg_no_time) : row.time.replace("–", "–\n"));
                String course = row.lesson == null ? getString(R.string.wdg_free) : row.lesson.name;
                view.setTextViewText(R.id.timeline_course, row.conflict ? getString(R.string.wdg_conflict, course) : course);
                view.setTextViewText(R.id.timeline_room, row.lesson == null ? "" : row.lesson.room.isEmpty() ? getString(R.string.wdg_no_room) : row.lesson.room);
                if (row.lesson != null) try {
                    for (int i = 0; i < day.courses.size(); i++) {
                        org.json.JSONObject jsonCourse = day.courses.get(i);
                        if (jsonCourse.optString("name").equals(row.lesson.name) && jsonCourse.optString("room").equals(row.lesson.room)
                                && jsonCourse.optInt("start") <= row.period && jsonCourse.optInt("end") >= row.period) {
                            org.json.JSONObject detail = new org.json.JSONObject(jsonCourse.toString());
                            detail.put("displayDate", displayDate == null ? day.date : displayDate);
                            StringBuilder fullTime = new StringBuilder();
                            for (int p=jsonCourse.optInt("start"); p<=jsonCourse.optInt("end"); p++) {
                                DayTimeline.Row segment = null;
                                for (DayTimeline.Row candidate : rows) if (candidate.period == p && candidate.lesson == row.lesson) { segment=candidate; break; }
                                if (segment != null && segment.time != null) { if (fullTime.length()>0) fullTime.append("、"); fullTime.append(segment.time); }
                            }
                            detail.put("timeDisplay", fullTime.toString());
                            view.setOnClickFillInIntent(R.id.timeline_row_root, TodayWidget.courseIntent(TimelineService.this, detail, i));
                            break;
                        }
                    }
                } catch (org.json.JSONException ignored) { /* A malformed detail remains non-clickable. */ }
                return view;
            }
            @Override public RemoteViews getLoadingView() { return null; }
            @Override public int getViewTypeCount() { return 1; }
            @Override public long getItemId(int position) { return position; }
            @Override public boolean hasStableIds() { return false; }
        };
    }
}
