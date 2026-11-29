# Anonymous client-side HTTP timings only. No cookies, headers, payloads or device traffic are retained.
$urls = @('https://jwweb.hrbmu.edu.cn/','https://www.taobao.com/','https://www.yuketang.cn/','https://app.chaoxing.com/','https://www.5idream.net/','https://xjzx.hrbmu.edu.cn/info/1084/1781.htm')
$urls | ForEach-Object -Parallel {
    $url = $_
    $summary = & curl.exe --disable --silent --noproxy '*' --max-time 15 --proto '=https' --output NUL --write-out '%{http_code},%{time_connect},%{time_appconnect},%{time_total},%{size_download}' $url
    [pscustomobject]@{utc=[DateTime]::UtcNow.ToString('o');url=$url;curlExit=$LASTEXITCODE;status_tcp_tls_total_bytes=$summary}
} -ThrottleLimit 3 | ConvertTo-Json
