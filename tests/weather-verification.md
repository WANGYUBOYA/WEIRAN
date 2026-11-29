# 天气回归

`weather-live-harbin.json` 是 2026-11-25 实际发往 [Open-Meteo](https://open-meteo.com/) 的 HTTPS 请求响应（HTTP 200），不是模拟天气。坐标使用应用哈尔滨预设 45.75,126.65；返回时间为 `2026-11-25T22:30`（Asia/Shanghai），温度 −4.5 °C，WMO 0，10 米风速 3.32 m/s；当前时段 22:00 风速 3.56 m/s，下一时段 23:00 风速 3.05 m/s，首日最高风速 4.69 m/s。原始响应含 168 个小时点、7 个日期；生产解析器从实况时间所在的整点取 24 个小时点。数据源：Open-Meteo，CC BY 4.0。测试夹具不会打包进应用。

复取同一请求会获得当时的预报，不应期待相同温度：

```sh
curl --fail 'https://api.open-meteo.com/v1/forecast?latitude=45.75&longitude=126.65&current=temperature_2m,weather_code,wind_speed_10m&hourly=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_min,temperature_2m_max,weather_code,wind_speed_10m_max&wind_speed_unit=ms&forecast_days=7&timezone=auto'
```

在项目根目录回放已保存的数据，无需在线天气服务：

```sh
node --test tests/weather.test.js tests/charts.test.js
# 原生解析器回放；JDK 17、Android SDK platform 35、JVM JSON 实现
mkdir -p /tmp/xingke-weather
cd /tmp/xingke-weather && curl -fsSLo json.jar https://repo.maven.apache.org/maven2/org/json/json/20240303/json-20240303.jar && cd -
CP="/tmp/xingke-weather:/tmp/xingke-weather/json.jar:$ANDROID_HOME/platforms/android-35/android.jar"
javac -encoding UTF-8 -cp "$CP" -d /tmp/xingke-weather app/src/main/java/org/hmustudent/pocket/WeatherApi.java tests/WeatherParseTest.java
java -cp "$CP" org.hmustudent.pocket.WeatherParseTest tests/weather-live-harbin.json
```

Windows JVM 的 classpath 分隔符为 `;`。原生回放还验证上游返回空温度时解析失败，不会当作 0 °C 显示。
