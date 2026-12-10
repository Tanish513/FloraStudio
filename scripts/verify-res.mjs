import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const STYLES = ['natural', 'sakura', 'modern', 'neon', 'celestial', 'custom'];
const PHASES = [0, 0.25, 0.5, 0.75];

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

async function main() {
  const srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4174', '--strictPort'], {
    stdio: 'ignore',
  });

  try {
    await waitForServer('http://localhost:4174');
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto('http://localhost:4174', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__FLORA_TEST_API__));
    await page.evaluate(() => document.fonts.ready);

    const report = await page.evaluate(
      ({ styles, phases }) => {
        const api = window.__FLORA_TEST_API__;
        const baseCfg = api.getConfig();

        const cLo = document.createElement('canvas');
        cLo.width = 960;
        cLo.height = 540;
        const ctxLo = cLo.getContext('2d', { willReadFrequently: true });

        const cHi = document.createElement('canvas');
        cHi.width = 3840;
        cHi.height = 2160;
        const ctxHi = cHi.getContext('2d');

        const cDown = document.createElement('canvas');
        cDown.width = 960;
        cDown.height = 540;
        const ctxDown = cDown.getContext('2d', { willReadFrequently: true });

        const out = {};
        let maxDiff = 0;

        for (const style of styles) {
          const cfg = { ...baseCfg, style, depth: true, grain: 0.2, vignette: 0.25, ambient: true };
          let styleMax = 0;
          for (const phase of phases) {
            api.renderScene(ctxLo, cfg, { width: 960, height: 540, phase });
            api.renderScene(ctxHi, cfg, { width: 3840, height: 2160, phase });

            ctxDown.clearRect(0, 0, 960, 540);
            ctxDown.imageSmoothingEnabled = true;
            ctxDown.imageSmoothingQuality = 'high';
            ctxDown.drawImage(cHi, 0, 0, 960, 540);

            const d1 = ctxLo.getImageData(0, 0, 960, 540).data;
            const d2 = ctxDown.getImageData(0, 0, 960, 540).data;
            let sum = 0;
            for (let i = 0; i < d1.length; i += 4) {
              sum += Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]);
            }
            const meanDiff = sum / ((d1.length / 4) * 3);
            if (meanDiff > styleMax) styleMax = meanDiff;
            if (meanDiff > maxDiff) maxDiff = meanDiff;
          }
          out[style] = Number(styleMax.toFixed(3));
        }

        return { maxDiff: Number(maxDiff.toFixed(3)), byStyle: out };
      },
      { styles: STYLES, phases: PHASES }
    );

    await browser.close();
    console.log('960x540 vs 3840x2160 downscaled mean abs RGB diff:', JSON.stringify(report));

    if (report.maxDiff >= 4) {
      console.error(`FAIL: maxDiff ${report.maxDiff} >= 4`);
      process.exitCode = 1;
    }
  } finally {
    srv.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
