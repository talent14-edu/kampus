import * as THREE from 'three';

/**
 * Kampüsteki Yazı Yüzeyleri
 * Sınıf tahtaları, koridor görev panosu ve giriş tabelası canvas dokusu olarak çizilir.
 * İçerik değiştikçe aynı doku yeniden çizilir (texture.needsUpdate).
 */

const FONT_DISPLAY = 'Poppins, "Segoe UI", sans-serif';
const FONT_BODY = 'Inter, "Segoe UI", sans-serif';

const STYLES = {
  // Klasik yeşil tahta: matematik sınıfı
  chalk: {
    bgTop: '#24453C', bgBottom: '#1A332C',
    text: '#EEF6F1', muted: '#B9D3C7', accent: '#F3E6A1',
    box: 'rgba(238,246,241,0.10)', boxLine: 'rgba(238,246,241,0.34)',
    ok: '#7FE0B0', bad: '#FF9AA2', grid: null
  },
  // Akıllı tahta: AI-LA lacivert zemin
  smart: {
    bgTop: '#1B2766', bgBottom: '#121A4A',
    text: '#F1F4FD', muted: '#A9B2D6', accent: '#9CD3F2',
    box: 'rgba(156,211,242,0.10)', boxLine: 'rgba(156,211,242,0.38)',
    ok: '#6EE2B0', bad: '#FF9AA2', grid: 'rgba(156,211,242,0.06)'
  }
};

export const TASK_STATUS_COLORS = {
  'Yapılacak': '#9CD3F2',
  'Devam Ediyor': '#9CD3F2',
  'Değerlendiriliyor': '#C9CEF7',
  'Öğretmende': '#B7BCF5',
  'Öğretmen Revizyon İstedi': '#F0B35A',
  'Onaylandı': '#6EE2B0',
  'Süresi Doldu': '#FF9AA2'
};

function setSpacing(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function ellipsize(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

// Metni verilen satır sınırına sığana kadar küçültür
function fitText(ctx, text, { maxWidth, maxLines, startSize, minSize, weight, family }) {
  let size = startSize;
  let lines;
  do {
    ctx.font = `${weight} ${size}px ${family}`;
    lines = wrapLines(ctx, text, maxWidth);
    if (lines.length <= maxLines) break;
    size -= 2;
  } while (size > minSize);
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    lines[maxLines - 1] = ellipsize(ctx, lines[maxLines - 1], maxWidth);
  }
  return { lines, size };
}

class CanvasSurface {
  constructor(width, height) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  commit() {
    this.texture.needsUpdate = true;
  }
}

/**
 * Sınıf tahtası: bugünün dersi, aktif soru ve ders sonucu
 */
export class LessonBoard extends CanvasSurface {
  constructor({ width = 1024, height = 512, style = 'smart', mark = null }) {
    super(width, height);
    this.style = STYLES[style] || STYLES.smart;
    this.mark = mark;
    this.pad = Math.round(width * 0.045);
  }

  drawBackground() {
    const { ctx, canvas, style } = this;
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, style.bgTop);
    g.addColorStop(1, style.bgBottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (style.grid) {
      ctx.strokeStyle = style.grid;
      ctx.lineWidth = 1;
      for (let x = 0; x <= canvas.width; x += 48) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
      }
      for (let y = 0; y <= canvas.height; y += 48) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
      }
    }
  }

  drawHeader(left, right) {
    const { ctx, canvas, style, pad } = this;
    const size = Math.round(canvas.height * 0.048);
    ctx.font = `600 ${size}px ${FONT_BODY}`;
    setSpacing(ctx, size * 0.12);
    ctx.textBaseline = 'top';
    ctx.fillStyle = style.muted;
    ctx.textAlign = 'left';
    ctx.fillText(left.toLocaleUpperCase('tr-TR'), pad, pad);
    ctx.textAlign = 'right';
    ctx.fillStyle = style.accent;
    ctx.fillText(right.toLocaleUpperCase('tr-TR'), canvas.width - pad, pad);
    ctx.textAlign = 'left';
    setSpacing(ctx, 0);
    return pad + size;
  }

  drawFooter(text) {
    const { ctx, canvas, style, pad } = this;
    const size = Math.round(canvas.height * 0.042);
    const markH = Math.round(canvas.height * 0.075);
    const baseY = canvas.height - pad;
    let textX = pad;

    if (this.mark) {
      const markW = markH * (this.mark.width / this.mark.height);
      ctx.drawImage(this.mark, pad, baseY - markH, markW, markH);
      textX = pad + markW + size * 0.6;
    }
    ctx.font = `500 ${size}px ${FONT_BODY}`;
    ctx.fillStyle = style.muted;
    ctx.textBaseline = 'middle';
    ctx.fillText(ellipsize(ctx, text, canvas.width - textX - pad), textX, baseY - markH / 2);
    ctx.textBaseline = 'top';
  }

  showIdle(lesson) {
    const { ctx, canvas, style, pad } = this;
    this.drawBackground();
    const top = this.drawHeader(`${lesson.oda} · ${lesson.ad}`, 'Bugünün dersi');
    const maxW = canvas.width - pad * 2;

    const title = fitText(ctx, lesson.konu, {
      maxWidth: maxW, maxLines: 2,
      startSize: Math.round(canvas.height * 0.13), minSize: 26,
      weight: 700, family: FONT_DISPLAY
    });
    ctx.fillStyle = style.text;
    let y = top + canvas.height * 0.09;
    title.lines.forEach(line => {
      ctx.fillText(line, pad, y);
      y += title.size * 1.18;
    });

    const subSize = Math.round(canvas.height * 0.056);
    ctx.font = `500 ${subSize}px ${FONT_BODY}`;
    ctx.fillStyle = style.muted;
    ctx.fillText(`${lesson.soruSayisi} soru · öğretmen onaylı · yanlışta ipucu`, pad, y + subSize * 0.4);

    const ctaSize = Math.round(canvas.height * 0.058);
    ctx.font = `600 ${ctaSize}px ${FONT_BODY}`;
    ctx.fillStyle = style.accent;
    ctx.fillText('Sıraya otur, [E] ile derse başla', pad, y + subSize * 2.1);

    this.drawFooter(`Onaylı soru havuzu: ${lesson.sorular.length} soru · AI-LA Kampüs`);
    this.commit();
  }

  /**
   * @param marks { wrong: number[], correct: number|null } — gösterim sırasındaki şık indeksleri
   */
  showQuestion(lesson, question, options, index, total, marks = { wrong: [], correct: null }) {
    const { ctx, canvas, style, pad } = this;
    this.drawBackground();
    const top = this.drawHeader(`${lesson.oda} · ${lesson.ad}`, `Soru ${index + 1} / ${total}`);
    const maxW = canvas.width - pad * 2;

    const q = fitText(ctx, question.q, {
      maxWidth: maxW, maxLines: 3,
      startSize: Math.round(canvas.height * 0.075), minSize: 20,
      weight: 600, family: FONT_DISPLAY
    });
    ctx.fillStyle = style.text;
    let y = top + canvas.height * 0.045;
    q.lines.forEach(line => {
      ctx.fillText(line, pad, y);
      y += q.size * 1.25;
    });

    // Şıklar 2x2
    const footerSpace = canvas.height * 0.13;
    const gridTop = y + canvas.height * 0.03;
    const gap = Math.round(canvas.width * 0.018);
    const cols = 2;
    const rows = Math.ceil(options.length / cols);
    const boxW = (maxW - gap) / cols;
    const boxH = Math.min(canvas.height * 0.13, (canvas.height - gridTop - footerSpace - gap * (rows - 1)) / rows);
    const letters = ['A', 'B', 'C', 'D'];
    const optSize = Math.round(boxH * 0.4);

    options.forEach((opt, i) => {
      const bx = pad + (i % cols) * (boxW + gap);
      const by = gridTop + Math.floor(i / cols) * (boxH + gap);
      const isWrong = marks.wrong.includes(i);
      const isCorrect = marks.correct === i;

      roundRectPath(ctx, bx, by, boxW, boxH, boxH * 0.22);
      ctx.fillStyle = isCorrect ? 'rgba(110,226,176,0.16)' : isWrong ? 'rgba(255,154,162,0.14)' : style.box;
      ctx.fill();
      ctx.lineWidth = isCorrect || isWrong ? 4 : 2;
      ctx.strokeStyle = isCorrect ? style.ok : isWrong ? style.bad : style.boxLine;
      ctx.stroke();

      const badge = boxH * 0.52;
      const badgeX = bx + boxH * 0.24;
      const badgeY = by + (boxH - badge) / 2;
      roundRectPath(ctx, badgeX, badgeY, badge, badge, badge * 0.25);
      ctx.fillStyle = isCorrect ? style.ok : isWrong ? style.bad : style.boxLine;
      ctx.fill();
      ctx.font = `700 ${Math.round(badge * 0.5)}px ${FONT_BODY}`;
      ctx.fillStyle = isCorrect || isWrong ? '#16205A' : style.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letters[i], badgeX + badge / 2, badgeY + badge / 2 + 1);

      ctx.textAlign = 'left';
      ctx.font = `500 ${optSize}px ${FONT_BODY}`;
      ctx.fillStyle = style.text;
      const textX = badgeX + badge + boxH * 0.22;
      ctx.fillText(ellipsize(ctx, opt, bx + boxW - textX - boxH * 0.2), textX, by + boxH / 2 + 1);
      ctx.textBaseline = 'top';
    });

    this.drawFooter(`Kaynak: ${question.kaynak} · Onaylayan: ${question.onay.ogretmen}`);
    this.commit();
  }

  showResult(lesson, scorePct, summary) {
    const { ctx, canvas, style, pad } = this;
    this.drawBackground();
    const top = this.drawHeader(`${lesson.oda} · ${lesson.ad}`, 'Ders tamamlandı');

    const big = Math.round(canvas.height * 0.26);
    ctx.font = `700 ${big}px ${FONT_DISPLAY}`;
    ctx.fillStyle = style.accent;
    const y = top + canvas.height * 0.08;
    ctx.fillText(`%${scorePct}`, pad, y);

    const size = Math.round(canvas.height * 0.06);
    ctx.font = `500 ${size}px ${FONT_BODY}`;
    ctx.fillStyle = style.text;
    ctx.fillText(summary, pad, y + big * 1.12);
    ctx.fillStyle = style.muted;
    ctx.fillText('Notun karnene işlendi.', pad, y + big * 1.12 + size * 1.5);

    this.drawFooter('AI-LA Kampüs · sonuçlar bu cihazda saklanır');
    this.commit();
  }
}

/**
 * Koridordaki haftalık görev panosu
 */
export class TaskBoard extends CanvasSurface {
  constructor({ width = 768, height = 640, mark = null }) {
    super(width, height);
    this.mark = mark;
    this.style = STYLES.smart;
  }

  draw(taskData) {
    const { ctx, canvas, style } = this;
    const pad = Math.round(canvas.width * 0.06);
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, style.bgTop);
    g.addColorStop(1, style.bgBottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'top';

    // Başlık
    let y = pad;
    if (this.mark) {
      const h = 54;
      const w = h * (this.mark.width / this.mark.height);
      ctx.drawImage(this.mark, canvas.width - pad - w, y - 4, w, h);
    }
    ctx.font = `600 22px ${FONT_BODY}`;
    setSpacing(ctx, 3);
    ctx.fillStyle = style.accent;
    ctx.fillText(taskData.etiket.toLocaleUpperCase('tr-TR'), pad, y);
    setSpacing(ctx, 0);
    y += 34;
    ctx.font = `700 52px ${FONT_DISPLAY}`;
    ctx.fillStyle = style.text;
    ctx.fillText(taskData.baslik, pad, y);
    y += 84;

    const maxW = canvas.width - pad * 2;
    const rowH = 124;
    taskData.gorevler.slice(0, 3).forEach(task => {
      ctx.strokeStyle = 'rgba(156,211,242,0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(canvas.width - pad, y); ctx.stroke();

      ctx.font = `600 34px ${FONT_DISPLAY}`;
      ctx.fillStyle = style.text;
      ctx.fillText(ellipsize(ctx, task.baslik, maxW), pad, y + 20);

      ctx.font = `500 24px ${FONT_BODY}`;
      ctx.fillStyle = style.muted;
      ctx.fillText(`${task.ders} · Hafta ${task.hafta}`, pad, y + 70);

      const color = TASK_STATUS_COLORS[task.durum] || style.accent;
      ctx.font = `600 22px ${FONT_BODY}`;
      const chipText = task.durum;
      const chipW = ctx.measureText(chipText).width + 36;
      const chipH = 38;
      const chipX = canvas.width - pad - chipW;
      const chipY = y + 64;
      roundRectPath(ctx, chipX, chipY, chipW, chipH, chipH / 2);
      ctx.fillStyle = `${color}2E`;
      ctx.fill();
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.fillText(chipText, chipX + 18, chipY + chipH / 2 + 1);
      ctx.textBaseline = 'top';

      y += rowH;
    });

    ctx.font = `600 26px ${FONT_BODY}`;
    ctx.fillStyle = style.accent;
    ctx.fillText('Görevleri açmak için [E]', pad, canvas.height - pad - 26);
    this.commit();
  }
}

/**
 * Giriş kapısı üstündeki kurum tabelası
 */
export class EntranceSign extends CanvasSurface {
  constructor({ width = 1024, height = 168, mark = null }) {
    super(width, height);
    this.mark = mark;
  }

  draw(kurum) {
    const { ctx, canvas } = this;
    ctx.fillStyle = '#16205A';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = kurum.okul.kurumRengi || '#981A1F';
    ctx.fillRect(0, canvas.height - 12, canvas.width, 12);

    let x = 36;
    if (this.mark) {
      const h = 104;
      const w = h * (this.mark.width / this.mark.height);
      ctx.drawImage(this.mark, x, (canvas.height - 12 - h) / 2, w, h);
      x += w + 28;
    }
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 60px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#F1F4FD';
    ctx.fillText(ellipsize(ctx, kurum.okul.ad, canvas.width - x - 36), x, 86);
    ctx.font = `500 26px ${FONT_BODY}`;
    ctx.fillStyle = '#9CD3F2';
    ctx.fillText(kurum.altyapiImzasi, x, 128);
    this.commit();
  }
}
