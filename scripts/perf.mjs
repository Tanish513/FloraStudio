import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const BASELINE_PATH = path.resolve('scripts/perf-baseline.json');
const UPDATE_BASELINE = process.argv.includes('--update');
const STYLES = ['natural', 'sakura', 'modern', 'neon', 'celestial', 'custom'];

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function benchSuite(extraArgs = []) {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: extraArgs,
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto('http://localhost:4173', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__FLORA_TEST_API__));

  const results = {};
  for (const style of STYLES) {
    const stats = await page.evaluate((st) => {
      const api = window.__FLORA_TEST_API__;
      const baseCfg = api.getConfig();
      const cfg = { ...baseCfg, style: st, depth: true, grain: 0.2, vignette: 0.25, ambient: true };
      const canvas = document.createElement('canvas');
      canvas.width = 1920;
      canvas.height = 1080;
      const ctx = canvas.getContext('2d');

      // Warmup 3 frames (populate caches & anchors)
      for (let w = 0; w < 3; w++) {
        api.renderScene(ctx, cfg, { width: 1920, height: 1080, phase: w / 60 });
      }

      const times = [];
      for (let i = 0; i < 60; i++) {
        const t0 = performance.now();
        api.renderScene(ctx, cfg, { width: 1920, height: 1080, phase: i / 60 });
        times.push(performance.now() - t0);
      }
      times.sort((a, b) => a - b);
      return {
        median: Number(times[Math.floor(times.length / 2)].toFixed(2)),
        p95: Number(times[Math.floor(times.length * 0.95)].toFixed(2)),
      };
    }, style);
    results[style] = stats;
  }

  await browser.close();
  return results;
}

async function main() {
  const srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort'], {
    stdio: 'ignore',
  });

  try {
    await waitForServer('http://localhost:4173');
    console.log('Running 1920x1080 (DOF=true, 60 frames/style) GPU benchmark...');
    const gpuResults = await benchSuite([]);
    console.log('GPU ms/frame:', JSON.stringify(gpuResults, null, 2));

    console.log('Running 1920x1080 (DOF=true, 60 frames/style) CPU-raster (--disable-gpu) benchmark...');
    const cpuResults = await benchSuite(['--disable-gpu']);
    console.log('CPU-raster ms/frame:', JSON.stringify(cpuResults, null, 2));

    // Check GPU median <= 16 ms budget
    for (const [style, s] of Object.entries(gpuResults)) {
      if (s.median > 16) {
        console.error(`PERF FAIL: ${style} GPU median ${s.median} ms > 16 ms budget`);
        process.exitCode = 1;
      }
    }

    if (UPDATE_BASELINE || !fs.existsSync(BASELINE_PATH)) {
      fs.writeFileSync(BASELINE_PATH, JSON.stringify({ gpu: gpuResults, cpu: cpuResults }, null, 2));
      console.log(`Saved baseline to ${BASELINE_PATH}`);
    } else {
      const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
      for (const [style, s] of Object.entries(gpuResults)) {
        const baseP95 = baseline.gpu?.[style]?.p95;
        if (baseP95 && s.p95 > Math.max(baseP95 * 1.2, baseP95 + 1.5)) {
          console.error(`PERF REGRESSION: ${style} GPU p95 ${s.p95} ms > 120% of baseline ${baseP95} ms`);
          process.exitCode = 1;
        }
      }
    }
  } finally {
    srv.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
