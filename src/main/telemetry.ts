import { execFile } from 'node:child_process';
import os from 'node:os';
import type { GpuTelemetry } from '../shared/types';

export class TelemetryMonitor {
  private timer: NodeJS.Timeout | null = null;
  private inflight = false;
  private latest: GpuTelemetry = {
    available: false,
    gpuName: 'Detecting GPU...',
    vramUsedMiB: 0,
    vramTotalMiB: 0,
    gpuUtilPct: 0,
    ramUsedMiB: 0,
    ramTotalMiB: Math.round(os.totalmem() / 1048576),
    timestamp: Date.now()
  };

  getLatest(): GpuTelemetry {
    return { ...this.latest };
  }

  start(onUpdate: (telemetry: GpuTelemetry) => void): void {
    if (this.timer) return;
    const poll = () => {
      if (this.inflight) return;
      this.inflight = true;
      execFile(
        'nvidia-smi',
        ['--query-gpu=name,memory.used,memory.total,utilization.gpu', '--format=csv,noheader,nounits'],
        { windowsHide: true, timeout: 1800 },
        (err, stdout) => {
          this.inflight = false;
          const ramTotalMiB = Math.round(os.totalmem() / 1048576);
          const ramUsedMiB = Math.round((os.totalmem() - os.freemem()) / 1048576);

          if (!err && stdout) {
            const firstLine = stdout.trim().split(/\r?\n/)[0] || '';
            const parts = firstLine.split(',').map((s) => s.trim());
            if (parts.length >= 4) {
              this.latest = {
                available: true,
                gpuName: parts[0],
                vramUsedMiB: Number(parts[1]) || 0,
                vramTotalMiB: Number(parts[2]) || 0,
                gpuUtilPct: Number(parts[3]) || 0,
                ramUsedMiB,
                ramTotalMiB,
                timestamp: Date.now()
              };
              onUpdate(this.getLatest());
              return;
            }
          }

          this.latest = {
            ...this.latest,
            available: false,
            ramUsedMiB,
            ramTotalMiB,
            timestamp: Date.now()
          };
          onUpdate(this.getLatest());
        }
      );
    };

    poll();
    this.timer = setInterval(poll, 2000);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
