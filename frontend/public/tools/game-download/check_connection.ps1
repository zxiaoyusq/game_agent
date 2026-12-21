# 请在单独打开的 PowerShell 和 Codex 终端各运行一次，对照两份结果。
# 不带工厂令牌，不跟随跳转，不改代理或证书检查，不输出响应正文或原始错误。
$site = 'https://pagent.ahagamecenter.com'
$systemCurl = Join-Path ([Environment]::SystemDirectory) 'curl.exe'
Write-Output ("游戏工厂连接检测  " + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz'))
Write-Output ("代理变量是否存在  HTTPS_PROXY={0} ALL_PROXY={1} NO_PROXY={2}" -f
    (Test-Path Env:HTTPS_PROXY), (Test-Path Env:ALL_PROXY), (Test-Path Env:NO_PROXY))

# 用系统默认的 .NET 网络设置对照 curl。只记录状态码或网络错误类别。
try {
    $request = [Net.WebRequest]::Create("$site/api/health")
    $request.AllowAutoRedirect = $false
    $request.UseDefaultCredentials = $false
    $request.Timeout = 8000
    $response = $request.GetResponse()
    try { Write-Output (".NET 健康检查  HTTP=" + [int]$response.StatusCode) }
    finally { $response.Close() }
} catch [Net.WebException] {
    $failure = $_.Exception
    if ($failure.Response) {
        Write-Output (".NET 健康检查  HTTP=" + [int]$failure.Response.StatusCode)
        $failure.Response.Close()
    } else {
        Write-Output (".NET 健康检查  " + $failure.Status)
    }
} catch {
    Write-Output '.NET 健康检查无法执行。'
}

function Test-FactoryEndpoint($method, $path, $expected) {
    # -q 放在首位以忽略个人 curl 配置。只允许输出这四个数值。
    $format = '%{http_code} %{http_connect} %{time_connect} %{time_appconnect}'
    try {
        $metrics = & $systemCurl -q --silent --connect-timeout 6 --max-time 12 -X $method -o NUL -w $format "$site$path" 2>$null
        $code = $LASTEXITCODE
    } catch {
        Write-Output "$method $path  无法启动系统 curl.exe。"
        return
    }
    if ("$metrics" -notmatch '^(\d{3}) (\d{3}) (\d+[.,]\d+) (\d+[.,]\d+)$') {
        Write-Output "$method $path  curl=$code  未获得计时信息。"
        return
    }
    $http, $proxy, $tcp, $tls = $Matches[1], $Matches[2], $Matches[3], $Matches[4]
    $result = if ($proxy -notin '000', '200') { '代理未建立隧道' }
        elseif ($http -ne '000') {
            if ($code -ne 0) { '收到 HTTP 状态，传输未完成' }
            elseif ($http -eq $expected) { '符合预期' }
            else { '收到 HTTP 响应，请核对状态码' }
        }
        elseif ($code -in 5, 6) { '代理或域名解析失败' }
        elseif ($code -in 60, 77) { '证书校验或信任库异常' }
        elseif ($code -eq 35) { 'TLS 握手失败' }
        elseif ($tls -match '[1-9]') { 'TLS 已完成，未收到 HTTP 响应' }
        elseif ($tcp -match '[1-9]') { 'TCP 已连，代理隧道或 TLS 未完成' }
        else { '未确认 TCP 连通，检查解析、代理及网络权限' }
    Write-Output "$method $path  curl=$code HTTP=$http CONNECT=$proxy TCP=$tcp TLS=$tls  $result"
}

Write-Output 'TCP、TLS 为从请求开始到该阶段完成的秒数。CONNECT=000 表示没有代理隧道状态码。'
Test-FactoryEndpoint GET '/api/health' '200'
Test-FactoryEndpoint POST '/mcp/' '401'
Test-FactoryEndpoint GET '/mcp/image-jobs/connection-test/image' '401'
Write-Output '无凭据时预期依次为 200、401、401。HTTP=000 表示没收到 HTTP 响应。'
Write-Output '若仅 Codex 终端失败，请对比其联网权限和代理配置。若两边都失败，请对照同机浏览器的健康检查。'
