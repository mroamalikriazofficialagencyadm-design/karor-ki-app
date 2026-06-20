/**
 * VPS SSH Operations
 *
 * testSshConnection — quick connectivity test (runs `whoami && uname -a`)
 * runDeployCommand  — executes the configured deploy command over SSH
 *
 * Both functions return { ok, output, durationMs } so callers can update DB.
 */
import { Client, type ConnectConfig } from "ssh2";

export interface SshTarget {
  ip:          string;
  port?:       number;
  username:    string;
  sshKey?:     string | null;
  sshPassword?: string | null;
}

export interface SshResult {
  ok:         boolean;
  output:     string;
  durationMs: number;
}

function buildConnectConfig(target: SshTarget, timeoutMs = 10_000): ConnectConfig {
  const cfg: ConnectConfig = {
    host:         target.ip,
    port:         target.port ?? 22,
    username:     target.username,
    readyTimeout: timeoutMs,
  };
  if (target.sshKey)      cfg.privateKey = target.sshKey;
  if (target.sshPassword) cfg.password   = target.sshPassword;
  return cfg;
}

/** Open an SSH connection, run a command, resolve with combined stdout+stderr. */
function execOverSsh(target: SshTarget, command: string, timeoutMs = 30_000): Promise<SshResult> {
  return new Promise((resolve) => {
    const conn  = new Client();
    const start = Date.now();

    const done = (ok: boolean, output: string) => {
      try { conn.end(); } catch { /* ignore */ }
      resolve({ ok, output: output.trim(), durationMs: Date.now() - start });
    };

    conn.on("ready", () => {
      conn.exec(command, (err, stream) => {
        if (err) return done(false, `exec error: ${err.message}`);

        let out = "";
        stream.on("data",        (d: Buffer) => { out += d.toString(); });
        stream.stderr.on("data", (d: Buffer) => { out += d.toString(); });
        stream.on("close",       (code: number) => done(code === 0, out));
      });
    });

    conn.on("error", (err) => done(false, `SSH error: ${err.message}`));

    conn.connect(buildConnectConfig(target, timeoutMs));
  });
}

/**
 * Test SSH connectivity — runs `whoami && uname -a` to confirm shell access.
 * Times out after 10 s.
 */
export function testSshConnection(target: SshTarget): Promise<SshResult> {
  return execOverSsh(target, "whoami && uname -a", 10_000);
}

/**
 * Run the deploy command over SSH.
 * Times out after 5 minutes (enough for git pull + npm install).
 */
export function runDeployCommand(target: SshTarget, command: string): Promise<SshResult> {
  return execOverSsh(target, command, 5 * 60_000);
}
