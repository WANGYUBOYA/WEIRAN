package org.hmustudent.pocket;

import java.nio.file.*;
import org.json.*;

/** Replay the checked-in Open-Meteo response through the production decoder. */
public class WeatherParseTest {
    public static void main(String[] args) throws Exception {
        JSONObject raw = new JSONObject(Files.readString(Path.of(args[0])));
        JSONObject result = WeatherApi.parse(raw,45.75,126.65);
        JSONArray hours=result.getJSONArray("hourly"), days=result.getJSONArray("daily");
        if (hours.length()!=25 || days.length()!=7) throw new AssertionError("forecast length");
        JSONArray times=raw.getJSONObject("hourly").getJSONArray("time");
        int i=0;
        String currentHour=result.getString("time").substring(0,13)+":00";
        while(times.getString(i).compareTo(currentHour)<0) i++;
        if (i<1 || !times.getString(i-1).equals(hours.getJSONObject(0).getString("time"))) throw new AssertionError("missing historical hour");
        if (!currentHour.equals(hours.getJSONObject(1).getString("time"))) throw new AssertionError("missing current hour");
        for (int j=0;j<25;j++) if (!times.getString(i+j-1).equals(hours.getJSONObject(j).getString("time"))) throw new AssertionError("wrong hour");
        if (!"m/s".equals(result.getString("windUnit")) || result.getDouble("wind") != 3.32 || hours.getJSONObject(1).getDouble("wind") != 3.56 || hours.getJSONObject(24).getDouble("wind") != 1.5 || days.getJSONObject(0).getDouble("windMax") != 4.69 || days.getJSONObject(6).getDouble("windMax") != 4.06) throw new AssertionError("incorrect wind mapping");
        System.out.println(result.getString("timezone")+" "+result.getString("time")+" "+result.getDouble("temp")+" °C; hours="+hours.length()+"; days="+days.length());
        for (String group : new String[]{"current_units","hourly_units","daily_units"}) {
            JSONObject copy=new JSONObject(raw.toString());
            copy.getJSONObject(group).put(group.equals("daily_units")?"wind_speed_10m_max":"wind_speed_10m","km/h");
            try { WeatherApi.parse(copy,45.75,126.65); throw new AssertionError("mislabeled wind units: "+group); } catch (java.io.IOException expected) { }
        }
        for (Object invalid : new Object[]{-1,JSONObject.NULL,"3.32"}) {
            JSONObject copy=new JSONObject(raw.toString());
            copy.getJSONObject("current").put("wind_speed_10m",invalid);
            try { WeatherApi.parse(copy,45.75,126.65); throw new AssertionError("invalid current wind"); } catch (java.io.IOException expected) { }
        }
        if (result.getDouble("gridLat")!=raw.getDouble("latitude") || result.getDouble("requestLat")!=45.75) throw new AssertionError("lost coordinate provenance");
        try { WeatherApi.parse(raw,35.68,139.69); throw new AssertionError("unrelated grid"); } catch (java.io.IOException expected) { }
        raw.getJSONObject("daily").getJSONArray("temperature_2m_max").put(3,JSONObject.NULL);
        try { WeatherApi.parse(raw,45.75,126.65); throw new AssertionError("accepted missing temperature"); } catch (java.io.IOException expected) { }
    }
}
