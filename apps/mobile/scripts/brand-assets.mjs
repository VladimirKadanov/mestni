#!/usr/bin/env node
/**
 * Draws the Mestni app icon, Android adaptive icon layers, splash image and
 * favicon for every brand variant, as SVG, and renders them to PNG.
 *
 *   node scripts/brand-assets.mjs            # all variants
 *   node scripts/brand-assets.mjs paprika    # one variant
 *
 * Output: assets/brand/<variant>/*.png (committed) and a preview sheet at
 * assets/brand/preview.png. Which variant the app uses is chosen by BRAND in
 * app.config.ts, so switching is a one-word change and needs no re-render.
 *
 * Rendering uses Playwright's Chromium (a dev tool only, not a dependency of
 * the app). If it is not installed: `npx playwright install chromium`.
 *
 * The mark is the same 7×7 shevitsa diamond as ShevitsaMark in @mestni/ui.
 * The letter and wordmark outlines are taken from Sofia Sans (SIL OFL 1.1),
 * the app's own font, so the files need no font at render time.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outRoot = join(root, 'assets', 'brand');

// Same values as packages/ui/src/theme/tokens.ts.
const C = {
  paprika: '#B23A1E',
  pine: '#2E5B4B',
  honey: '#E3A72F',
  ink: '#231C17',
  linen: '#FAF5EE',
  sand: '#EFE6DA',
};

/** 1 = stitch, 2 = centre stitch. Matches ShevitsaMark. */
const MARK = [
  [0, 0, 0, 1, 0, 0, 0],
  [0, 0, 1, 0, 1, 0, 0],
  [0, 1, 0, 0, 0, 1, 0],
  [1, 0, 0, 2, 0, 0, 1],
  [0, 1, 0, 0, 0, 1, 0],
  [0, 0, 1, 0, 1, 0, 0],
  [0, 0, 0, 1, 0, 0, 0],
];

// Sofia Sans Condensed Black "М" (x 34–638, y −655–0, 1000 units/em).
const M_GLYPH =
  'M47 0Q34 0 34 -13L44 -642Q44 -655 57 -655H209Q220 -655 224 -645L337 -334L449 -645Q453 -655 463 -655H615Q627 -655 627 -642L638 -13Q638 0 625 0H497Q485 0 485 -13L481 -229Q480 -284 482.5 -329.0Q485 -374 489 -413H486Q475 -378 461.0 -341.0Q447 -304 432 -269L351 -77Q347 -68 339 -68H333Q325 -68 321 -77L240 -269Q225 -304 211.0 -341.0Q197 -378 186 -413H183Q187 -374 189.5 -329.0Q192 -284 191 -229L187 -13Q187 0 175 0Z';

/**
 * The diamond, centred at (cx, cy), `width` wide. `gap` is the share of a
 * cell left empty around each stitch (0 = touching squares, like the UI mark).
 */
function mark({ cx, cy, width, stitch, centre, gap = 0.06 }) {
  const cell = width / 7;
  const inset = (cell * gap) / 2;
  const x0 = cx - width / 2;
  const y0 = cy - width / 2;
  let out = '';
  MARK.forEach((row, y) =>
    row.forEach((v, x) => {
      if (!v) return;
      out += `<rect x="${(x0 + x * cell + inset).toFixed(2)}" y="${(y0 + y * cell + inset).toFixed(2)}" width="${(cell - 2 * inset).toFixed(2)}" height="${(cell - 2 * inset).toFixed(2)}" fill="${v === 2 ? centre : stitch}"/>`;
    }),
  );
  return out;
}

/** A row of `count` small stitch chevrons (like ShevitsaDivider), centred. */
function chevrons({ cx, y, count, cell, color }) {
  const motif = 5 * cell; // 3 stitches + 2 cells of space
  const total = count * motif - 2 * cell;
  let x = cx - total / 2;
  let out = '';
  for (let i = 0; i < count; i++) {
    out += `<rect x="${x}" y="${y + cell}" width="${cell}" height="${cell}" fill="${color}"/>`;
    out += `<rect x="${x + cell}" y="${y}" width="${cell}" height="${cell}" fill="${color}"/>`;
    out += `<rect x="${x + 2 * cell}" y="${y + cell}" width="${cell}" height="${cell}" fill="${color}"/>`;
    x += motif;
  }
  return out;
}

/** The "М" monogram, `height` tall, centred at (cx, cy). */
function monogram({ cx, cy, height, color }) {
  const s = height / 655;
  const w = (638 - 34) * s;
  const tx = cx - w / 2 - 34 * s;
  const ty = cy + height / 2;
  return `<path transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})" d="${M_GLYPH}" fill="${color}"/>`;
}

const svg = (body, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${bg ? `<rect width="1024" height="1024" fill="${bg}"/>` : ''}${body}</svg>`;

/**
 * Each variant draws its emblem with a given palette. `fg` = main colour,
 * `accent` = centre stitch, `size` = how wide the emblem is on a 1024 canvas.
 * The Android safe zone is a circle 61% of the canvas wide; the diamond's
 * corners touch a circle as wide as the diamond, so keep size ≤ 600 there.
 */
// Each `bg` must match BRAND_COLORS in app.config.ts (adaptive icon and splash background).
const VARIANTS = {
  /** Linen diamond on paprika, honey centre. Bold, warm, reads at 29 pt. */
  paprika: {
    label: 'A · Paprika',
    bg: C.paprika,
    emblem: (o) => mark({ cx: 512, cy: 512, width: o.size, stitch: o.fg ?? C.linen, centre: o.accent ?? C.honey }),
    iconSize: 640,
    adaptiveSize: 500,
    splashSize: 588,
    dark: { bg: C.ink, fg: C.paprika, accent: C.honey },
  },
  /** The in-app mark as is: paprika diamond, pine centre, on linen. */
  linen: {
    label: 'B · Linen',
    bg: C.linen,
    emblem: (o) => mark({ cx: 512, cy: 512, width: o.size, stitch: o.fg ?? C.paprika, centre: o.accent ?? C.pine }),
    iconSize: 640,
    adaptiveSize: 500,
    splashSize: 588,
    dark: { bg: C.ink, fg: C.paprika, accent: C.honey },
  },
  /** Linen "М" on pine with a honey stitch row. Letter-led, calmer. */
  pine: {
    label: 'C · Pine monogram',
    bg: C.pine,
    emblem: (o) => {
      const h = o.size * 0.72;
      const cell = o.size / 20;
      return (
        monogram({ cx: 512, cy: 512 - cell * 1.6, height: h, color: o.fg ?? C.linen }) +
        chevrons({ cx: 512, y: 512 - cell * 1.6 + h / 2 + cell * 2.2, count: 3, cell, color: o.accent ?? C.honey })
      );
    },
    iconSize: 560,
    adaptiveSize: 440,
    splashSize: 560,
    dark: { bg: C.ink, fg: C.linen, accent: C.honey },
  },
};

/** The files one variant produces. Names are what app.config.ts expects. */
function files(v) {
  return {
    // iOS + store icon: opaque, full bleed, no rounded corners.
    'icon.png': svg(v.emblem({ size: v.iconSize }), v.bg),
    // iOS 18 dark and tinted home screen icons.
    'icon-dark.png': svg(v.emblem({ size: v.iconSize, ...v.dark }), v.dark.bg),
    'icon-tinted.png': svg(v.emblem({ size: v.iconSize, fg: '#FFFFFF', accent: '#9A9A9A' }), '#000000'),
    // Android adaptive icon: transparent foreground over backgroundColor.
    'adaptive-foreground.png': svg(v.emblem({ size: v.adaptiveSize })),
    // Android 13 themed icon: one colour, the system tints it.
    'adaptive-monochrome.png': svg(v.emblem({ size: v.adaptiveSize, fg: '#FFFFFF', accent: '#FFFFFF' })),
    // Splash image on the splash background colour. Android 12+ crops it to
    // a circle, so it stays inside one.
    'splash.png': svg(v.emblem({ size: v.splashSize })),
    'favicon.png': svg(v.emblem({ size: v.iconSize + 120 }), v.bg),
  };
}

const SIZES = { 'favicon.png': 48 };

function previewHtml(names) {
  const card = (name) => {
    const v = VARIANTS[name];
    const f = files(v);
    const uri = (s) => `data:image/svg+xml;base64,${Buffer.from(s).toString('base64')}`;
    return `<div class="col"><h2>${v.label}</h2>
      <div class="row">
        <figure><img class="ios" src="${uri(f['icon.png'])}"><figcaption>iPhone</figcaption></figure>
        <figure><img class="ios" src="${uri(f['icon-dark.png'])}"><figcaption>iPhone dark</figcaption></figure>
        <figure><div class="adapt" style="background:${v.bg}"><img src="${uri(f['adaptive-foreground.png'])}"></div><figcaption>Android</figcaption></figure>
        <figure><div class="adapt themed"><img src="${uri(f['adaptive-monochrome.png'])}"></div><figcaption>Android themed</figcaption></figure>
      </div>
      <div class="row small">
        <img class="ios s60" src="${uri(f['icon.png'])}"><img class="ios s40" src="${uri(f['icon.png'])}"><img class="ios s29" src="${uri(f['icon.png'])}">
      </div>
      <div class="phone" style="background:${v.bg}"><img src="${uri(f['splash.png'])}"><span>Splash</span></div>
    </div>`;
  };
  return `<!doctype html><html><head><style>
    body{margin:0;padding:40px;background:${C.sand};font-family:-apple-system,Helvetica,Arial,sans-serif;color:${C.ink}}
    .wrap{display:inline-flex;gap:48px}.col{background:${C.linen};border-radius:24px;padding:28px}
    h2{margin:0 0 20px;font-size:26px}.row{display:flex;gap:18px;align-items:flex-end;padding:18px;border-radius:18px;background:linear-gradient(135deg,#7f9a8c,#c9b79a)}
    figure{margin:0;text-align:center}figcaption{font-size:13px;color:#fff;margin-top:8px}
    .ios{width:120px;height:120px;border-radius:27px;display:block}
    .adapt{width:120px;height:120px;border-radius:50%;overflow:hidden;position:relative}
    .adapt img{position:absolute;width:180px;height:180px;left:-30px;top:-30px}
    .themed{background:#DCE5DD}.themed img{filter:brightness(0) saturate(100%) invert(22%) sepia(14%) saturate(1700%) hue-rotate(110deg)}
    .small{margin:22px 0;gap:22px;align-items:center}.s60{width:60px;height:60px;border-radius:13px}
    .s40{width:40px;height:40px;border-radius:9px}.s29{width:29px;height:29px;border-radius:6.5px}
    .phone{width:230px;height:470px;border-radius:36px;position:relative;margin:0 auto;border:6px solid ${C.ink}}
    .phone img{position:absolute;width:118px;height:118px;left:56px;top:170px}
    .phone span{position:absolute;bottom:-34px;width:100%;text-align:center;font-size:13px;color:#5E534B}
  </style></head><body><div class="wrap">${names.map(card).join('')}</div></body></html>`;
}

async function main() {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    throw new Error('Playwright is not installed. Run `npm i -g playwright && npx playwright install chromium`, then try again.');
  }
  const wanted = process.argv.slice(2);
  const names = wanted.length ? wanted : Object.keys(VARIANTS);
  for (const n of names) if (!VARIANTS[n]) throw new Error(`Unknown variant "${n}". Known: ${Object.keys(VARIANTS).join(', ')}`);

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  for (const name of names) {
    const dir = join(outRoot, name);
    mkdirSync(dir, { recursive: true });
    for (const [file, s] of Object.entries(files(VARIANTS[name]))) {
      const size = SIZES[file] ?? 1024;
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(
        `<html><body style="margin:0;background:transparent"><img style="display:block;width:${size}px;height:${size}px" src="data:image/svg+xml;base64,${Buffer.from(s).toString('base64')}"></body></html>`,
      );
      const opaque = file === 'icon.png' || file.startsWith('icon-') || file === 'favicon.png';
      await page.screenshot({ path: join(dir, file), omitBackground: !opaque });
      writeFileSync(join(dir, file.replace(/\.png$/, '.svg')), s);
    }
    console.log(`assets/brand/${name}: done`);
  }
  if (!wanted.length) {
    const sheet = await browser.newPage({ viewport: { width: 2700, height: 900 }, deviceScaleFactor: 2 });
    await sheet.setContent(previewHtml(names));
    await sheet.locator('.wrap').screenshot({ path: join(outRoot, 'preview.png') });
    console.log('assets/brand/preview.png: done');
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
