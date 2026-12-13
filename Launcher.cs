using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace ITDesk
{
    /// <summary>
    /// Embedded HTTP server hosting the IT Desk frontend SPA and providing native desktop IPC endpoints.
    /// Features:
    /// - Dynamic port binding starting from 8888 (with automatic fallback up to +10 ports)
    /// - Deep linking navigation endpoint (/api/navigate?ticket=123) for notification agent and CLI
    /// - Pending navigation polling (/api/pending-navigation) consumed by React frontend
    /// - Server configuration discovery (/server_config.json)
    /// - Windows DPAPI hardware-encrypted session persistence (/api/desktop/secure-session)
    /// - SPA routing fallback (serves index.html for unmatched routes)
    /// </summary>
    class StaticFileServer
    {
        private HttpListener _listener;
        private string _distDir;
        private int _port;

        public static int PendingTicket = -1;

        public int Port { get { return _port; } }

        public StaticFileServer(string distDir, int startingPort)
        {
            _distDir = distDir;
            _port = startingPort;
        }

        public bool Start()
        {
            for (int p = _port; p < _port + 10; p++)
            {
                try
                {
                    _listener = new HttpListener();
                    _listener.Prefixes.Add(string.Format("http://127.0.0.1:{0}/", p));
                    _listener.Start();
                    _port = p;

                    Thread t = new Thread(ListenLoop);
                    t.IsBackground = true;
                    t.Start();
                    return true;
                }
                catch
                {
                    if (_listener != null)
                    {
                        try { _listener.Close(); } catch { }
                    }
                }
            }
            return false;
        }

        public void Stop()
        {
            try
            {
                if (_listener != null && _listener.IsListening)
                {
                    _listener.Stop();
                    _listener.Close();
                }
            }
            catch { }
        }

        private void ListenLoop()
        {
            while (_listener != null && _listener.IsListening)
            {
                try
                {
                    HttpListenerContext context = _listener.GetContext();
                    ThreadPool.QueueUserWorkItem(ProcessRequest, context);
                }
                catch { }
            }
        }

        private void ProcessRequest(object state)
        {
            HttpListenerContext context = (HttpListenerContext)state;
            try
            {
                string rawPath = context.Request.Url.AbsolutePath;

                // Deep linking endpoint from notification agent / CLI
                if (rawPath.StartsWith("/api/navigate"))
                {
                    string ticketParam = context.Request.QueryString["ticket"];
                    int tNum;
                    if (int.TryParse(ticketParam, out tNum))
                    {
                        PendingTicket = tNum;
                    }
                    byte[] resp = System.Text.Encoding.UTF8.GetBytes("{\"status\":\"ok\",\"ticket\":" + PendingTicket + "}");
                    context.Response.ContentType = "application/json";
                    context.Response.Headers.Add("Access-Control-Allow-Origin", "*");
                    context.Response.StatusCode = 200;
                    context.Response.OutputStream.Write(resp, 0, resp.Length);
                    return;
                }

                if (rawPath.StartsWith("/api/pending-navigation"))
                {
                    int current = Interlocked.Exchange(ref PendingTicket, -1);
                    string json = string.Format("{{\"ticket\":{0}}}", current);
                    byte[] resp = System.Text.Encoding.UTF8.GetBytes(json);
                    context.Response.ContentType = "application/json";
                    context.Response.Headers.Add("Access-Control-Allow-Origin", "*");
                    context.Response.StatusCode = 200;
                    context.Response.OutputStream.Write(resp, 0, resp.Length);
                    return;
                }

                // Manual / frontend-triggered instant synchronization endpoint
                if (rawPath.Equals("/api/sync-now", StringComparison.OrdinalIgnoreCase) ||
                    rawPath.Equals("api/sync-now", StringComparison.OrdinalIgnoreCase))
                {
                    Program.Log("Manual sync requested via /api/sync-now");
                    bool updated = Program.PerformSync(AppDomain.CurrentDomain.BaseDirectory, _distDir, "desktop", true);
                    if (updated)
                    {
                        try
                        {
                            string newDist = Program.ResolveDistDir(AppDomain.CurrentDomain.BaseDirectory);
                            if (!string.IsNullOrEmpty(newDist) && Directory.Exists(newDist))
                            {
                                _distDir = newDist;
                                Program.Log("Updated StaticFileServer serving path to: " + _distDir);
                            }
                        }
                        catch { }
                    }
                    context.Response.StatusCode = 200;
                    context.Response.Headers.Add("Access-Control-Allow-Origin", "*");
                    byte[] ok = System.Text.Encoding.UTF8.GetBytes("{\"status\":\"ok\",\"updated\":" + (updated ? "true" : "false") + "}");
                    context.Response.OutputStream.Write(ok, 0, ok.Length);
                    context.Response.Close();
                    return;
                }

                // Central server configuration endpoint
                if (rawPath.Equals("/server_config.json", StringComparison.OrdinalIgnoreCase) ||
                    rawPath.Equals("server_config.json", StringComparison.OrdinalIgnoreCase) ||
                    rawPath.Equals("/api/server-config", StringComparison.OrdinalIgnoreCase))
                {
                    string rootConfig = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "server_config.json");
                    if (!File.Exists(rootConfig))
                    {
                        rootConfig = Path.Combine(_distDir, "server_config.json");
                    }
                    if (File.Exists(rootConfig))
                    {
                        byte[] cfgBytes = File.ReadAllBytes(rootConfig);
                        context.Response.ContentType = "application/json; charset=utf-8";
                        context.Response.ContentLength64 = cfgBytes.Length;
                        context.Response.Headers.Add("Access-Control-Allow-Origin", "*");
                        context.Response.Headers.Add("Cache-Control", "no-cache, no-store, must-revalidate");
                        context.Response.StatusCode = 200;
                        context.Response.OutputStream.Write(cfgBytes, 0, cfgBytes.Length);
                        context.Response.Close();
                        return;
                    }
                    else
                    {
                        string envHost = Environment.GetEnvironmentVariable("IT_DESK_SERVER_HOST");
                        if (string.IsNullOrEmpty(envHost))
                        {
                            envHost = "127.0.0.1";
                        }
                        byte[] cfgBytes = System.Text.Encoding.UTF8.GetBytes(string.Format("{{\"server_host\":\"{0}\",\"server_port\":8000}}", envHost.Trim()));
                        context.Response.ContentType = "application/json; charset=utf-8";
                        context.Response.ContentLength64 = cfgBytes.Length;
                        context.Response.Headers.Add("Access-Control-Allow-Origin", "*");
                        context.Response.Headers.Add("Cache-Control", "no-cache, no-store, must-revalidate");
                        context.Response.StatusCode = 200;
                        context.Response.OutputStream.Write(cfgBytes, 0, cfgBytes.Length);
                        context.Response.Close();
                        return;
                    }
                }

                // Windows DPAPI Secure Session Endpoints for Enterprise Persistent Login
                if (rawPath.StartsWith("/api/desktop/secure-session"))
                {
                    string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                    string sessionDir = Path.Combine(localAppData, "IT_Desk");
                    string sessionFile = Path.Combine(sessionDir, "dpapi_session.bin");
                    byte[] entropy = System.Text.Encoding.UTF8.GetBytes("ITDesk_DPAPI_Entropy_2026_Secure");

                    context.Response.ContentType = "application/json";
                    context.Response.Headers.Add("Access-Control-Allow-Origin", "*");
                    context.Response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
                    context.Response.Headers.Add("Access-Control-Allow-Headers", "Content-Type");

                    if (context.Request.HttpMethod == "OPTIONS")
                    {
                        context.Response.StatusCode = 200;
                        context.Response.Close();
                        return;
                    }

                    if (context.Request.HttpMethod == "GET")
                    {
                        if (File.Exists(sessionFile))
                        {
                            try
                            {
                                byte[] encrypted = File.ReadAllBytes(sessionFile);
                                byte[] decrypted = System.Security.Cryptography.ProtectedData.Unprotect(
                                    encrypted, entropy, System.Security.Cryptography.DataProtectionScope.CurrentUser
                                );
                                context.Response.StatusCode = 200;
                                context.Response.OutputStream.Write(decrypted, 0, decrypted.Length);
                                context.Response.Close();
                                return;
                            }
                            catch { }
                        }
                        byte[] empty = System.Text.Encoding.UTF8.GetBytes("{\"authenticated\":false}");
                        context.Response.StatusCode = 200;
                        context.Response.OutputStream.Write(empty, 0, empty.Length);
                        context.Response.Close();
                        return;
                    }

                    if (context.Request.HttpMethod == "POST")
                    {
                        try
                        {
                            Directory.CreateDirectory(sessionDir);
                            using (var reader = new StreamReader(context.Request.InputStream, context.Request.ContentEncoding))
                            {
                                string body = reader.ReadToEnd();
                                byte[] plainBytes = System.Text.Encoding.UTF8.GetBytes(body);
                                byte[] encrypted = System.Security.Cryptography.ProtectedData.Protect(
                                    plainBytes, entropy, System.Security.Cryptography.DataProtectionScope.CurrentUser
                                );
                                File.WriteAllBytes(sessionFile, encrypted);
                            }
                            byte[] ok = System.Text.Encoding.UTF8.GetBytes("{\"status\":\"saved\",\"storage\":\"Windows DPAPI\"}");
                            context.Response.StatusCode = 200;
                            context.Response.OutputStream.Write(ok, 0, ok.Length);
                            context.Response.Close();
                            return;
                        }
                        catch (Exception ex)
                        {
                            byte[] err = System.Text.Encoding.UTF8.GetBytes("{\"status\":\"error\",\"message\":\"" + ex.Message + "\"}");
                            context.Response.StatusCode = 500;
                            context.Response.OutputStream.Write(err, 0, err.Length);
                            context.Response.Close();
                            return;
                        }
                    }

                    if (context.Request.HttpMethod == "DELETE")
                    {
                        try
                        {
                            if (File.Exists(sessionFile)) File.Delete(sessionFile);
                        }
                        catch { }
                        byte[] cleared = System.Text.Encoding.UTF8.GetBytes("{\"status\":\"cleared\"}");
                        context.Response.StatusCode = 200;
                        context.Response.OutputStream.Write(cleared, 0, cleared.Length);
                        context.Response.Close();
                        return;
                    }
                }

                // Native desktop protocol launch endpoint (e.g. AnyDesk, RDP)
                if (rawPath.StartsWith("/api/desktop/launch-remote") || rawPath.StartsWith("/api/desktop/launch-url"))
                {
                    string targetUrl = context.Request.QueryString["url"];
                    string provider = context.Request.QueryString["provider"] ?? "anydesk";
                    string target = context.Request.QueryString["target"];

                    if (string.IsNullOrEmpty(targetUrl))
                    {
                        if (!string.IsNullOrEmpty(target))
                        {
                            string cleanTarget = target.Replace(" ", "").Replace("-", "");
                            if (provider.Equals("anydesk", StringComparison.OrdinalIgnoreCase))
                            {
                                targetUrl = "anydesk:" + cleanTarget;
                            }
                            else if (provider.Equals("rdp", StringComparison.OrdinalIgnoreCase))
                            {
                                targetUrl = "rdp://" + cleanTarget;
                            }
                            else
                            {
                                targetUrl = provider + ":" + cleanTarget;
                            }
                        }
                        else
                        {
                            targetUrl = provider.Equals("rdp", StringComparison.OrdinalIgnoreCase) ? "mstsc.exe" : "anydesk:";
                        }
                    }

                    context.Response.ContentType = "application/json";
                    context.Response.Headers.Add("Access-Control-Allow-Origin", "*");
                    context.Response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS");

                    if (context.Request.HttpMethod == "OPTIONS")
                    {
                        context.Response.StatusCode = 200;
                        context.Response.Close();
                        return;
                    }

                    if (!string.IsNullOrEmpty(targetUrl) && (targetUrl.StartsWith("anydesk:", StringComparison.OrdinalIgnoreCase) || targetUrl.StartsWith("rdp:", StringComparison.OrdinalIgnoreCase)))
                    {
                        try
                        {
                            // 1. If provider is AnyDesk, attempt direct executable launch first
                            if (provider.Equals("anydesk", StringComparison.OrdinalIgnoreCase))
                            {
                                string cleanId = (target ?? "").Replace(" ", "").Replace("-", "").Trim();
                                if (string.IsNullOrEmpty(cleanId) && targetUrl.StartsWith("anydesk:", StringComparison.OrdinalIgnoreCase))
                                {
                                    cleanId = targetUrl.Substring("anydesk:".Length).Trim();
                                }

                                string anydeskExe = null;
                                string localLauncherExe = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "AnyDesk.exe");
                                string progFiles1 = @"C:\Program Files (x86)\AnyDesk\AnyDesk.exe";
                                string progFiles2 = @"C:\Program Files\AnyDesk\AnyDesk.exe";

                                if (File.Exists(localLauncherExe)) anydeskExe = localLauncherExe;
                                else if (File.Exists(progFiles1)) anydeskExe = progFiles1;
                                else if (File.Exists(progFiles2)) anydeskExe = progFiles2;
                                else
                                {
                                    // Auto-fetch from network share if not present
                                    string shareExe = @"\\127.0.0.1\IT_Support_Share\System_Resources\AnyDesk.exe";
                                    if (File.Exists(shareExe))
                                    {
                                        try
                                        {
                                            File.Copy(shareExe, localLauncherExe, true);
                                            anydeskExe = localLauncherExe;
                                        }
                                        catch { }
                                    }
                                }

                                if (!string.IsNullOrEmpty(anydeskExe) && File.Exists(anydeskExe))
                                {
                                    ProcessStartInfo psi = new ProcessStartInfo();
                                    psi.FileName = anydeskExe;
                                    if (!string.IsNullOrEmpty(cleanId))
                                    {
                                        psi.Arguments = cleanId;
                                    }
                                    psi.UseShellExecute = true;
                                    Process.Start(psi);

                                    byte[] ok = System.Text.Encoding.UTF8.GetBytes("{\"success\":true,\"url\":\"" + targetUrl + "\",\"method\":\"direct-binary\"}");
                                    context.Response.StatusCode = 200;
                                    context.Response.OutputStream.Write(ok, 0, ok.Length);
                                    context.Response.Close();
                                    return;
                                }
                            }

                            // 2. Fallback to OS URL protocol handler
                            Process.Start(new ProcessStartInfo(targetUrl) { UseShellExecute = true });
                            byte[] okProtocol = System.Text.Encoding.UTF8.GetBytes("{\"success\":true,\"url\":\"" + targetUrl + "\"}");
                            context.Response.StatusCode = 200;
                            context.Response.OutputStream.Write(okProtocol, 0, okProtocol.Length);
                            context.Response.Close();
                            return;
                        }
                        catch (Exception ex)
                        {
                            byte[] err = System.Text.Encoding.UTF8.GetBytes("{\"success\":false,\"error\":\"" + ex.Message.Replace("\"", "\\\"") + "\"}");
                            context.Response.StatusCode = 500;
                            context.Response.OutputStream.Write(err, 0, err.Length);
                            context.Response.Close();
                            return;
                        }
                    }

                    byte[] badReq = System.Text.Encoding.UTF8.GetBytes("{\"success\":false,\"error\":\"Invalid target URL or protocol scheme\"}");
                    context.Response.StatusCode = 400;
                    context.Response.OutputStream.Write(badReq, 0, badReq.Length);
                    context.Response.Close();
                    return;
                }

                // Local hardware workstation identification endpoint (mirrors Electron get-workstation-info)
                if (rawPath.Equals("/api/desktop/workstation-info", StringComparison.OrdinalIgnoreCase))
                {
                    context.Response.ContentType = "application/json; charset=utf-8";
                    context.Response.Headers.Add("Access-Control-Allow-Origin", "*");
                    context.Response.Headers.Add("Cache-Control", "no-cache, no-store, must-revalidate");

                    string macAddr = "";
                    string ipAddr = "";
                    try
                    {
                        foreach (NetworkInterface nic in NetworkInterface.GetAllNetworkInterfaces())
                        {
                            if (nic.OperationalStatus != OperationalStatus.Up) continue;
                            if (nic.NetworkInterfaceType == NetworkInterfaceType.Loopback ||
                                nic.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                            byte[] addrBytes = nic.GetPhysicalAddress().GetAddressBytes();
                            if (addrBytes == null || addrBytes.Length != 6) continue;

                            string candidateMac = string.Join(":", Array.ConvertAll(addrBytes, b => b.ToString("X2")));
                            string candidateIp = "";
                            var ipProps = nic.GetIPProperties();
                            foreach (var ua in ipProps.UnicastAddresses)
                            {
                                if (ua.Address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(ua.Address))
                                {
                                    candidateIp = ua.Address.ToString();
                                    break;
                                }
                            }

                            if (!string.IsNullOrEmpty(candidateIp))
                            {
                                macAddr = candidateMac;
                                ipAddr = candidateIp;
                                break;
                            }
                            if (string.IsNullOrEmpty(macAddr))
                            {
                                macAddr = candidateMac;
                            }
                        }
                    }
                    catch { }

                    var infoObj = new Dictionary<string, object>
                    {
                        { "hostname", Environment.MachineName },
                        { "os", Environment.OSVersion.ToString() },
                        { "ipAddress", ipAddr },
                        { "macAddress", macAddr },
                        { "username", Environment.UserName }
                    };
                    string jsonInfo = new JavaScriptSerializer().Serialize(infoObj);
                    byte[] infoBytes = Encoding.UTF8.GetBytes(jsonInfo);
                    context.Response.StatusCode = 200;
                    context.Response.OutputStream.Write(infoBytes, 0, infoBytes.Length);
                    context.Response.Close();
                    return;
                }

                string filePath = rawPath.TrimStart('/');
                if (string.IsNullOrEmpty(filePath)) filePath = "index.html";

                // Dynamically ensure _distDir reflects current active version directory if updated
                try
                {
                    string latestDist = Program.ResolveDistDir(AppDomain.CurrentDomain.BaseDirectory);
                    if (!string.IsNullOrEmpty(latestDist) && Directory.Exists(latestDist) && !string.Equals(_distDir, latestDist, StringComparison.OrdinalIgnoreCase))
                    {
                        _distDir = latestDist;
                        Program.Log("StaticFileServer switched active distDir to: " + _distDir);
                    }
                }
                catch { }

                string relativePath = filePath.Replace('/', Path.DirectorySeparatorChar);
                string fullPath = Path.Combine(_distDir, relativePath);

                if (!File.Exists(fullPath))
                {
                    // SPA fallback: ONLY fallback to index.html for page navigation routes, NOT for missing static assets!
                    // If a script or style or image is requested, return 404 so browser does NOT evaluate HTML as JavaScript!
                    bool isAssetRequest = filePath.StartsWith("assets", StringComparison.OrdinalIgnoreCase) || 
                                          filePath.StartsWith("/assets", StringComparison.OrdinalIgnoreCase);
                    string reqExt = Path.GetExtension(filePath).ToLower();
                    if (!isAssetRequest && (string.IsNullOrEmpty(reqExt) || reqExt == ".html"))
                    {
                        fullPath = Path.Combine(_distDir, "index.html");
                    }
                }

                if (File.Exists(fullPath))
                {
                    byte[] content = File.ReadAllBytes(fullPath);
                    string ext = Path.GetExtension(fullPath).ToLower();
                    string mime = "application/octet-stream";

                    switch (ext)
                    {
                        case ".html": mime = "text/html; charset=utf-8"; break;
                        case ".js": mime = "application/javascript; charset=utf-8"; break;
                        case ".css": mime = "text/css; charset=utf-8"; break;
                        case ".svg": mime = "image/svg+xml"; break;
                        case ".json": mime = "application/json; charset=utf-8"; break;
                        case ".png": mime = "image/png"; break;
                        case ".jpg":
                        case ".jpeg": mime = "image/jpeg"; break;
                        case ".ico": mime = "image/x-icon"; break;
                        case ".woff": mime = "font/woff"; break;
                        case ".woff2": mime = "font/woff2"; break;
                        case ".ttf": mime = "font/ttf"; break;
                        case ".eot": mime = "application/vnd.ms-fontobject"; break;
                    }

                    context.Response.ContentType = mime;
                    context.Response.ContentLength64 = content.Length;
                    context.Response.Headers.Add("Access-Control-Allow-Origin", "*");
                    context.Response.Headers.Add("Cache-Control", "no-cache, no-store, must-revalidate");
                    context.Response.Headers.Add("Pragma", "no-cache");
                    context.Response.Headers.Add("Expires", "0");
                    context.Response.StatusCode = 200;
                    context.Response.OutputStream.Write(content, 0, content.Length);
                }
                else
                {
                    context.Response.StatusCode = 404;
                }
            }
            catch { }
            finally
            {
                try { context.Response.OutputStream.Close(); } catch { }
            }
        }
    }

    /// <summary>
    /// Enterprise Update Client for IT Desk.
    /// Connects to central HTTP/SMB distribution repository, checks release_manifest.json,
    /// verifies SHA-256 integrity, orchestrates out-of-process launcher & agent updates,
    /// and performs atomic frontend staging, health checks, and rollback.
    /// </summary>
    public static class AppUpdateClient
    {
        public static string GetInstallRoot()
        {
            string env = Environment.GetEnvironmentVariable("IT_SUPPORT_INSTALL_ROOT");
            if (!string.IsNullOrEmpty(env))
            {
                try { Directory.CreateDirectory(env); } catch { }
                return env;
            }
            return @"C:\ITSupport";
        }

        public static string GetDistributionOverride()
        {
            return Environment.GetEnvironmentVariable("IT_SUPPORT_UPDATE_ROOT");
        }

        public static string ComputeSha256(string filePath)
        {
            if (!File.Exists(filePath)) return string.Empty;
            try
            {
                using (var sha = SHA256.Create())
                using (var fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                {
                    byte[] hash = sha.ComputeHash(fs);
                    StringBuilder sb = new StringBuilder();
                    foreach (byte b in hash) sb.Append(b.ToString("x2"));
                    return sb.ToString();
                }
            }
            catch
            {
                return string.Empty;
            }
        }

        public static Dictionary<string, object> FetchManifest(string serverHost)
        {
            string distOverride = GetDistributionOverride();
            if (!string.IsNullOrEmpty(distOverride))
            {
                try
                {
                    if (Directory.Exists(distOverride))
                    {
                        string manifestPath = Path.Combine(distOverride, "release_manifest.json");
                        if (File.Exists(manifestPath))
                        {
                            string json = File.ReadAllText(manifestPath);
                            var js = new JavaScriptSerializer();
                            return js.Deserialize<Dictionary<string, object>>(json);
                        }
                    }
                    else if (distOverride.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || distOverride.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    {
                        using (var wc = new WebClient())
                        {
                            wc.Proxy = null;
                            string url = distOverride.TrimEnd('/') + "/release_manifest.json?t=" + DateTime.UtcNow.Ticks;
                            string json = wc.DownloadString(url);
                            var js = new JavaScriptSerializer();
                            return js.Deserialize<Dictionary<string, object>>(json);
                        }
                    }
                }
                catch (Exception ex)
                {
                    Program.Log("Custom distribution override manifest check note: " + ex.Message);
                }
            }

            // 1. Try HTTP from central backend
            try
            {
                string httpUrl = string.Format("http://{0}:8000/System_Resources/release_manifest.json?t={1}", serverHost, DateTime.UtcNow.Ticks);
                var req = (HttpWebRequest)WebRequest.Create(httpUrl);
                req.Timeout = 3500;
                req.Proxy = null;
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    string json = reader.ReadToEnd();
                    var js = new JavaScriptSerializer();
                    return js.Deserialize<Dictionary<string, object>>(json);
                }
            }
            catch (Exception exHttp)
            {
                Program.Log("HTTP manifest fetch note: " + exHttp.Message + ". Falling back to SMB share...");
            }

            // 2. Try SMB Share
            string[] smbCandidates = new string[]
            {
                string.Format(@"\\{0}\IT_Support_Share\System_Resources\release_manifest.json", serverHost),
                @"\\127.0.0.1\IT_Support_Share\System_Resources\release_manifest.json"
            };

            foreach (string smbPath in smbCandidates)
            {
                try
                {
                    if (File.Exists(smbPath))
                    {
                        string json = File.ReadAllText(smbPath);
                        var js = new JavaScriptSerializer();
                        return js.Deserialize<Dictionary<string, object>>(json);
                    }
                }
                catch (Exception exSmb)
                {
                    Program.Log(string.Format("SMB manifest fetch note ({0}): {1}", smbPath, exSmb.Message));
                }
            }

            return null;
        }

        public static bool DownloadOrCopyAsset(string assetName, string destinationPath, string serverHost)
        {
            string distOverride = GetDistributionOverride();
            if (!string.IsNullOrEmpty(distOverride))
            {
                try
                {
                    if (Directory.Exists(distOverride))
                    {
                        string src = Path.Combine(distOverride, assetName);
                        if (File.Exists(src))
                        {
                            Directory.CreateDirectory(Path.GetDirectoryName(destinationPath));
                            File.Copy(src, destinationPath, true);
                            return true;
                        }
                    }
                    else if (distOverride.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || distOverride.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    {
                        using (var wc = new WebClient())
                        {
                            wc.Proxy = null;
                            Directory.CreateDirectory(Path.GetDirectoryName(destinationPath));
                            wc.DownloadFile(distOverride.TrimEnd('/') + "/" + assetName + "?t=" + DateTime.UtcNow.Ticks, destinationPath);
                            return true;
                        }
                    }
                }
                catch (Exception ex)
                {
                    Program.Log(string.Format("Override asset copy failed ({0}): {1}", assetName, ex.Message));
                }
            }

            // 1. Try HTTP
            try
            {
                string httpUrl = string.Format("http://{0}:8000/System_Resources/{1}?t={2}", serverHost, assetName, DateTime.UtcNow.Ticks);
                using (var wc = new WebClient())
                {
                    wc.Proxy = null;
                    Directory.CreateDirectory(Path.GetDirectoryName(destinationPath));
                    wc.DownloadFile(httpUrl, destinationPath);
                    if (File.Exists(destinationPath) && new FileInfo(destinationPath).Length > 0)
                    {
                        return true;
                    }
                }
            }
            catch (Exception exHttp)
            {
                Program.Log(string.Format("HTTP download failed for {0}: {1}. Trying SMB...", assetName, exHttp.Message));
            }

            // 2. Try SMB
            string[] smbRoots = new string[]
            {
                string.Format(@"\\{0}\IT_Support_Share\System_Resources", serverHost),
                @"\\127.0.0.1\IT_Support_Share\System_Resources"
            };

            foreach (string root in smbRoots)
            {
                try
                {
                    string src = Path.Combine(root, assetName);
                    if (File.Exists(src))
                    {
                        Directory.CreateDirectory(Path.GetDirectoryName(destinationPath));
                        File.Copy(src, destinationPath, true);
                        if (File.Exists(destinationPath) && new FileInfo(destinationPath).Length > 0)
                        {
                            return true;
                        }
                    }
                }
                catch { }
            }

            return false;
        }

        public static void PruneOldVersions(string versionsRoot, string currentVer, string previousVer, int keepCount = 3)
        {
            try
            {
                if (!Directory.Exists(versionsRoot)) return;
                var dirs = new DirectoryInfo(versionsRoot).GetDirectories();
                if (dirs.Length <= keepCount) return;

                // Sort by last write time ascending (oldest first)
                Array.Sort(dirs, (a, b) => a.LastWriteTimeUtc.CompareTo(b.LastWriteTimeUtc));

                int toDelete = dirs.Length - keepCount;
                int deleted = 0;
                foreach (var dir in dirs)
                {
                    if (deleted >= toDelete) break;
                    if (string.Equals(dir.Name, currentVer, StringComparison.OrdinalIgnoreCase)) continue;
                    if (!string.IsNullOrEmpty(previousVer) && string.Equals(dir.Name, previousVer, StringComparison.OrdinalIgnoreCase)) continue;

                    try
                    {
                        dir.Delete(true);
                        deleted++;
                        Program.Log(string.Format("Pruned obsolete version directory: {0}", dir.Name));
                    }
                    catch { }
                }
            }
            catch { }
        }

        public static bool CheckFrontendHealth(int port)
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(string.Format("http://127.0.0.1:{0}/index.html", port));
                req.Timeout = 2500;
                req.Proxy = null;
                using (var res = (HttpWebResponse)req.GetResponse())
                {
                    if (res.StatusCode == HttpStatusCode.OK)
                    {
                        using (var reader = new StreamReader(res.GetResponseStream(), Encoding.UTF8))
                        {
                            string content = reader.ReadToEnd();
                            if (content.IndexOf("<html", StringComparison.OrdinalIgnoreCase) >= 0 || content.IndexOf("<!DOCTYPE", StringComparison.OrdinalIgnoreCase) >= 0)
                            {
                                return true;
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Program.Log("Frontend health probe note: " + ex.Message);
            }
            return false;
        }

        public static string RollbackFrontend(string appFolder)
        {
            try
            {
                string installRoot = GetInstallRoot();
                string appRoot = Path.Combine(installRoot, appFolder);
                string prevFile = Path.Combine(appRoot, "previous_version.txt");
                if (File.Exists(prevFile))
                {
                    string prevVer = File.ReadAllText(prevFile).Trim();
                    string prevVerDir = Path.Combine(appRoot, "versions", prevVer);
                    if (Directory.Exists(prevVerDir) && File.Exists(Path.Combine(prevVerDir, "index.html")))
                    {
                        File.WriteAllText(Path.Combine(appRoot, "current_version.txt"), prevVer);
                        Program.Log(string.Format("CRITICAL: Health check failed. Rolled back {0} to previous working version {1}", appFolder, prevVer));
                        return prevVerDir;
                    }
                }
            }
            catch (Exception ex)
            {
                Program.Log("Rollback attempt failed: " + ex.Message);
            }
            return null;
        }
    }

    /// <summary>
    /// Application entry point and orchestrator for the IT Desk native desktop experience.
    /// Responsibilities:
    /// 1. Enforces single-instance application lifecycle using a named system Mutex.
    /// 2. Deep-link handling: focuses running instance and delivers ticket navigation via HTTP IPC.
    /// 3. Ensures the independent background notification agent (IT_Desk_NotificationAgent.exe) is running.
    /// 4. Auto-detects Python environment (backend/venv) and starts FastAPI backend if running locally.
    /// 5. Hosts frontend via StaticFileServer on port 8888.
    /// 6. Launches isolated desktop application window using Microsoft Edge or Chrome in --app mode.
    /// </summary>
    static class Program
    {
        public static void Log(string msg)
        {
            try
            {
                string line = string.Format("[{0}] {1}\r\n", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"), msg);
                string logFile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "it_desk_launch.log");
                File.AppendAllText(logFile, line);

                string standardLogDir = Path.Combine(AppUpdateClient.GetInstallRoot(), @"ITDesk\update_logs");
                if (Directory.Exists(standardLogDir))
                {
                    File.AppendAllText(Path.Combine(standardLogDir, "it_desk_launch.log"), line);
                }
            }
            catch { }
        }

        public static string ResolveDistDir(string baseDir)
        {
            // 1. Check <installRoot>\ITDesk\current_version.txt
            try
            {
                string standardRoot = Path.Combine(AppUpdateClient.GetInstallRoot(), "ITDesk");
                string curVerFile = Path.Combine(standardRoot, "current_version.txt");
                if (File.Exists(curVerFile))
                {
                    string ver = File.ReadAllText(curVerFile).Trim();
                    if (!string.IsNullOrEmpty(ver))
                    {
                        string verPath = Path.Combine(standardRoot, "versions", ver);
                        if (Directory.Exists(verPath) && File.Exists(Path.Combine(verPath, "index.html")))
                        {
                            Log(string.Format("Serving ITDesk from {0}", verPath));
                            return verPath;
                        }
                    }
                }
            }
            catch { }

            // 2. Relative to baseDir (when launcher is placed in <installRoot>\Launcher)
            try
            {
                string parentDir = Path.GetDirectoryName(baseDir.TrimEnd('\\', '/'));
                if (!string.IsNullOrEmpty(parentDir))
                {
                    string siblingRoot = Path.Combine(parentDir, "ITDesk");
                    string curVerFile = Path.Combine(siblingRoot, "current_version.txt");
                    if (File.Exists(curVerFile))
                    {
                        string ver = File.ReadAllText(curVerFile).Trim();
                        string verPath = Path.Combine(siblingRoot, "versions", ver);
                        if (Directory.Exists(verPath) && File.Exists(Path.Combine(verPath, "index.html")))
                        {
                            Log(string.Format("Serving ITDesk from {0}", verPath));
                            return verPath;
                        }
                    }
                }
            }
            catch { }

            // 3. Fallback: local desktop\dist or dist in baseDir
            string localDesktopDist = Path.Combine(baseDir, @"desktop\dist");
            if (Directory.Exists(localDesktopDist) && File.Exists(Path.Combine(localDesktopDist, "index.html")))
            {
                return localDesktopDist;
            }

            string localDist = Path.Combine(baseDir, "dist");
            if (Directory.Exists(localDist) && File.Exists(Path.Combine(localDist, "index.html")))
            {
                return localDist;
            }

            return Path.Combine(AppUpdateClient.GetInstallRoot(), @"ITDesk\versions\2.0.9");
        }

        static string FindPythonExecutable(string baseDir)
        {
            // 1. Check local virtual environment in backend\venv first!
            string[] venvCandidates = new string[]
            {
                Path.Combine(baseDir, @"backend\venv\Scripts\pythonw.exe"),
                Path.Combine(baseDir, @"backend\venv\Scripts\python.exe"),
                Path.Combine(baseDir, @"venv\Scripts\pythonw.exe"),
                Path.Combine(baseDir, @"venv\Scripts\python.exe")
            };
            foreach (string venvPy in venvCandidates)
            {
                if (File.Exists(venvPy)) return venvPy;
            }

            // 2. Check where.exe python
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo("where.exe", "python");
                psi.UseShellExecute = false;
                psi.RedirectStandardOutput = true;
                psi.CreateNoWindow = true;
                using (Process p = Process.Start(psi))
                {
                    string output = p.StandardOutput.ReadToEnd();
                    p.WaitForExit(1000);
                    if (!string.IsNullOrEmpty(output))
                    {
                        string[] lines = output.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                        foreach (string line in lines)
                        {
                            string candidate = line.Trim();
                            if (File.Exists(candidate) && !candidate.ToLower().Contains("windowsapps"))
                            {
                                return candidate;
                            }
                        }
                    }
                }
            }
            catch { }

            return "python";
        }

        static void StartBackend(string pythonExe, string backendDir)
        {
            try
            {
                string scriptPath = Path.Combine(backendDir, "run_server.py");
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = pythonExe;
                psi.Arguments = string.Format("\"{0}\"", scriptPath);
                psi.WorkingDirectory = backendDir;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                psi.CreateNoWindow = true;
                psi.UseShellExecute = false;

                Process.Start(psi);
                Log("Spawned backend process with run_server.py");
            }
            catch (Exception ex)
            {
                Log("Failed to start backend: " + ex.ToString());
            }
        }

        static void EnsureStartupRegistered(string baseDir)
        {
            if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("IT_SUPPORT_INSTALL_ROOT")))
            {
                // In test environment, skip modifying host registry or task scheduler
                return;
            }
            try
            {
                string agentExe = Path.Combine(baseDir, "IT_Desk_NotificationAgent.exe");
                string stdAgent = Path.Combine(AppUpdateClient.GetInstallRoot(), @"Launcher\IT_Desk_NotificationAgent.exe");
                if (!File.Exists(agentExe) && File.Exists(stdAgent))
                {
                    agentExe = stdAgent;
                }
                if (!File.Exists(agentExe)) return;

                // 1. Registry HKCU\Run
                using (var rk = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                {
                    if (rk != null)
                    {
                        rk.SetValue("ITDeskNotificationAgent", string.Format("\"{0}\"", agentExe));
                    }
                }

                // 2. Windows Task Scheduler (asynchronous so launcher is instant)
                ThreadPool.QueueUserWorkItem(_ =>
                {
                    try
                    {
                        ProcessStartInfo psi = new ProcessStartInfo("schtasks.exe");
                        psi.Arguments = string.Format("/create /tn \"ITDeskNotificationAgent\" /tr \"\\\"{0}\\\"\" /sc onlogon /rl limited /f", agentExe);
                        psi.CreateNoWindow = true;
                        psi.UseShellExecute = false;
                        using (var p = Process.Start(psi))
                        {
                            p.WaitForExit(3000);
                        }
                    }
                    catch { }
                });
            }
            catch (Exception ex)
            {
                Log("EnsureStartupRegistered note: " + ex.Message);
            }
        }

        static void EnsureNotificationAgentRunning(string baseDir)
        {
            if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("IT_SUPPORT_INSTALL_ROOT")))
            {
                // In test environment, skip starting notification agent
                return;
            }
            try
            {
                EnsureStartupRegistered(baseDir);

                Process[] agentProcs = Process.GetProcessesByName("IT_Desk_NotificationAgent");
                if (agentProcs.Length == 0)
                {
                    string agentExe = Path.Combine(baseDir, "IT_Desk_NotificationAgent.exe");
                    string stdAgent = Path.Combine(AppUpdateClient.GetInstallRoot(), @"Launcher\IT_Desk_NotificationAgent.exe");
                    if (!File.Exists(agentExe) && File.Exists(stdAgent))
                    {
                        agentExe = stdAgent;
                    }
                    if (File.Exists(agentExe))
                    {
                        bool launched = false;
                        try
                        {
                            Type wmiType = Type.GetTypeFromProgID("WbemScripting.SWbemLocator");
                            if (wmiType != null)
                            {
                                dynamic locator = Activator.CreateInstance(wmiType);
                                dynamic service = locator.ConnectServer(".", "root\\cimv2");
                                dynamic process = service.Get("Win32_Process");
                                int res = process.Create(string.Format("\"{0}\"", agentExe), Path.GetDirectoryName(agentExe), null, null);
                                if (res == 0) launched = true;
                            }
                        }
                        catch { }

                        if (!launched)
                        {
                            ProcessStartInfo psi = new ProcessStartInfo(agentExe);
                            psi.UseShellExecute = true;
                            psi.WorkingDirectory = Path.GetDirectoryName(agentExe);
                            Process.Start(psi);
                        }
                        Log("Launched detached independent IT_Desk_NotificationAgent (persists until PC shutdown).");
                    }
                    else
                    {
                        Log("Warning: IT_Desk_NotificationAgent.exe not found at: " + agentExe);
                    }
                }
                else
                {
                    Log(string.Format("IT_Desk_NotificationAgent is actively running in background (PID {0}).", agentProcs[0].Id));
                }
            }
            catch (Exception ex)
            {
                Log("Note: Could not spawn notification agent: " + ex.Message);
            }
        }

        [STAThread]
        static void Main(string[] args)
        {
            bool createdNew = true;
            Mutex singleInstanceMutex = null;

            int targetTicket = -1;
            if (args != null && args.Length >= 2 && (args[0] == "--ticket" || args[0] == "-t"))
            {
                int.TryParse(args[1], out targetTicket);
            }

            bool isBackground = args != null && Array.Exists(args, a => 
                a.Equals("--background", StringComparison.OrdinalIgnoreCase) || 
                a.Equals("--silent", StringComparison.OrdinalIgnoreCase));

            string baseDir = AppDomain.CurrentDomain.BaseDirectory;

            // CLI arguments handling for automation & test suite
            if (args != null && Array.Exists(args, a => a.Equals("--update-only", StringComparison.OrdinalIgnoreCase)))
            {
                Log("Update-only execution requested via CLI.");
                CheckAndApplyUpdates(baseDir, "ITDesk", false);
                return;
            }

            if (args != null && Array.Exists(args, a => a.Equals("--health-check-test", StringComparison.OrdinalIgnoreCase)))
            {
                Log("Health check test requested via CLI.");
                string dist = ResolveDistDir(baseDir);
                StaticFileServer srv = new StaticFileServer(dist, 8888);
                bool ok = srv.Start();
                bool healthy = ok && AppUpdateClient.CheckFrontendHealth(srv.Port);
                srv.Stop();
                Environment.Exit(healthy ? 0 : 1);
                return;
            }

            string mutexName = !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("IT_SUPPORT_INSTALL_ROOT"))
                ? "Local\\IT_Desk_App_Mutex_Test_" + Process.GetCurrentProcess().Id
                : "Local\\IT_Desk_Application_Mutex_v2";

            try
            {
                singleInstanceMutex = new Mutex(true, mutexName, out createdNew);
            }
            catch
            {
                createdNew = true;
            }

            // Check for updates on startup before resolving distDir
            try
            {
                CheckAndApplyUpdates(baseDir, "ITDesk", false);
            }
            catch (Exception exUp)
            {
                Log("Startup update check note: " + exUp.Message);
            }

            string distDir = ResolveDistDir(baseDir);

            // Self-healing: If dist is missing or index.html is missing, synchronously sync before launch!
            if (!File.Exists(Path.Combine(distDir, "index.html")))
            {
                Log("Local web assets missing or incomplete. Auto-healing before launch...");
                PerformSync(baseDir, distDir, "desktop", true);
                distDir = ResolveDistDir(baseDir);
            }

            try
            {
                foreach (string oldTmp in Directory.GetFiles(baseDir, "*.old_*.tmp"))
                {
                    try { File.Delete(oldTmp); } catch { }
                }
            }
            catch { }

            string backendDir = Path.Combine(baseDir, "backend");
            Log("==================================================");
            Log("Starting Followup from: " + baseDir);

            // Start recurring background auto-sync timer (initial sync + every 45s)
            StartAutoSyncTimer(baseDir, distDir, "desktop");

            // Self-healing: Refresh desktop & start menu shortcuts to reflect current branding ("Followup")
            RefreshEnterpriseShortcuts(baseDir);

            // Ensure Notification Agent is running in background (keeps running till PC closes)
            EnsureNotificationAgentRunning(baseDir);

            if (!createdNew)
            {
                if (isBackground)
                {
                    Log("Background launch requested, but instance is already running. Exiting cleanly.");
                    return;
                }
                Log("Checking if previous Followup instance is responsive...");
                bool isAlive = IsPortOpen("127.0.0.1", 8888, 400);
                if (isAlive)
                {
                    Log("Active instance found. Focusing existing window...");
                    if (targetTicket > 0)
                    {
                        try
                        {
                            var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:8888/api/navigate?ticket=" + targetTicket);
                            req.Timeout = 1000;
                            using (var res = (HttpWebResponse)req.GetResponse()) { }
                        }
                        catch { }
                    }
                    LaunchDesktopWindow("http://127.0.0.1:8888");
                    return;
                }
                else
                {
                    Log("Previous process was orphaned/dead. Cleaning up...");
                    KillOrphanedInstances();
                }
            }

            try
            {
                if (targetTicket > 0)
                {
                    StaticFileServer.PendingTicket = targetTicket;
                }

                // 1. Start embedded local UI web server (Port 8888)
                StaticFileServer staticServer = new StaticFileServer(distDir, 8888);
                bool staticStarted = staticServer.Start();
                Log(string.Format("Local UI server started on port {0}: {1}", staticServer.Port, staticStarted));

                // Frontend health verification & automatic rollback if needed
                if (staticStarted)
                {
                    bool healthy = AppUpdateClient.CheckFrontendHealth(staticServer.Port);
                    if (!healthy)
                    {
                        Log(string.Format("Frontend health probe failed on port {0}! Initiating automatic rollback...", staticServer.Port));
                        string rollbackDir = AppUpdateClient.RollbackFrontend("ITDesk");
                        if (!string.IsNullOrEmpty(rollbackDir))
                        {
                            staticServer.Stop();
                            distDir = rollbackDir;
                            staticServer = new StaticFileServer(distDir, 8888);
                            staticServer.Start();
                            AppUpdateClient.CheckFrontendHealth(staticServer.Port);
                        }
                    }
                }

                // 2. Start central backend server if present and configured for local running
                if (Directory.Exists(backendDir))
                {
                    string cfgFile = Path.Combine(baseDir, "server_config.json");
                    bool isRemoteServer = false;
                    if (File.Exists(cfgFile))
                    {
                        try
                        {
                            string cfgText = File.ReadAllText(cfgFile);
                            if (!cfgText.Contains("\"127.0.0.1\"") && !cfgText.Contains("\"localhost\""))
                            {
                                isRemoteServer = true;
                            }
                        }
                        catch { }
                    }

                    if (!isRemoteServer)
                    {
                        bool backendRunning = IsPortOpen("127.0.0.1", 8000, 300);
                        Log("Central backend on port 8000 already running: " + backendRunning);
                        if (!backendRunning)
                        {
                            string py = FindPythonExecutable(baseDir);
                            Log("Using Python executable: " + py);
                            StartBackend(py, backendDir);

                            for (int i = 0; i < 20; i++)
                            {
                                Thread.Sleep(100);
                                if (IsPortOpen("127.0.0.1", 8000, 150))
                                {
                                    Log("Central backend is now active and responding on port 8000.");
                                    break;
                                }
                            }
                        }
                    }
                    else
                    {
                        Log("Configured for remote central server. Skipping local backend startup.");
                    }
                }

                // 3. Ensure always-on independent Windows notification agent is running!
                EnsureNotificationAgentRunning(baseDir);

                // 4. Launch dedicated standalone desktop application window
                string targetUrl = string.Format("http://127.0.0.1:{0}", staticServer.Port);
                if (isBackground)
                {
                    Log("Started Followup in background mode. UI window not launched.");
                    while (true)
                    {
                        Thread.Sleep(5000);
                    }
                }
                else
                {
                    Log("Opening native app window to: " + targetUrl);
                    Process appProc = LaunchDesktopWindow(targetUrl);

                    if (appProc != null)
                    {
                        Log(string.Format("Browser process started with PID {0}. Running local UI server on port {1}...", appProc.Id, staticServer.Port));
                        while (true)
                        {
                            Thread.Sleep(5000);
                        }
                    }
                    else
                    {
                        while (true)
                        {
                            Thread.Sleep(5000);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Log("Fatal exception in Main: " + ex.ToString());
                MessageBox.Show("Error launching Followup:\n" + ex.Message, "Followup", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally
            {
                if (singleInstanceMutex != null)
                {
                    try { singleInstanceMutex.ReleaseMutex(); } catch { }
                    try { singleInstanceMutex.Close(); } catch { }
                }
            }
        }

        static void KillOrphanedInstances()
        {
            try
            {
                int currentId = Process.GetCurrentProcess().Id;
                foreach (var p in Process.GetProcessesByName("IT_Desk"))
                {
                    if (p.Id != currentId)
                    {
                        try { p.Kill(); } catch { }
                    }
                }
            }
            catch { }
        }

        static void SafeUpdateBinary(string src, string dst)
        {
            try
            {
                if (!File.Exists(src)) return;
                if (File.Exists(dst))
                {
                    FileInfo fiSrc = new FileInfo(src);
                    FileInfo fiDst = new FileInfo(dst);
                    DateTime srcTime = fiSrc.LastWriteTimeUtc;
                    DateTime dstTime = fiDst.LastWriteTimeUtc;
                    if (fiSrc.Length == fiDst.Length && Math.Abs((srcTime - dstTime).TotalSeconds) < 2) return;

                    string tempOld = dst + ".old_" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".tmp";
                    try
                    {
                        File.Move(dst, tempOld);
                    }
                    catch
                    {
                        return;
                    }
                    try
                    {
                        File.Copy(src, dst, true);
                    }
                    catch
                    {
                        try { File.Move(tempOld, dst); } catch { }
                        return;
                    }
                    try { File.Delete(tempOld); } catch { }
                }
                else
                {
                    File.Copy(src, dst, true);
                }
            }
            catch { }
        }

        private static System.Threading.Timer _syncTimer = null;
        private static bool _isSyncing = false;

        public static void StartAutoSyncTimer(string baseDir, string distDir, string appType)
        {
            // Initial sync 3 seconds after launch, then every 45 seconds while app is running
            _syncTimer = new System.Threading.Timer(_ =>
            {
                try
                {
                    PerformSync(baseDir, distDir, appType, false);
                }
                catch { }
            }, null, 3000, 45000);
        }

        public static bool CheckAndApplyUpdates(string baseDir, string appFolder, bool force)
        {
            try
            {
                string serverHost = GetServerHost();
                var manifest = AppUpdateClient.FetchManifest(serverHost);
                if (manifest == null)
                {
                    Log("Manifest unavailable. System running in resilient offline mode.");
                    return false;
                }

                if (!manifest.ContainsKey("components"))
                {
                    Log("Manifest missing 'components' dictionary.");
                    return false;
                }

                var comps = manifest["components"] as Dictionary<string, object>;
                if (comps == null) return false;

                string installRoot = AppUpdateClient.GetInstallRoot();
                string launcherDir = Path.Combine(installRoot, "Launcher");
                try { Directory.CreateDirectory(launcherDir); } catch { }

                // 1. Ensure Standalone Updater (AppUpdater.exe) is present & current
                string updaterExe = Path.Combine(launcherDir, "AppUpdater.exe");
                if (!File.Exists(updaterExe))
                {
                    updaterExe = Path.Combine(baseDir, "AppUpdater.exe");
                }
                if (comps.ContainsKey("updater"))
                {
                    var updaterComp = comps["updater"] as Dictionary<string, object>;
                    if (updaterComp != null && updaterComp.ContainsKey("sha256"))
                    {
                        string expectedUpdaterSha = updaterComp["sha256"].ToString();
                        string currentUpdaterSha = File.Exists(updaterExe) ? AppUpdateClient.ComputeSha256(updaterExe) : "";
                        if (!string.Equals(currentUpdaterSha, expectedUpdaterSha, StringComparison.OrdinalIgnoreCase))
                        {
                            string targetUpdater = Path.Combine(launcherDir, "AppUpdater.exe");
                            string stagedUpdater = targetUpdater + ".staged";
                            if (AppUpdateClient.DownloadOrCopyAsset("AppUpdater.exe", stagedUpdater, serverHost))
                            {
                                if (string.Equals(AppUpdateClient.ComputeSha256(stagedUpdater), expectedUpdaterSha, StringComparison.OrdinalIgnoreCase))
                                {
                                    File.Copy(stagedUpdater, targetUpdater, true);
                                    updaterExe = targetUpdater;
                                    Log("Updated AppUpdater.exe to latest release.");
                                }
                                try { File.Delete(stagedUpdater); } catch { }
                            }
                        }
                    }
                }

                // 2. Check Frontend Update FIRST (ensures latest UI assets are staged before any launcher relaunch)
                bool frontendUpdated = false;
                string frontendCompKey = appFolder.Equals("DepartmentReporter", StringComparison.OrdinalIgnoreCase)
                    ? "department_reporter_frontend"
                    : "it_desk_frontend";

                if (comps.ContainsKey(frontendCompKey))
                {
                    var fComp = comps[frontendCompKey] as Dictionary<string, object>;
                    if (fComp != null && fComp.ContainsKey("version") && fComp.ContainsKey("archive") && fComp.ContainsKey("archive_sha256"))
                    {
                        string manifestVer = fComp["version"].ToString();
                        string archiveName = fComp["archive"].ToString();
                        string expectedArchiveSha = fComp["archive_sha256"].ToString();

                        string appRoot = Path.Combine(installRoot, appFolder);
                        string currentVerFile = Path.Combine(appRoot, "current_version.txt");
                        string currentVer = File.Exists(currentVerFile) ? File.ReadAllText(currentVerFile).Trim() : "";
                        string currentShaFile = Path.Combine(appRoot, "current_sha256.txt");
                        string currentSha = File.Exists(currentShaFile) ? File.ReadAllText(currentShaFile).Trim() : "";

                        string targetVerDir = Path.Combine(appRoot, "versions", manifestVer);
                        bool updateNeeded = force
                            || !string.Equals(currentVer, manifestVer, StringComparison.OrdinalIgnoreCase)
                            || (!string.IsNullOrEmpty(currentSha) && !string.Equals(currentSha, expectedArchiveSha, StringComparison.OrdinalIgnoreCase))
                            || string.IsNullOrEmpty(currentSha)
                            || !Directory.Exists(targetVerDir)
                            || !File.Exists(Path.Combine(targetVerDir, "index.html"));

                        if (updateNeeded)
                        {
                            Log(string.Format("Frontend update required for {0}: {1} -> {2}", appFolder, currentVer, manifestVer));
                            string stagingDir = Path.Combine(appRoot, "staging");
                            Directory.CreateDirectory(stagingDir);
                            string stagedZip = Path.Combine(stagingDir, archiveName);

                            if (AppUpdateClient.DownloadOrCopyAsset(archiveName, stagedZip, serverHost))
                            {
                                string actualZipSha = AppUpdateClient.ComputeSha256(stagedZip);
                                if (!string.Equals(actualZipSha, expectedArchiveSha, StringComparison.OrdinalIgnoreCase))
                                {
                                    Log(string.Format("CRITICAL: Frontend archive hash mismatch! Expected {0}, got {1}. Update aborted.", expectedArchiveSha, actualZipSha));
                                    try { File.Delete(stagedZip); } catch { }
                                }
                                else
                                {
                                    string extractDir = Path.Combine(stagingDir, "extract_" + Guid.NewGuid().ToString("N").Substring(0, 8));
                                    ZipFile.ExtractToDirectory(stagedZip, extractDir);

                                    if (File.Exists(Path.Combine(extractDir, "index.html")))
                                    {
                                        Directory.CreateDirectory(Path.GetDirectoryName(targetVerDir));
                                        if (Directory.Exists(targetVerDir))
                                        {
                                            try { Directory.Delete(targetVerDir, true); } catch { }
                                        }
                                        Directory.Move(extractDir, targetVerDir);

                                        // Record previous version for rollback
                                        if (!string.IsNullOrEmpty(currentVer) && !string.Equals(currentVer, manifestVer))
                                        {
                                            File.WriteAllText(Path.Combine(appRoot, "previous_version.txt"), currentVer);
                                        }
                                        File.WriteAllText(currentVerFile, manifestVer);
                                        File.WriteAllText(currentShaFile, expectedArchiveSha);

                                        string logDir = Path.Combine(appRoot, "update_logs");
                                        Directory.CreateDirectory(logDir);
                                        File.AppendAllText(Path.Combine(logDir, "update.log"),
                                            string.Format("[{0}] Successfully updated {1} to version {2}\r\n", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"), appFolder, manifestVer));

                                        Log(string.Format("Activated {0} version {1}.", appFolder, manifestVer));

                                        // Prune old versions (keep latest 3)
                                        AppUpdateClient.PruneOldVersions(Path.Combine(appRoot, "versions"), manifestVer, currentVer, 3);

                                        try { File.Delete(stagedZip); } catch { }
                                        frontendUpdated = true;
                                    }
                                    else
                                    {
                                        Log("Extracted frontend archive is missing index.html! Aborting update.");
                                        try { Directory.Delete(extractDir, true); } catch { }
                                        try { File.Delete(stagedZip); } catch { }
                                    }
                                }
                            }
                            else
                            {
                                Log(string.Format("Failed to download frontend archive {0}.", archiveName));
                            }
                        }
                    }
                }

                // 3. Check Notification Agent Update (IT Desk Only)
                if (appFolder.Equals("ITDesk", StringComparison.OrdinalIgnoreCase) && comps.ContainsKey("notification_agent"))
                {
                    var aComp = comps["notification_agent"] as Dictionary<string, object>;
                    if (aComp != null && aComp.ContainsKey("sha256"))
                    {
                        string expectedAgentSha = aComp["sha256"].ToString();
                        string agentExe = Path.Combine(launcherDir, "IT_Desk_NotificationAgent.exe");
                        if (!File.Exists(agentExe)) agentExe = Path.Combine(baseDir, "IT_Desk_NotificationAgent.exe");

                        string currentAgentSha = File.Exists(agentExe) ? AppUpdateClient.ComputeSha256(agentExe) : "";
                        if (!string.Equals(currentAgentSha, expectedAgentSha, StringComparison.OrdinalIgnoreCase))
                        {
                            Log("Newer Notification Agent detected. Staging agent update...");
                            string targetAgent = Path.Combine(launcherDir, "IT_Desk_NotificationAgent.exe");
                            string stagedAgent = targetAgent + ".staged";
                            if (AppUpdateClient.DownloadOrCopyAsset("IT_Desk_NotificationAgent.exe", stagedAgent, serverHost))
                            {
                                string actualAgentSha = AppUpdateClient.ComputeSha256(stagedAgent);
                                if (string.Equals(actualAgentSha, expectedAgentSha, StringComparison.OrdinalIgnoreCase))
                                {
                                    if (File.Exists(updaterExe))
                                    {
                                        Log("Running AppUpdater to update Notification Agent...");
                                        ProcessStartInfo psi = new ProcessStartInfo(updaterExe);
                                        psi.Arguments = string.Format("--mode update-agent --target \"{0}\" --staged \"{1}\" --sha256 {2} --relaunch",
                                            targetAgent, stagedAgent, expectedAgentSha);
                                        psi.UseShellExecute = false;
                                        psi.CreateNoWindow = true;
                                        psi.WindowStyle = ProcessWindowStyle.Hidden;
                                        using (var p = Process.Start(psi))
                                        {
                                            p.WaitForExit(15000);
                                        }
                                        Log("Notification Agent update applied successfully.");
                                    }
                                }
                                else
                                {
                                    Log("Integrity check failed for Notification Agent. Aborted.");
                                    try { File.Delete(stagedAgent); } catch { }
                                }
                            }
                        }
                    }
                }

                // 4. Check Launcher Self-Update
                string launcherCompKey = appFolder.Equals("DepartmentReporter", StringComparison.OrdinalIgnoreCase) 
                    ? "department_reporter_launcher" 
                    : "it_desk_launcher";

                if (comps.ContainsKey(launcherCompKey))
                {
                    var lComp = comps[launcherCompKey] as Dictionary<string, object>;
                    if (lComp != null && lComp.ContainsKey("sha256") && lComp.ContainsKey("file"))
                    {
                        string expectedLauncherSha = lComp["sha256"].ToString();
                        string launcherFileName = lComp["file"].ToString();

                        string currentExe = Process.GetCurrentProcess().MainModule.FileName;
                        if (!currentExe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || currentExe.IndexOf("python", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            currentExe = Path.Combine(launcherDir, launcherFileName);
                        }

                        if (File.Exists(currentExe))
                        {
                            string currentLauncherSha = AppUpdateClient.ComputeSha256(currentExe);
                            if (!string.Equals(currentLauncherSha, expectedLauncherSha, StringComparison.OrdinalIgnoreCase))
                            {
                                Log(string.Format("Newer launcher version detected for {0}. Staging self-update...", launcherFileName));
                                string stagedLauncher = currentExe + ".staged";
                                if (AppUpdateClient.DownloadOrCopyAsset(launcherFileName, stagedLauncher, serverHost))
                                {
                                    string actualStagedSha = AppUpdateClient.ComputeSha256(stagedLauncher);
                                    if (string.Equals(actualStagedSha, expectedLauncherSha, StringComparison.OrdinalIgnoreCase))
                                    {
                                        if (File.Exists(updaterExe))
                                        {
                                            Log("Launching AppUpdater for out-of-process self-replacement...");
                                            ProcessStartInfo psi = new ProcessStartInfo(updaterExe);
                                            psi.Arguments = string.Format("--mode update-launcher --target \"{0}\" --staged \"{1}\" --sha256 {2} --relaunch --pid {3}",
                                                currentExe, stagedLauncher, expectedLauncherSha, Process.GetCurrentProcess().Id);
                                            psi.UseShellExecute = false;
                                            psi.CreateNoWindow = true;
                                            psi.WindowStyle = ProcessWindowStyle.Hidden;
                                            Process.Start(psi);
                                            Log("Exiting current launcher process to complete update.");
                                            Environment.Exit(0);
                                            return true;
                                        }
                                        else
                                        {
                                            Log("Warning: AppUpdater.exe missing. Cannot safely self-replace running launcher.");
                                        }
                                    }
                                    else
                                    {
                                        Log(string.Format("Integrity error on staged launcher: expected={0}, actual={1}. Aborting launcher update.", expectedLauncherSha, actualStagedSha));
                                        try { File.Delete(stagedLauncher); } catch { }
                                    }
                                }
                            }
                        }
                    }
                }

                return frontendUpdated;
            }
            catch (Exception ex)
            {
                Log("Update check error: " + ex.ToString());
                return false;
            }
        }

        public static bool PerformSync(string baseDir, string localDistDir, string appType, bool force)
        {
            if (_isSyncing) return false;
            _isSyncing = true;
            try
            {
                string appFolder = appType.IndexOf("department", StringComparison.OrdinalIgnoreCase) >= 0 
                    ? "DepartmentReporter" 
                    : "ITDesk";

                bool manifestUpdated = CheckAndApplyUpdates(baseDir, appFolder, force);
                if (manifestUpdated)
                {
                    return true;
                }

                return PerformLegacySyncInternal(baseDir, localDistDir, appType, force);
            }
            finally
            {
                _isSyncing = false;
            }
        }

        public static bool PerformLegacySync(string baseDir, string localDistDir, string appType, bool force)
        {
            if (_isSyncing) return false;
            _isSyncing = true;
            try
            {
                return PerformLegacySyncInternal(baseDir, localDistDir, appType, force);
            }
            finally
            {
                _isSyncing = false;
            }
        }

        private static bool PerformLegacySyncInternal(string baseDir, string localDistDir, string appType, bool force)
        {
            try
            {
                string serverHost = GetServerHost();
                bool syncSuccess = false;

                // 1. Primary Strategy: Ultra-Fast LAN HTTP Sync (http://127.0.0.1:8000/System_Resources/)
                try
                {
                    string remoteVerUrl = string.Format("http://{0}:8000/System_Resources/{1}/dist/version.json?t={2}", serverHost, appType, DateTime.UtcNow.Ticks);
                    using (WebClient wc = new WebClient())
                    {
                        wc.Proxy = null;
                        wc.Headers.Add("Cache-Control", "no-cache");
                        string remoteVerJson = wc.DownloadString(remoteVerUrl).Trim();
                        string localVerFile = Path.Combine(localDistDir, "version.json");
                        string localVerJson = File.Exists(localVerFile) ? File.ReadAllText(localVerFile).Trim() : "";

                        bool updateNeeded = force || string.IsNullOrEmpty(localVerJson) || (remoteVerJson != localVerJson) || !File.Exists(Path.Combine(localDistDir, "index.html"));

                        if (updateNeeded)
                        {
                            Log(string.Format("New version detected over HTTP ({0} vs {1}). Downloading update package...", remoteVerJson, localVerJson));
                            string zipUrl = string.Format("http://{0}:8000/System_Resources/package.zip?t={1}", serverHost, DateTime.UtcNow.Ticks);
                            string tempZip = Path.Combine(Path.GetTempPath(), "Enterprise_package_" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".zip");
                            string tempExtract = Path.Combine(Path.GetTempPath(), "Enterprise_Extract_" + Guid.NewGuid().ToString("N").Substring(0, 8));

                            try
                            {
                                wc.DownloadFile(zipUrl, tempZip);
                                if (File.Exists(tempZip) && new FileInfo(tempZip).Length > 1000)
                                {
                                    System.IO.Compression.ZipFile.ExtractToDirectory(tempZip, tempExtract);

                                    string extractedDist = Path.Combine(tempExtract, appType, "dist");
                                    if (!Directory.Exists(extractedDist))
                                    {
                                        extractedDist = Path.Combine(tempExtract, "dist");
                                    }

                                    if (Directory.Exists(extractedDist) && File.Exists(Path.Combine(extractedDist, "index.html")))
                                    {
                                        DeployUpdatedAssets(extractedDist, localDistDir, baseDir, tempExtract, appType);
                                        Log("HTTP auto-sync successfully updated web assets and binaries.");
                                        syncSuccess = true;
                                    }
                                }
                            }
                            finally
                            {
                                try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
                                try { if (Directory.Exists(tempExtract)) Directory.Delete(tempExtract, true); } catch { }
                            }
                        }
                        else
                        {
                            syncSuccess = true; // Local is already latest
                        }
                    }
                }
                catch (Exception exHttp)
                {
                    Log("HTTP sync note: " + exHttp.Message + ". Falling back to SMB share...");
                }

                // 2. Secondary Strategy: UNC SMB Share Fallback
                if (!syncSuccess)
                {
                    try
                    {
                        string shareRes = string.Format(@"\\{0}\IT_Support_Share\System_Resources", serverHost);
                        if (!Directory.Exists(shareRes))
                        {
                            shareRes = @"\\127.0.0.1\IT_Support_Share\System_Resources";
                        }

                        if (Directory.Exists(shareRes))
                        {
                            string shareDist = Path.Combine(shareRes, appType, "dist");
                            if (!Directory.Exists(shareDist)) shareDist = Path.Combine(shareRes, "dist");

                            if (Directory.Exists(shareDist))
                            {
                                string shareVer = Path.Combine(shareDist, "version.json");
                                string localVer = Path.Combine(localDistDir, "version.json");
                                bool updateNeeded = force || !File.Exists(localVer) || !File.Exists(Path.Combine(localDistDir, "index.html"));

                                if (!updateNeeded && File.Exists(shareVer) && File.Exists(localVer))
                                {
                                    string v1 = File.ReadAllText(shareVer).Trim();
                                    string v2 = File.ReadAllText(localVer).Trim();
                                    if (v1 != v2) updateNeeded = true;
                                }

                                if (updateNeeded)
                                {
                                    DeployUpdatedAssets(shareDist, localDistDir, baseDir, shareRes, appType);
                                    Log("SMB share auto-sync successfully updated web assets and binaries.");
                                    syncSuccess = true;
                                }
                            }
                        }
                    }
                    catch (Exception exSmb)
                    {
                        Log("SMB sync note: " + exSmb.Message);
                    }
                }

                // Clean up temporary old binary backups
                try
                {
                    foreach (string oldTmp in Directory.GetFiles(baseDir, "*.old_*.tmp"))
                    {
                        try { File.Delete(oldTmp); } catch { }
                    }
                }
                catch { }

                return syncSuccess;
            }
            catch (Exception ex)
            {
                Log("Legacy sync error: " + ex.ToString());
                return false;
            }
        }

        public static string ExtractVersionTag(string jsonContent, string fallbackVer)
        {
            if (string.IsNullOrEmpty(jsonContent)) return fallbackVer;
            try
            {
                int idx = jsonContent.IndexOf("\"semver\"", StringComparison.OrdinalIgnoreCase);
                if (idx < 0) idx = jsonContent.IndexOf("\"version_name\"", StringComparison.OrdinalIgnoreCase);
                if (idx >= 0)
                {
                    int colon = jsonContent.IndexOf(':', idx);
                    if (colon >= 0)
                    {
                        int q1 = jsonContent.IndexOf('"', colon);
                        if (q1 >= 0)
                        {
                            int q2 = jsonContent.IndexOf('"', q1 + 1);
                            if (q2 > q1)
                            {
                                string v = jsonContent.Substring(q1 + 1, q2 - q1 - 1).Trim();
                                if (!string.IsNullOrEmpty(v)) return v;
                            }
                        }
                    }
                }

                int vIdx = jsonContent.IndexOf("\"version\"", StringComparison.OrdinalIgnoreCase);
                if (vIdx >= 0)
                {
                    int colon = jsonContent.IndexOf(':', vIdx);
                    if (colon >= 0)
                    {
                        string rest = jsonContent.Substring(colon + 1).TrimStart();
                        if (rest.StartsWith("\""))
                        {
                            int q2 = rest.IndexOf('"', 1);
                            if (q2 > 1)
                            {
                                string v = rest.Substring(1, q2 - 1).Trim();
                                if (!string.IsNullOrEmpty(v)) return v;
                            }
                        }
                    }
                }
            }
            catch { }
            return fallbackVer;
        }

        private static void DeployUpdatedAssets(string sourceDistDir, string localDistDir, string baseDir, string binariesSourceDir, string appType)
        {
            // 1. Copy into localDistDir for compatibility
            try
            {
                CopyDirectoryRecursive(sourceDistDir, localDistDir);
            }
            catch { }

            // 2. Also update sibling legacy directory if present
            try
            {
                string parentDir = Path.GetDirectoryName(baseDir.TrimEnd('\\', '/'));
                if (!string.IsNullOrEmpty(parentDir))
                {
                    string altDir = Path.Combine(parentDir, "IT Desk", appType, "dist");
                    if (Directory.Exists(Path.GetDirectoryName(altDir)))
                    {
                        CopyDirectoryRecursive(sourceDistDir, altDir);
                    }
                }
            }
            catch { }

            // 3. Update C:\ITSupport\ITDesk versioned folder
            try
            {
                string verJsonFile = Path.Combine(sourceDistDir, "version.json");
                string verJson = File.Exists(verJsonFile) ? File.ReadAllText(verJsonFile).Trim() : "";
                string verTag = ExtractVersionTag(verJson, "2.0.9");

                string stdRoot = @"C:\ITSupport\ITDesk";
                string verDir = Path.Combine(stdRoot, "versions", verTag);
                Directory.CreateDirectory(verDir);
                CopyDirectoryRecursive(sourceDistDir, verDir);
                File.WriteAllText(Path.Combine(stdRoot, "current_version.txt"), verTag);

                string logDir = Path.Combine(stdRoot, "update_logs");
                Directory.CreateDirectory(logDir);
                File.AppendAllText(Path.Combine(logDir, "update.log"),
                    string.Format("[{0}] Successfully updated ITDesk to version {1}\r\n", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"), verTag));
            }
            catch (Exception exV)
            {
                Log("Versioned update note: " + exV.Message);
            }

            // 4. Update binaries in C:\ITSupport\Launcher and baseDir
            try
            {
                string stdLauncher = @"C:\ITSupport\Launcher";
                Directory.CreateDirectory(stdLauncher);

                string srcExe = Path.Combine(binariesSourceDir, "IT_Desk.exe");
                if (File.Exists(srcExe))
                {
                    SafeUpdateBinary(srcExe, Path.Combine(stdLauncher, "IT_Desk.exe"));
                    SafeUpdateBinary(srcExe, Path.Combine(baseDir, "IT_Desk.exe"));
                }

                string srcAgent = Path.Combine(binariesSourceDir, "IT_Desk_NotificationAgent.exe");
                if (File.Exists(srcAgent))
                {
                    SafeUpdateBinary(srcAgent, Path.Combine(stdLauncher, "IT_Desk_NotificationAgent.exe"));
                    SafeUpdateBinary(srcAgent, Path.Combine(baseDir, "IT_Desk_NotificationAgent.exe"));
                }

                string srcIcon = Path.Combine(binariesSourceDir, "app_icon.ico");
                if (File.Exists(srcIcon))
                {
                    SafeUpdateBinary(srcIcon, Path.Combine(stdLauncher, "app_icon.ico"));
                    SafeUpdateBinary(srcIcon, Path.Combine(baseDir, "app_icon.ico"));
                }

                string srcCfg = Path.Combine(binariesSourceDir, "server_config.json");
                if (File.Exists(srcCfg))
                {
                    SafeUpdateBinary(srcCfg, Path.Combine(stdLauncher, "server_config.json"));
                    SafeUpdateBinary(srcCfg, Path.Combine(baseDir, "server_config.json"));
                }
            }
            catch { }

            RefreshEnterpriseShortcuts(baseDir);
        }

        static string GetServerHost()
        {
            try
            {
                string envHost = Environment.GetEnvironmentVariable("IT_DESK_SERVER_HOST");
                if (!string.IsNullOrEmpty(envHost) && !envHost.Trim().Equals("localhost", StringComparison.OrdinalIgnoreCase) && !envHost.Trim().Equals("127.0.0.1"))
                {
                    return envHost.Trim();
                }
                string localCfg = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "server_config.json");
                if (File.Exists(localCfg))
                {
                    string txt = File.ReadAllText(localCfg);
                    int idx = txt.IndexOf("\"server_host\"", StringComparison.OrdinalIgnoreCase);
                    if (idx >= 0)
                    {
                        int colon = txt.IndexOf(':', idx);
                        if (colon >= 0)
                        {
                            int q1 = txt.IndexOf('"', colon);
                            if (q1 >= 0)
                            {
                                int q2 = txt.IndexOf('"', q1 + 1);
                                if (q2 > q1)
                                {
                                    string h = txt.Substring(q1 + 1, q2 - q1 - 1).Trim();
                                    if (!string.IsNullOrEmpty(h) && !h.Equals("localhost", StringComparison.OrdinalIgnoreCase) && !h.Equals("127.0.0.1"))
                                    {
                                        return h;
                                    }
                                }
                            }
                        }
                    }
                }
            }
            catch { }
            return "127.0.0.1";
        }

        static void CopyDirectoryRecursive(string sourceDir, string targetDir)
        {
            Directory.CreateDirectory(targetDir);
            foreach (string file in Directory.GetFiles(sourceDir))
            {
                string dest = Path.Combine(targetDir, Path.GetFileName(file));
                File.Copy(file, dest, true);
            }
            foreach (string dir in Directory.GetDirectories(sourceDir))
            {
                string dest = Path.Combine(targetDir, Path.GetFileName(dir));
                CopyDirectoryRecursive(dir, dest);
            }
        }

        static bool IsPortOpen(string host, int port, int timeoutMs)
        {
            try
            {
                using (var client = new TcpClient())
                {
                    var result = client.BeginConnect(host, port, null, null);
                    var success = result.AsyncWaitHandle.WaitOne(timeoutMs);
                    if (!success) return false;
                    client.EndConnect(result);
                    return client.Connected;
                }
            }
            catch
            {
                return false;
            }
        }

        [DllImport("shell32.dll")]
        private static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2);

        static void RefreshEnterpriseShortcuts(string baseDir)
        {
            if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("IT_SUPPORT_INSTALL_ROOT")))
            {
                // In test or custom install environment, skip modifying user desktop shortcuts
                return;
            }
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try
                {
                    string stdLauncherExe = @"C:\ITSupport\Launcher\IT_Desk.exe";
                    string targetExe = File.Exists(stdLauncherExe) ? stdLauncherExe : Path.Combine(baseDir, "IT_Desk.exe");
                    string workDir = File.Exists(stdLauncherExe) ? @"C:\ITSupport\Launcher" : baseDir;
                    string iconPath = File.Exists(@"C:\ITSupport\Launcher\app_icon.ico") ? @"C:\ITSupport\Launcher\app_icon.ico" : Path.Combine(baseDir, "app_icon.ico");
                    if (!File.Exists(targetExe)) return;

                    Type wshType = Type.GetTypeFromProgID("WScript.Shell");
                    if (wshType == null) return;
                    dynamic wsh = Activator.CreateInstance(wshType);

                    List<string> desktopDirs = new List<string>();
                    string specialDesktop = Environment.GetFolderPath(Environment.SpecialFolder.Desktop);
                    if (!string.IsNullOrEmpty(specialDesktop) && !desktopDirs.Contains(specialDesktop))
                        desktopDirs.Add(specialDesktop);

                    string userProfile = Environment.GetEnvironmentVariable("USERPROFILE");
                    if (!string.IsNullOrEmpty(userProfile))
                    {
                        string fallbackDesk = Path.Combine(userProfile, "Desktop");
                        if (Directory.Exists(fallbackDesk) && !desktopDirs.Contains(fallbackDesk))
                            desktopDirs.Add(fallbackDesk);
                    }

                    string commonDesk = Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory);
                    if (!string.IsNullOrEmpty(commonDesk) && Directory.Exists(commonDesk) && !desktopDirs.Contains(commonDesk))
                        desktopDirs.Add(commonDesk);

                    string oneDrive = Environment.GetEnvironmentVariable("OneDrive");
                    if (!string.IsNullOrEmpty(oneDrive))
                    {
                        string odDesk = Path.Combine(oneDrive, "Desktop");
                        if (Directory.Exists(odDesk) && !desktopDirs.Contains(odDesk))
                            desktopDirs.Add(odDesk);
                    }

                    string[] legacyShortcutNames = new string[]
                    {
                        "IT Desk.lnk",
                        "IT Desk.lnk",
                        "IT_Desk.lnk"
                    };

                    bool updatedAny = false;
                    foreach (string desk in desktopDirs)
                    {
                        try
                        {
                            foreach (string oldName in legacyShortcutNames)
                            {
                                string oldLnk = Path.Combine(desk, oldName);
                                if (File.Exists(oldLnk))
                                {
                                    try { File.Delete(oldLnk); } catch { }
                                    updatedAny = true;
                                }
                            }

                            string newLnk = Path.Combine(desk, "Followup.lnk");
                            dynamic sc = wsh.CreateShortcut(newLnk);
                            sc.TargetPath = targetExe;
                            sc.WorkingDirectory = workDir;
                            if (File.Exists(iconPath))
                            {
                                sc.IconLocation = iconPath + ",0";
                            }
                            sc.Description = "Followup";
                            sc.Save();
                            updatedAny = true;
                        }
                        catch { }
                    }

                    // Also check Start Menu Programs (User and Common)
                    List<string> progRoots = new List<string>();
                    string uPrograms = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                    if (!string.IsNullOrEmpty(uPrograms) && Directory.Exists(uPrograms)) progRoots.Add(uPrograms);
                    string cPrograms = Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms);
                    if (!string.IsNullOrEmpty(cPrograms) && Directory.Exists(cPrograms) && !progRoots.Contains(cPrograms)) progRoots.Add(cPrograms);

                    foreach (string pRoot in progRoots)
                    {
                        try
                        {
                            string startMenuDir = Path.Combine(pRoot, "Enterprise IT");
                            if (Directory.Exists(startMenuDir))
                            {
                                foreach (string oldName in legacyShortcutNames)
                                {
                                    string oldMenuLnk = Path.Combine(startMenuDir, oldName);
                                    if (File.Exists(oldMenuLnk))
                                    {
                                        try { File.Delete(oldMenuLnk); } catch { }
                                        updatedAny = true;
                                    }
                                }

                                dynamic sc2 = wsh.CreateShortcut(Path.Combine(startMenuDir, "Followup.lnk"));
                                sc2.TargetPath = targetExe;
                                sc2.WorkingDirectory = workDir;
                                if (File.Exists(iconPath)) sc2.IconLocation = iconPath + ",0";
                                sc2.Description = "Followup";
                                sc2.Save();
                                updatedAny = true;
                            }
                        }
                        catch { }
                    }

                    if (updatedAny)
                    {
                        try
                        {
                            SHChangeNotify(0x08000000, 0x1000, IntPtr.Zero, IntPtr.Zero);
                            Log("Enterprise desktop and start menu shortcuts verified and refreshed to 'Followup'.");
                        }
                        catch { }
                    }
                }
                catch (Exception ex)
                {
                    Log("RefreshEnterpriseShortcuts note: " + ex.Message);
                }
            });
        }

        static Process LaunchDesktopWindow(string url)
        {
            if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("Enterprise_TEST_HEADLESS")))
            {
                Log("Headless test mode requested by environment. Skipping desktop window launch.");
                return null;
            }

            string edgePath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe");
            if (!File.Exists(edgePath))
            {
                edgePath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe");
            }

            string chromePath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe");
            if (!File.Exists(chromePath))
            {
                chromePath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe");
            }

            string browserExe = File.Exists(edgePath) ? edgePath : (File.Exists(chromePath) ? chromePath : null);

            if (browserExe != null)
            {
                try
                {
                    Log("Launching standalone desktop frame with: " + browserExe);
                    string appDataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ITDesk_AppProfile");
                    try
                    {
                        Directory.CreateDirectory(appDataDir);
                        string lockFile = Path.Combine(appDataDir, "SingletonLock");
                        if (File.Exists(lockFile)) File.Delete(lockFile);
                        string cookieFile = Path.Combine(appDataDir, "SingletonCookie");
                        if (File.Exists(cookieFile)) File.Delete(cookieFile);
                        string defaultDir = Path.Combine(appDataDir, "Default");
                        if (Directory.Exists(defaultDir))
                        {
                            foreach (string f in Directory.GetFiles(defaultDir, "Favicons*"))
                            {
                                try { File.Delete(f); } catch { }
                            }
                        }
                    }
                    catch { }
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = browserExe;
                    psi.Arguments = string.Format("--app=\"{0}\" --user-data-dir=\"{1}\" --disable-save-password-bubble --disable-features=AutofillServerCommunication,AutofillEnableAccountWalletStorage", url, appDataDir);
                    psi.UseShellExecute = false;
                    return Process.Start(psi);
                }
                catch (Exception ex)
                {
                    Log("Note: --app launch failed (" + ex.Message + "). Falling back to system shell...");
                }
            }

            Log("Opening Followup via system default browser broker: " + url);
            return Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
    }
}
