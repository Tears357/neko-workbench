import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const targetExe = process.argv[2];
if (!targetExe) {
  throw new Error('Usage: node scripts/build-silent-launcher.mjs <output-exe-path>');
}
const iconPath = path.resolve(__dirname, '..', 'build', 'icon.ico');
const cscPath = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';

if (!fs.existsSync(cscPath)) {
  throw new Error(`csc.exe not found at ${cscPath}`);
}
if (!fs.existsSync(iconPath)) {
  throw new Error(`Launcher icon not found: ${iconPath}`);
}

const csCode = `
using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

static class Program {
  [STAThread]
  static void Main(string[] args) {
    string baseDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\\\', '/');
    string parentDir = Directory.GetParent(baseDir).FullName;
    string coreDir = null;
    foreach (string dir in Directory.GetDirectories(parentDir)) {
      string candPkg = Path.Combine(dir, "release", "win-unpacked");
      string candDev = Path.Combine(dir, "dist-electron", "main.cjs");
      if (Directory.Exists(candPkg) || File.Exists(candDev)) {
        coreDir = dir;
        break;
      }
    }
    if (coreDir == null) {
      MessageBox.Show(
        "未找到工作台主程序目录，请先确认 猫猫工作台 已构建或打包。",
        "猫猫工作台",
        MessageBoxButtons.OK,
        MessageBoxIcon.Error
      );
      return;
    }

    string packagedExe = Path.Combine(coreDir, "release", "win-unpacked", "猫猫工作台.exe");
    if (!File.Exists(packagedExe)) {
      string unpackedDir = Path.Combine(coreDir, "release", "win-unpacked");
      if (Directory.Exists(unpackedDir)) {
        string[] exes = Directory.GetFiles(unpackedDir, "*.exe");
        if (exes.Length > 0) packagedExe = exes[0];
      }
    }
    string devElectron = Path.Combine(coreDir, "node_modules", "electron", "dist", "electron.exe");

    ProcessStartInfo psi = new ProcessStartInfo();
    psi.UseShellExecute = false;
    psi.CreateNoWindow = true;
    psi.EnvironmentVariables["NEKO_WORKBENCH_ADDON_DIR"] = baseDir;

    if (File.Exists(packagedExe)) {
      psi.FileName = packagedExe;
      psi.WorkingDirectory = Path.GetDirectoryName(packagedExe);
      if (args.Length > 0) {
        psi.Arguments = string.Join(" ", args);
      }
    } else if (File.Exists(devElectron) && File.Exists(Path.Combine(coreDir, "dist-electron", "main.cjs"))) {
      psi.FileName = devElectron;
      psi.WorkingDirectory = coreDir;
      psi.Arguments = "\\"" + coreDir + "\\"";
    } else {
      MessageBox.Show(
        "未找到工作台主程序，请先确认 猫猫工作台 已构建或打包。",
        "猫猫工作台",
        MessageBoxButtons.OK,
        MessageBoxIcon.Error
      );
      return;
    }

    Process.Start(psi);
  }
}
`;

const tmpCs = path.join(os.tmpdir(), `neko_launcher_${Date.now()}.cs`);
fs.writeFileSync(tmpCs, csCode, 'utf8');
fs.mkdirSync(path.dirname(targetExe), { recursive: true });

try {
  const args = [
    '/nologo',
    '/target:winexe',
    '/utf8output',
    '/reference:System.Windows.Forms.dll',
    `/win32icon:${iconPath}`,
    `/out:${targetExe}`
  ];
  args.push(tmpCs);
  execFileSync(cscPath, args, { stdio: 'inherit' });
  console.log(`Built silent GUI launcher: ${targetExe}`);
} finally {
  if (fs.existsSync(tmpCs)) fs.unlinkSync(tmpCs);
}
