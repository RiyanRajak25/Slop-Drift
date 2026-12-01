// The 1200x630 share card: a finished run ("I scored 2,753 on Mussoorie") or, with no hero, the site's link
// preview image (public/og.png is rendered from this, so both look the same). Canvas only, no DOM.
import { MAPS } from '../world/maps.js';

export const CARD_W = 1200;
export const CARD_H = 630;
/** Stories and status (Instagram, WhatsApp, Snapchat): 9:16. */
export const STORY_W = 1080;
export const STORY_H = 1920;

const INK = '#14110D';
const CHALK = '#F4F1E8';
const MARIGOLD = '#F2B01E';
const TRUCK_RED = '#C8321E';
const MEDAL_COLORS = { bronze: '#A8652F', silver: '#B9C0C7', gold: '#E3A92B', author: '#2E7D4F' };
const DISPLAY = '"SD Display", "Chakra Petch", "Arial Narrow", sans-serif';
const UI = '"Saira Condensed", "Khand", "Arial Narrow", sans-serif';

// The chai glass from src/ui/icons.js (viewBox 40x52).
const GLASS = 'M7 18h26l-3.2 30H10.2z';
const TEA = 'M9.4 28h21.2l-2.1 18H11.5z';
const STEAM = ['M15 14c-3-3 3-5 0-8', 'M24 14c-3-3 3-5 0-8'];

/** Draw the chai glass with its top-left at (x, y), `size` px tall. */
export function drawChai(ctx, x, y, size, { steam = true } = {}) {
  const s = size / 52;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(244, 241, 232, 0.16)';
  ctx.fill(new Path2D(GLASS));
  ctx.fillStyle = MARIGOLD;
  ctx.fill(new Path2D(TEA));
  ctx.strokeStyle = CHALK;
  ctx.lineWidth = 2.4;
  ctx.stroke(new Path2D(GLASS));
  if (steam) {
    ctx.strokeStyle = 'rgba(244, 241, 232, 0.7)';
    ctx.lineWidth = 2;
    for (const d of STEAM) ctx.stroke(new Path2D(d));
  }
  ctx.restore();
}

/** Text with letter spacing (canvas letterSpacing is not everywhere yet). Returns the drawn width. */
function spaced(ctx, text, x, y, spacing) {
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + spacing;
  }
  return cx - x - spacing;
}

/** Shrink the font until `text` fits `maxWidth`. */
function fitFont(ctx, text, family, weight, size, maxWidth) {
  let px = size;
  do {
    ctx.font = `${weight} ${px}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    px -= 4;
  } while (px > 24);
  return px;
}

function pill(ctx, text, x, y, bg, fg) {
  ctx.font = `700 26px ${UI}`;
  const w = ctx.measureText(text).width + text.length * 2.5 + 36;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 46, 6);
  ctx.fill();
  ctx.fillStyle = fg;
  spaced(ctx, text, x + 18, y + 33, 2.5);
  return w;
}

/**
 * @param {CanvasRenderingContext2D} ctx  1200x630
 * @param {HTMLImageElement|ImageBitmap|null} image  backdrop (a map preview), cover-fitted
 * @param {object} card
 * @param {string} card.eyebrow   e.g. 'MUSSOORIE · DRIFT CHALLENGE'
 * @param {string} [card.hero]    e.g. '2,753' or '2:29.75'; omitted for the link-preview card
 * @param {string} [card.heroUnit] e.g. 'PTS'
 * @param {string} [card.tagline] big line when there is no hero
 * @param {string} [card.subline]
 * @param {{text: string, bg: string, fg?: string}[]} [card.badges]
 * @param {string} [card.footer]  bottom band, e.g. 'CAN YOU BEAT IT?  ·  slopdrift.xyz'
 * @param {boolean} [card.focusRight] the backdrop is a chase-cam frame: move its centre to the right
 */
export function drawShareCard(ctx, image, card) {
  ctx.save();
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  if (image) {
    const iw = image.naturalWidth || image.width;
    const ih = image.naturalHeight || image.height;
    // A chase-cam frame has the car dead centre, right where the text goes: zoom in a little and slide the
    // frame so the car lands on the open right-hand side. Map previews are wide shots and stay centred.
    const zoom = card.focusRight ? 1.3 : 1;
    const scale = Math.max(CARD_W / iw, CARD_H / ih) * zoom;
    const w = iw * scale;
    const h = ih * scale;
    const left = card.focusRight ? Math.min(0, Math.max(CARD_W - w, CARD_W * 0.67 - w / 2)) : (CARD_W - w) / 2;
    ctx.drawImage(image, left, (CARD_H - h) / 2, w, h);
  }
  // Text side stays readable whatever the backdrop: dark on the left, the road shows through on the right.
  const shade = ctx.createLinearGradient(0, 0, CARD_W, 0);
  shade.addColorStop(0, 'rgba(20, 17, 13, 0.94)');
  shade.addColorStop(0.5, 'rgba(20, 17, 13, 0.72)');
  shade.addColorStop(1, 'rgba(20, 17, 13, 0.12)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const x = 72;
  ctx.textBaseline = 'alphabetic';
  // Brand
  ctx.fillStyle = CHALK;
  ctx.font = `700 58px ${DISPLAY}`;
  ctx.fillText('SLOP DRIFT', x, 112);
  drawChai(ctx, x + ctx.measureText('SLOP DRIFT').width + 16, 54, 66);

  // Eyebrow
  ctx.fillStyle = MARIGOLD;
  ctx.font = `700 30px ${UI}`;
  spaced(ctx, card.eyebrow.toUpperCase(), x, 172, 4);

  let y;
  if (card.hero) {
    const unit = card.heroUnit ? ` ${card.heroUnit}` : '';
    const px = fitFont(ctx, card.hero + unit, DISPLAY, 700, 168, CARD_W * 0.62);
    ctx.fillStyle = CHALK;
    ctx.font = `700 ${px}px ${DISPLAY}`;
    ctx.fillText(card.hero, x, 200 + px * 0.92);
    if (unit) {
      const heroW = ctx.measureText(card.hero).width;
      ctx.fillStyle = MARIGOLD;
      ctx.font = `700 ${Math.round(px * 0.34)}px ${DISPLAY}`;
      ctx.fillText(card.heroUnit, x + heroW + 18, 200 + px * 0.92);
    }
    y = 200 + px * 0.92 + 30;
  } else {
    const lines = String(card.tagline || '').split('\n');
    ctx.fillStyle = CHALK;
    lines.forEach((line, i) => {
      const px = fitFont(ctx, line, DISPLAY, 700, 96, CARD_W * 0.62);
      ctx.font = `700 ${px}px ${DISPLAY}`;
      ctx.fillText(line, x, 290 + i * 104);
    });
    y = 290 + (lines.length - 1) * 104 + 34;
  }

  let bx = x;
  for (const badge of card.badges || []) bx += pill(ctx, badge.text, bx, y, badge.bg, badge.fg || INK) + 14;
  if (card.badges?.length) y += 46 + 44;
  else y += 18;

  if (card.subline) {
    ctx.fillStyle = CHALK;
    ctx.globalAlpha = 0.86;
    fitFont(ctx, card.subline, UI, 600, 32, CARD_W * 0.62); // long driver names shrink instead of clipping
    ctx.fillText(card.subline, x, y);
    ctx.globalAlpha = 1;
  }

  // Footer band in truck-art colours
  const bandY = CARD_H - 76;
  ctx.fillStyle = INK;
  ctx.fillRect(0, bandY, CARD_W, 76);
  const stripes = [TRUCK_RED, MARIGOLD, '#2E7D4F', '#2A6FB0'];
  stripes.forEach((color, i) => { ctx.fillStyle = color; ctx.fillRect((CARD_W / 4) * i, bandY, CARD_W / 4, 6); });
  ctx.fillStyle = MARIGOLD;
  const footer = String(card.footer || 'slopdrift.xyz').toUpperCase();
  fitFont(ctx, footer, UI, 700, 30, CARD_W - 2 * x - footer.length * 3);
  spaced(ctx, footer, x, bandY + 50, 3);
  ctx.restore();
}

/**
 * The 9:16 story version of the result card: the run's frame on top, the result big underneath.
 * Same card object as drawShareCard; a link-preview card (no hero) is not drawn in this format.
 */
export function drawStoryCard(ctx, image, card) {
  const W = STORY_W;
  const H = STORY_H;
  const photoH = 1180;
  ctx.save();
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  if (image) {
    const iw = image.naturalWidth || image.width;
    const ih = image.naturalHeight || image.height;
    const scale = Math.max(W / iw, photoH / ih);
    ctx.drawImage(image, (W - iw * scale) / 2, (photoH - ih * scale) / 2, iw * scale, ih * scale);
  }
  // The photo runs into the ink so the result reads on a calm ground.
  const fade = ctx.createLinearGradient(0, photoH - 360, 0, photoH);
  fade.addColorStop(0, 'rgba(20, 17, 13, 0)');
  fade.addColorStop(1, 'rgba(20, 17, 13, 1)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, photoH - 360, W, 360);
  const top = ctx.createLinearGradient(0, 0, 0, 320);
  top.addColorStop(0, 'rgba(20, 17, 13, 0.85)');
  top.addColorStop(1, 'rgba(20, 17, 13, 0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 320);

  const x = 80;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = CHALK;
  ctx.font = `700 74px ${DISPLAY}`;
  ctx.fillText('SLOP DRIFT', x, 170);
  drawChai(ctx, x + ctx.measureText('SLOP DRIFT').width + 20, 96, 84);

  ctx.fillStyle = MARIGOLD;
  ctx.font = `700 40px ${UI}`;
  spaced(ctx, card.eyebrow.toUpperCase(), x, photoH + 30, 5);

  let y = photoH + 60;
  if (card.hero) {
    const unit = card.heroUnit ? ` ${card.heroUnit}` : '';
    const px = fitFont(ctx, card.hero + unit, DISPLAY, 700, 250, W - 2 * x);
    ctx.fillStyle = CHALK;
    ctx.font = `700 ${px}px ${DISPLAY}`;
    ctx.fillText(card.hero, x, y + px * 0.9);
    if (unit) {
      const heroW = ctx.measureText(card.hero).width;
      ctx.fillStyle = MARIGOLD;
      ctx.font = `700 ${Math.round(px * 0.34)}px ${DISPLAY}`;
      ctx.fillText(card.heroUnit, x + heroW + 22, y + px * 0.9);
    }
    y += px * 0.9 + 50;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.35, 1.35);
  let bx = 0;
  for (const badge of card.badges || []) bx += pill(ctx, badge.text, bx, 0, badge.bg, badge.fg || INK) + 14;
  ctx.restore();
  if (card.badges?.length) y += 62 + 70;
  if (card.subline) {
    ctx.fillStyle = CHALK;
    ctx.globalAlpha = 0.86;
    fitFont(ctx, card.subline, UI, 600, 40, W - 2 * x);
    ctx.fillText(card.subline, x, y);
    ctx.globalAlpha = 1;
  }

  const bandY = H - 150;
  ctx.fillStyle = INK;
  ctx.fillRect(0, bandY, W, 150);
  [TRUCK_RED, MARIGOLD, '#2E7D4F', '#2A6FB0'].forEach((color, i) => { ctx.fillStyle = color; ctx.fillRect((W / 4) * i, bandY, W / 4, 8); });
  ctx.fillStyle = MARIGOLD;
  const storyFooter = String(card.footer || 'slopdrift.xyz').toUpperCase();
  fitFont(ctx, storyFooter, UI, 700, 42, W - 2 * x - storyFooter.length * 4);
  spaced(ctx, storyFooter, x, bandY + 92, 4);
  ctx.restore();
}

/** Medal tier -> badge. */
export function medalBadge(tier) {
  if (!MEDAL_COLORS[tier]) return null;
  return { text: `${tier === 'author' ? 'AUTHOR' : tier.toUpperCase()} MEDAL`, bg: MEDAL_COLORS[tier], fg: tier === 'author' ? CHALK : INK };
}
export const RECORD_BADGE = { text: 'NEW RECORD', bg: TRUCK_RED, fg: CHALK };

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null); // a card without a backdrop beats no card
    img.src = src;
  });
}

/**
 * Load the fonts and backdrop, draw, and resolve with the canvas.
 * `backdrop` (a captured game frame) wins; the map's preview image is the fallback.
 */
export async function renderShareCard(card, { mapId, backdrop = null, format = 'wide' } = {}) {
  await Promise.all([
    document.fonts?.load(`700 58px ${DISPLAY}`),
    document.fonts?.load(`700 30px ${UI}`),
    document.fonts?.load(`600 30px ${UI}`),
  ].map((p) => Promise.resolve(p).catch(() => {})));
  const frame = await backdrop;
  const image = frame || await loadImage(MAPS[mapId]?.preview);
  const canvas = document.createElement('canvas');
  if (format === 'story' && card.hero) {
    canvas.width = STORY_W;
    canvas.height = STORY_H;
    drawStoryCard(canvas.getContext('2d'), image, card);
    return canvas;
  }
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  drawShareCard(canvas.getContext('2d'), image, { ...card, focusRight: Boolean(frame) });
  return canvas;
}
