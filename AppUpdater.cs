using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

namespace AppUpdater
{
    /// <summary>
    /// Enterprise IT Application Updater
    /// Lightweight, resilient out-of-process updater for replacing running executables
    /// (Launchers, Notification Agent) with SHA-256 integrity validation and automatic rollback.
    /// </summary>
    class Program
    {
        private static string _logFile = null;

        static void Log(string msg)
        {
            try
            {
                string line = string.Format("[{0}] [Updater] {1}\r\n", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"), msg);
                Console.WriteLine(line.TrimEnd());
                if (!string.IsNullOrEmpty(_logFile))
                {
                    File.AppendAllText(_logFile, line);
                }
            }
            catch { }
        }

        public static string ComputeSha256(string filePath)
        {
            if (!File.Exists(filePath)) return string.Empty;
            using (var sha = SHA256.Create())
            using (var fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            {
                byte[] hash = sha.ComputeHash(fs);
                StringBuilder sb = new StringBuilder();
                foreach (byte b in hash) sb.Append(b.ToString("x2"));
                return sb.ToString();
            }
        }

        static int Main(string[] args)
        {
            string mode = "help";
            string targetPath = null;
            string stagedPath = null;
            string expectedSha256 = null;
            bool relaunch = false;
            int callerPid = 0;
            string logPath = null;

            for (int i = 0; i < args.Length; i++)
            {
                string arg = args[i];
                if (arg.Equals("--mode", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    mode = args[++i].ToLowerInvariant();
                }
                else if (arg.Equals("--target", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    targetPath = args[++i];
                }
                else if (arg.Equals("--staged", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    stagedPath = args[++i];
                }
                else if (arg.Equals("--sha256", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    expectedSha256 = args[++i];
                }
                else if (arg.Equals("--relaunch", StringComparison.OrdinalIgnoreCase))
                {
                    relaunch = true;
                }
                else if (arg.Equals("--pid", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    int.TryParse(args[++i], out callerPid);
                }
                else if (arg.Equals("--log", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    logPath = args[++i];
                }
            }

            // Determine log file location
            if (!string.IsNullOrEmpty(logPath))
            {
                _logFile = logPath;
            }
            else if (!string.IsNullOrEmpty(targetPath))
            {
                string tDir = Path.GetDirectoryName(targetPath);
                string candidateLog = Path.Combine(tDir, "update.log");
                string parentLogDir = Path.Combine(Path.GetDirectoryName(tDir.TrimEnd('\\', '/')), "update_logs");
                if (Directory.Exists(parentLogDir))
                {
                    candidateLog = Path.Combine(parentLogDir, "update.log");
                }
                _logFile = candidateLog;
            }

            Log(string.Format("Invoked mode={0}, target={1}, staged={2}, pid={3}", mode, targetPath, stagedPath, callerPid));

            if (mode == "verify")
            {
                if (string.IsNullOrEmpty(stagedPath) || !File.Exists(stagedPath))
                {
                    Log("Verify failed: staged file missing.");
                    return 2;
                }
                string actual = ComputeSha256(stagedPath);
                if (!string.IsNullOrEmpty(expectedSha256) && !actual.Equals(expectedSha256.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    Log(string.Format("Hash mismatch: expected={0}, actual={1}", expectedSha256, actual));
                    return 3;
                }
                Log("File integrity verified successfully.");
                return 0;
            }

            if (mode == "update-launcher" || mode == "update-binary")
            {
                return PerformBinaryUpdate(targetPath, stagedPath, expectedSha256, callerPid, relaunch);
            }

            if (mode == "update-agent")
            {
                return PerformAgentUpdate(targetPath, stagedPath, expectedSha256, relaunch);
            }

            Console.WriteLine("Enterprise IT Updater v1.0.0");
            Console.WriteLine("Usage: AppUpdater.exe --mode <update-launcher|update-agent|verify> --target <path> --staged <path> [--sha256 <hash>] [--relaunch] [--pid <callerPid>]");
            return 0;
        }

        static int PerformBinaryUpdate(string targetPath, string stagedPath, string expectedSha256, int callerPid, bool relaunch)
        {
            if (string.IsNullOrEmpty(targetPath) || string.IsNullOrEmpty(stagedPath))
            {
                Log("Error: Missing target or staged path.");
                return 1;
            }

            if (!File.Exists(stagedPath))
            {
                Log("Error: Staged binary does not exist at: " + stagedPath);
                return 2;
            }

            // 1. Verify SHA-256 hash
            if (!string.IsNullOrEmpty(expectedSha256))
            {
                string actualSha = ComputeSha256(stagedPath);
                if (!actualSha.Equals(expectedSha256.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    Log(string.Format("INTEGRITY REJECTED: expected={0}, actual={1}", expectedSha256, actualSha));
                    try { File.Delete(stagedPath); } catch { }
                    return 3;
                }
                Log("SHA-256 integrity verified.");
            }

            // 2. Wait for caller process to exit cleanly
            if (callerPid > 0)
            {
                try
                {
                    Process caller = Process.GetProcessById(callerPid);
                    Log(string.Format("Waiting for caller PID {0} to exit...", callerPid));
                    bool exited = caller.WaitForExit(10000);
                    if (!exited)
                    {
                        Log(string.Format("Warning: Caller PID {0} did not exit in 10s. Forcing termination...", callerPid));
                        try { caller.Kill(); caller.WaitForExit(2000); } catch { }
                    }
                }
                catch (ArgumentException)
                {
                    Log("Caller PID already terminated.");
                }
                catch (Exception exP)
                {
                    Log("Caller wait note: " + exP.Message);
                }
            }

            // 3. Extra check for target file locks
            string targetDir = Path.GetDirectoryName(targetPath);
            string backupPath = targetPath + ".prev";
            bool replaced = false;

            for (int attempt = 1; attempt <= 10; attempt++)
            {
                try
                {
                    if (File.Exists(targetPath))
                    {
                        // Backup previous known good version
                        try
                        {
                            File.Copy(targetPath, backupPath, true);
                        }
                        catch { }

                        string tempOld = targetPath + ".old_" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".tmp";
                        File.Move(targetPath, tempOld);
                        try { File.Delete(tempOld); } catch { }
                    }

                    File.Copy(stagedPath, targetPath, true);
                    try { File.Delete(stagedPath); } catch { }
                    replaced = true;
                    Log(string.Format("Successfully replaced {0} with new version.", Path.GetFileName(targetPath)));
                    break;
                }
                catch (Exception exAttempt)
                {
                    Log(string.Format("Attempt {0}/10 failed: {1}. Retrying in 500ms...", attempt, exAttempt.Message));
                    Thread.Sleep(500);
                }
            }

            if (!replaced)
            {
                Log("CRITICAL: Failed to replace target after 10 attempts! Initiating rollback...");
                if (File.Exists(backupPath))
                {
                    try
                    {
                        File.Copy(backupPath, targetPath, true);
                        Log("Rollback successful. Restored previous version from " + backupPath);
                    }
                    catch (Exception exRoll)
                    {
                        Log("Rollback error: " + exRoll.Message);
                    }
                }

                if (relaunch && File.Exists(targetPath))
                {
                    RelaunchApplication(targetPath, "--background");
                }
                return 4;
            }

            // 4. Clean up old tmp files
            try
            {
                foreach (string tmp in Directory.GetFiles(targetDir, "*.old_*.tmp"))
                {
                    try { File.Delete(tmp); } catch { }
                }
            }
            catch { }

            // 5. Relaunch in background if requested
            if (relaunch)
            {
                bool launched = RelaunchApplication(targetPath, "--background");
                if (!launched)
                {
                    Log("Warning: Target executable failed to restart.");
                    return 5;
                }
            }

            return 0;
        }

        static int PerformAgentUpdate(string agentPath, string stagedPath, string expectedSha256, bool relaunch)
        {
            if (string.IsNullOrEmpty(agentPath) || string.IsNullOrEmpty(stagedPath))
            {
                Log("Error: Missing agent or staged path.");
                return 1;
            }

            if (!File.Exists(stagedPath))
            {
                Log("Error: Staged agent binary does not exist at: " + stagedPath);
                return 2;
            }

            // 1. Verify SHA-256 hash
            if (!string.IsNullOrEmpty(expectedSha256))
            {
                string actualSha = ComputeSha256(stagedPath);
                if (!actualSha.Equals(expectedSha256.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    Log(string.Format("INTEGRITY REJECTED for agent: expected={0}, actual={1}", expectedSha256, actualSha));
                    try { File.Delete(stagedPath); } catch { }
                    return 3;
                }
                Log("Agent SHA-256 integrity verified.");
            }

            // 2. Stop running agent instances cleanly
            string procName = Path.GetFileNameWithoutExtension(agentPath);
            Process[] existingAgents = Process.GetProcessesByName(procName);
            Log(string.Format("Found {0} running instance(s) of {1}. Terminating cleanly...", existingAgents.Length, procName));

            foreach (var p in existingAgents)
            {
                try
                {
                    p.CloseMainWindow();
                    bool exited = p.WaitForExit(3000);
                    if (!exited)
                    {
                        p.Kill();
                        p.WaitForExit(2000);
                    }
                }
                catch { }
            }

            // 3. Backup and replace binary
            string backupPath = agentPath + ".prev";
            bool replaced = false;

            for (int attempt = 1; attempt <= 10; attempt++)
            {
                try
                {
                    if (File.Exists(agentPath))
                    {
                        File.Copy(agentPath, backupPath, true);
                        string tempOld = agentPath + ".old_" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".tmp";
                        File.Move(agentPath, tempOld);
                        try { File.Delete(tempOld); } catch { }
                    }

                    File.Copy(stagedPath, agentPath, true);
                    try { File.Delete(stagedPath); } catch { }
                    replaced = true;
                    Log("Successfully updated Notification Agent binary.");
                    break;
                }
                catch (Exception exAttempt)
                {
                    Log(string.Format("Agent replace attempt {0}/10 failed: {1}. Retrying in 500ms...", attempt, exAttempt.Message));
                    Thread.Sleep(500);
                }
            }

            if (!replaced)
            {
                Log("CRITICAL: Failed to replace agent binary! Rolling back...");
                if (File.Exists(backupPath))
                {
                    try
                    {
                        File.Copy(backupPath, agentPath, true);
                        Log("Restored previous Notification Agent binary.");
                    }
                    catch { }
                }
            }

            // 4. Relaunch agent
            if (relaunch && File.Exists(agentPath))
            {
                bool started = RelaunchApplication(agentPath);
                if (started)
                {
                    // Verify agent is running
                    Thread.Sleep(1500);
                    Process[] newAgents = Process.GetProcessesByName(procName);
                    if (newAgents.Length > 0)
                    {
                        Log(string.Format("Notification Agent restarted successfully (PID {0}).", newAgents[0].Id));
                        return 0;
                    }
                    else
                    {
                        Log("Warning: Notification Agent process exited immediately after start! Attempting rollback...");
                        if (File.Exists(backupPath))
                        {
                            try
                            {
                                File.Copy(backupPath, agentPath, true);
                                RelaunchApplication(agentPath);
                                Log("Rolled back to previous Notification Agent binary.");
                            }
                            catch { }
                        }
                        return 6;
                    }
                }
            }

            return replaced ? 0 : 4;
        }

        static bool RelaunchApplication(string exePath, string args = "")
        {
            try
            {
                string dir = Path.GetDirectoryName(exePath);
                ProcessStartInfo psi = new ProcessStartInfo(exePath);
                if (!string.IsNullOrEmpty(args))
                {
                    psi.Arguments = args;
                }
                psi.WorkingDirectory = dir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                Process.Start(psi);
                Log("Spawned process: " + exePath + (string.IsNullOrEmpty(args) ? "" : " " + args));
                return true;
            }
            catch (Exception ex)
            {
                Log("Failed to spawn process: " + ex.Message);
                return false;
            }
        }
    }
}
