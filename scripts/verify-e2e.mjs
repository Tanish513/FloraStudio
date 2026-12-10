import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const STYLES = ['natural', 'sakura', 'modern', 'neon', 'celestial', 'custom'];
const MOTIONS = ['breathe', 'growWither', 'typed', 'gust', 'reach', 'scatter', 'visitor', 'calm', 'bloomCycle', 'sunrise', 'pulse'];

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
  const srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4175', '--strictPort'], {
    stdio: 'ignore',
  });

  try {
    await waitForServer('http://localhost:4175');
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await page.goto('http://localhost:4175', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__FLORA_TEST_API__));
    await page.evaluate(() => document.fonts.ready);

    // 1. Pixel-level seam test: all 6 themes x all 11 motion presets (N=48 frames)
    console.log('1) Running pixel-level seam test across 6 themes x 11 motion presets (N=48 frames)...');
    const seamReport = await page.evaluate(
      ({ styles, motions }) => {
        const api = window.__FLORA_TEST_API__;
        const baseCfg = api.getConfig();
        const w = 640;
        const h = 360;
        const N = 48;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });

        const meanAbsDiff = (a, b) => {
          let s = 0;
          for (let i = 0; i < a.length; i += 4) {
            s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
          }
          return s / ((a.length / 4) * 3);
        };

        let worstWrapRatio = 0;
        let worstMaxRatio = 0;
        const failures = [];

        for (const style of styles) {
          for (const motion of motions) {
            const cfg = { ...baseCfg, style, motion, depth: false, grain: 0, ambient: true, introEnabled: false };
            const frames = [];
            for (let i = 0; i < N; i++) {
              api.renderScene(ctx, cfg, { width: w, height: h, phase: i / N, introProgress: 1 });
              frames.push(new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data));
            }
            const steps = [];
            for (let i = 0; i < N - 1; i++) {
              steps.push(meanAbsDiff(frames[i], frames[i + 1]));
            }
            const wrapDiff = meanAbsDiff(frames[N - 1], frames[0]);
            const avgStep = steps.reduce((a, b) => a + b, 0) / steps.length;
            const maxStep = Math.max(...steps);
            const wrapRatio = avgStep > 0.05 ? wrapDiff / avgStep : 0;
            const maxRatio = avgStep > 0.05 ? maxStep / avgStep : 0;

            if (wrapRatio > worstWrapRatio) worstWrapRatio = wrapRatio;
            if (maxRatio > worstMaxRatio) worstMaxRatio = maxRatio;

            if (avgStep > 0.05 && (wrapRatio > 1.3 || maxRatio > 4.0)) {
              failures.push({ style, motion, avgStep: +avgStep.toFixed(3), wrapDiff: +wrapDiff.toFixed(3), wrapRatio: +wrapRatio.toFixed(3), maxRatio: +maxRatio.toFixed(3) });
            }
          }
        }
        return {
          totalChecked: styles.length * motions.length,
          worstWrapRatio: +worstWrapRatio.toFixed(3),
          worstMaxRatio: +worstMaxRatio.toFixed(3),
          failures,
        };
      },
      { styles: STYLES, motions: MOTIONS }
    );
    console.log('Seam report:', JSON.stringify(seamReport));
    if (seamReport.failures.length > 0) {
      throw new Error(`Seam test failed: ${JSON.stringify(seamReport.failures)}`);
    }

    // 2. Transition smoothness test (palette + style + text changes)
    console.log('2) Running transition smoothness test (palette, theme, text)...');
    const transitionReport = await page.evaluate(() => {
      const api = window.__FLORA_TEST_API__;
      const baseCfg = api.getConfig();
      const w = 640;
      const h = 360;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      const ctrl = new api.SceneTransitionController();

      const meanAbsDiff = (a, b) => {
        let s = 0;
        for (let i = 0; i < a.length; i += 4) {
          s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        }
        return s / ((a.length / 4) * 3);
      };

      const renderFrame = (cfg, dt, phase) => {
        ctrl.stepAndRender(ctx, cfg, dt, { width: w, height: h, phase });
        return new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);
      };

      // Warm initial
      let prev = renderFrame(baseCfg, 1 / 30, 0);
      const changedCfg = {
        ...baseCfg,
        style: 'modern',
        text: 'flora',
        palette: { id: 'rose-noir', name: 'Rose Noir', bg: '#050505', primary: '#ff1400', secondary: '#3257ff', text: '#ffffff' },
      };

      let maxJump = 0;
      for (let i = 1; i <= 24; i++) {
        const cur = renderFrame(changedCfg, 1 / 30, i / 90);
        const diff = meanAbsDiff(prev, cur);
        if (diff > maxJump) maxJump = diff;
        prev = cur;
      }
      return { maxSingleFrameDiff: +maxJump.toFixed(3) };
    });
    console.log('Transition report:', JSON.stringify(transitionReport));
    if (transitionReport.maxSingleFrameDiff > 45) {
      throw new Error(`Transition jump too large: ${transitionReport.maxSingleFrameDiff}`);
    }

    // 3. Export parity test: exported index.html vs renderScene at 1920x1080 (phase 0)
    console.log('3) Running exported wallpaper HTML vs renderScene parity test at 1920x1080...');
    const { html, fontWarning, studioPixels, studioFontLoaded } = await page.evaluate(async () => {
      const api = window.__FLORA_TEST_API__;
      const cfg = {
        ...api.getConfig(),
        style: 'natural',
        motion: 'breathe',
        introEnabled: false,
        depth: true,
        grain: 0,
        vignette: 0.2,
      };
      const built = await api.buildLiveWallpaperHtml(cfg);
      const c = document.createElement('canvas');
      c.width = 1920;
      c.height = 1080;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      api.renderScene(ctx, cfg, { width: 1920, height: 1080, phase: 0, introProgress: 1 });
      const data = Array.from(ctx.getImageData(0, 0, 1920, 1080).data);
      return {
        html: built.html,
        fontWarning: built.fontWarning ?? null,
        studioPixels: data,
        studioFontLoaded: document.fonts.check('700 64px "Playfair Display"'),
      };
    });

    const expPage = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    // Block external requests to prove exported HTML works 100% offline
    await expPage.route('https://**', (route) => route.abort());
    await expPage.setContent(html, { waitUntil: 'domcontentloaded' });
    await expPage.waitForFunction(() => Boolean(window.__FLORA_WALLPAPER_API__?.ready));

    const { exportPixels, exportFontLoaded } = await expPage.evaluate(() => {
      window.__FLORA_WALLPAPER_API__.pause();
      window.__FLORA_WALLPAPER_API__.renderPhase(0);
      const c = document.getElementById('wallpaper');
      const ctx = c.getContext('2d');
      return {
        exportPixels: Array.from(ctx.getImageData(0, 0, 1920, 1080).data),
        exportFontLoaded: document.fonts.check('700 64px "Playfair Display"'),
      };
    });
    console.log('Parity diagnostics:', { fontWarning, studioFontLoaded, exportFontLoaded });

    let sumDiff = 0;
    let diffPixels = 0;
    for (let i = 0; i < studioPixels.length; i += 4) {
      const d =
        Math.abs(studioPixels[i] - exportPixels[i]) +
        Math.abs(studioPixels[i + 1] - exportPixels[i + 1]) +
        Math.abs(studioPixels[i + 2] - exportPixels[i + 2]);
      sumDiff += d;
      if (d > 10) diffPixels++;
    }
    const meanParityDiff = sumDiff / ((studioPixels.length / 4) * 3);
    console.log('Export parity 1920x1080:', {
      meanParityDiff: +meanParityDiff.toFixed(3),
      diffPixels,
      studioCorner: studioPixels.slice(0, 4),
      exportCorner: exportPixels.slice(0, 4),
      studioCenter: studioPixels.slice((540 * 1920 + 960) * 4, (540 * 1920 + 960) * 4 + 4),
      exportCenter: exportPixels.slice((540 * 1920 + 960) * 4, (540 * 1920 + 960) * 4 + 4),
    });
    if (meanParityDiff >= 2.0) {
      throw new Error(`Export parity diff ${meanParityDiff.toFixed(3)} >= 2.0`);
    }

    await browser.close();
  } finally {
    srv.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
