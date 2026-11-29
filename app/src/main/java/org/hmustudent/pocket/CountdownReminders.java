package org.hmustudent.pocket;

import android.app.*;
import android.content.*;
import android.os.Build;
import android.util.Log;
import org.json.*;
import java.util.Iterator;

/** A single wake-up alarm for the earliest outstanding entry. A stale broadcast
 * always consults the current snapshot, never the payload of a deleted alarm. */
public final class CountdownReminders extends BroadcastReceiver {
    private static final String CHANNEL="countdown", ACTION="org.hmustudent.pocket.COUNTDOWN", KEY="entries";
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("countdown_reminders",Context.MODE_PRIVATE); }
    private static JSONObject load(Context c) throws JSONException { return new JSONObject(prefs(c).getString(KEY,"{}")); }
    private static void save(Context c, JSONObject rows) {
        if (!prefs(c).edit().putString(KEY,rows.toString()).commit()) throw new IllegalStateException("reminder storage");
    }
    static boolean exact(Context c) { return Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms(); }
    private static NotificationManager manager(Context c) {
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT>=26) nm.createNotificationChannel(new NotificationChannel(CHANNEL,"倒数提醒",NotificationManager.IMPORTANCE_HIGH));
        return nm;
    }
    static boolean enabled(Context c) {
        NotificationManager nm=manager(c);
        return nm.areNotificationsEnabled() && (Build.VERSION.SDK_INT<26 || nm.getNotificationChannel(CHANNEL).getImportance()!=NotificationManager.IMPORTANCE_NONE);
    }
    static void replace(Context c, JSONArray input) throws JSONException {
        JSONObject old=load(c), next=new JSONObject(); long now=System.currentTimeMillis();
        for (int i=0;i<input.length();i++) {
            JSONObject row=input.getJSONObject(i); String id=row.getString("id"), title=row.getString("title"); long at=row.getLong("at");
            if (!id.matches("[A-Za-z0-9-]{1,80}") || next.has(id) || title.trim().isEmpty() || title.length()>60 || at<=0) throw new JSONException("invalid countdown");
            JSONObject prior=old.optJSONObject(id);
            boolean done=prior!=null && prior.optLong("at")==at ? prior.optBoolean("done") : at<=now;
            next.put(id,new JSONObject().put("at",at).put("title",title).put("done",done));
        }
        save(c,next);
        for (Iterator<String> iter=old.keys();iter.hasNext();) {
            String id=iter.next(); JSONObject replacement=next.optJSONObject(id);
            if (replacement==null || replacement.optLong("at")!=old.getJSONObject(id).optLong("at") || !replacement.optString("title").equals(old.getJSONObject(id).optString("title"))) c.getSystemService(NotificationManager.class).cancel(id,1);
        }
        schedule(c,next);
    }
    private static void schedule(Context c, JSONObject rows) throws JSONException {
        AlarmManager am=c.getSystemService(AlarmManager.class);
        PendingIntent alarm=PendingIntent.getBroadcast(c,0,new Intent(c,CountdownReminders.class).setAction(ACTION),PendingIntent.FLAG_IMMUTABLE);
        long first=Long.MAX_VALUE;
        for (Iterator<String> iter=rows.keys();iter.hasNext();) { JSONObject r=rows.getJSONObject(iter.next()); if (!r.optBoolean("done")) first=Math.min(first,r.getLong("at")); }
        if (first==Long.MAX_VALUE) { am.cancel(alarm); return; }
        if (exact(c)) { try { am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,first,alarm); return; } catch(SecurityException permissionChanged) { /* user revoked special access */ } }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,first,alarm);
    }
    private static void post(Context c,String id,JSONObject row) {
        Notification.Builder b=Build.VERSION.SDK_INT>=26 ? new Notification.Builder(c,CHANNEL) : new Notification.Builder(c);
        PendingIntent open=PendingIntent.getActivity(c,42,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("showAgenda",true),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        manager(c).notify(id,1,b.setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("未然 · 倒数提醒").setContentText(row.optString("title")).setContentIntent(open).setAutoCancel(true).setPriority(Notification.PRIORITY_HIGH).build());
    }
    @Override public void onReceive(Context c,Intent intent) {
        try {
            JSONObject rows=load(c); long now=System.currentTimeMillis(); boolean changed=false;
            for (Iterator<String> iter=rows.keys();iter.hasNext();) {
                String id=iter.next(); JSONObject r=rows.getJSONObject(id); long at=r.getLong("at");
                if (!r.optBoolean("done") && at<=now) {
                    if (now-at<86400000L && enabled(c)) { try { post(c,id,r); } catch(SecurityException ignored) { /* permission changed */ } }
                    r.put("done",true); changed=true;
                }
            }
            if (changed) save(c,rows); schedule(c,rows);
        } catch (RuntimeException|JSONException e) { Log.e("CountdownReminders","Cannot restore reminders",e); }
    }
}
