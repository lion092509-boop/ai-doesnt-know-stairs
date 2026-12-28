import { compareStop, compareTitle, shortBadge, stopBadge } from './courseEngine';
import { formatWeek } from './week';
import type { RedesignedCourse } from './courseEngine';

function loadImage(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  const cut = lines.length > maxLines;
  if (cut) lines.length = maxLines;
  const lastIdx = lines.length - 1;
  if (lastIdx >= 0 && (cut || ctx.measureText(lines[lastIdx]).width > maxWidth)) {
    let trimmed = lines[lastIdx];
    while (trimmed.length > 2 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    lines[lastIdx] = `${trimmed}…`;
  }
  return lines;
}

/**
 * Generates an EasyTour-st Editorial One-Pager PNG (1080px wide)
 * Palette: Option A — Botanical Forest (#1B6B4A) / White (#FFFFFF) / Forest Tint (#EDF6F1) / Terracotta Alert (#C83E2B)
 * Strictly straight corners (EasyTour editorial grammar), clean hairlines, zero bloat.
 */
export async function downloadCourseOnePagerPng(course: RedesignedCourse): Promise<void> {
  const W = 1080;
  const PAD_X = 64;
  const INNER_W = W - PAD_X * 2;
  const FONT = '"Pretendard Variable", "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

  // Colors (Option A — Botanical Forest)
  const C_PAPER = '#FFFFFF';
  const C_PLATE = '#EDF6F1';
  const C_FOREST = '#1B6B4A';
  const C_FOREST_LINE = 'rgba(27, 107, 74, 0.25)';
  const C_DANGER = '#C83E2B';
  const C_CAUTION = '#9A5B13';
  const C_INK = '#16181A';
  const C_INK2 = '#4A4D52';
  const C_INK3 = '#767A80';
  const C_HAIR = '#E6E4DD';

  // Preload hero + stop thumbnails
  const [heroImg, ...stopImgs] = await Promise.all([
    loadImage(course.heroPhotoUrl),
    ...course.stops.map((s) => loadImage(s.final.photoUrl)),
  ]);

  // Dynamic height calculation
  const HERO_H = 440;
  const COMPARE_ROW_H = 40;
  const COMPARE_H = 188 + course.stops.length * COMPARE_ROW_H;
  const TIMELINE_HEAD_H = 68;
  const LEG_GAP_H = 34;
  // The row and the checklist grow with their text, so a sentence is never cut off.
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.font = `500 20px ${FONT}`;
  const stopTips = course.stops.map((s, i) =>
    wrapTextLines(ctx, `${s.status === 'eased' ? '덜 걷는 길' : '가는 팁'}: ${s.final.bypassTip}`, INNER_W - 112 - (stopImgs[i] ? 168 + 24 : 0), 5)
  );
  const stopHeights = stopTips.map((lines) => 188 + Math.max(0, lines.length - 2) * 28);
  const checkLines = course.checklist.flatMap((tip) => wrapTextLines(ctx, `✓  ${tip}`, INNER_W - 56, 3));
  const TIMELINE_BODY_H =
    stopHeights.reduce((sum, h) => sum + h, 0) + Math.max(0, course.stops.length - 1) * LEG_GAP_H;
  const CHECKLIST_H = 90 + checkLines.length * 32;
  ctx.font = `500 17px ${FONT}`;
  const creditLines = course.photoCredits.length
    ? wrapTextLines(ctx, `사진: ${course.photoCredits.map((c) => `${c.name} ${c.author}${c.license ? `, ${c.license}` : ''}`).join(' · ')}`, INNER_W, 6)
    : [];
  const FOOTER_H = 96 + creditLines.length * 26;
  const TOTAL_H = HERO_H + 40 + COMPARE_H + 44 + TIMELINE_HEAD_H + TIMELINE_BODY_H + 36 + CHECKLIST_H + FOOTER_H;

  canvas.width = W;
  canvas.height = TOTAL_H;

  // Base paper
  ctx.fillStyle = C_PAPER;
  ctx.fillRect(0, 0, W, TOTAL_H);

  // ==================== 1. Editorial Photo Cover (thumbnail_editorial) ====================
  if (heroImg) {
    drawCoverImage(ctx, heroImg, 0, 0, W, HERO_H);
  } else {
    ctx.fillStyle = C_FOREST;
    ctx.fillRect(0, 0, W, HERO_H);
  }

  // Bottom dark gradient fade (preserve top natural color, crisp contrast below)
  const grad = ctx.createLinearGradient(0, 0, 0, HERO_H);
  grad.addColorStop(0, 'rgba(22, 24, 26, 0.14)');
  grad.addColorStop(0.45, 'rgba(22, 24, 26, 0.28)');
  grad.addColorStop(1, 'rgba(22, 24, 26, 0.88)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, HERO_H);

  // Top-left rectangular forest category tag (no pill radius)
  ctx.font = `700 22px ${FONT}`;
  const tagText = course.eyebrow;
  const tagW = Math.min(INNER_W, ctx.measureText(tagText).width + 36);
  ctx.fillStyle = C_FOREST;
  ctx.fillRect(PAD_X, 44, tagW, 44);
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.fillText(tagText, PAD_X + 18, 66);

  // Bottom-left white editorial title + point line
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 50px ${FONT}`;
  ctx.fillText(course.title, PAD_X, HERO_H - 96);

  ctx.fillStyle = '#D9F2E6';
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText(course.pointLine, PAD_X, HERO_H - 46);

  // Top-right subtle brand mark
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText('AI는 계단을 몰라요', W - PAD_X, 73);
  ctx.textAlign = 'left';

  // ==================== 2. Before → After comparison ====================
  let y = HERO_H + 40;
  ctx.fillStyle = C_PLATE;
  ctx.fillRect(PAD_X, y, INNER_W, COMPARE_H);
  // Crisp 3px forest top bar
  ctx.fillStyle = C_FOREST;
  ctx.fillRect(PAD_X, y, INNER_W, 4);

  ctx.fillStyle = C_INK;
  ctx.font = `800 28px ${FONT}`;
  ctx.fillText(compareTitle(course), PAD_X + 32, y + 54);

  // One row per picked place: as picked, then what this course does
  const cols = [PAD_X + 32, PAD_X + 32 + INNER_W * 0.36, PAD_X + 32 + INNER_W * 0.58];
  ctx.font = `600 18px ${FONT}`;
  ctx.fillStyle = C_INK2;
  ['고른 곳', '걸어서 가면', '이 코스는'].forEach((head, i) => ctx.fillText(head, cols[i], y + 94));
  course.stops.forEach((s, i) => {
    const row = compareStop(s, course.limit);
    const rowY = y + 94 + (i + 1) * COMPARE_ROW_H;
    [row.name, [row.before, row.beforeNote].filter(Boolean).join(', '), [row.after, row.afterNote].filter(Boolean).join(', ')].forEach((text, c) => {
      ctx.font = `700 22px ${FONT}`;
      ctx.fillStyle = c === 1 && row.beforeNote ? C_DANGER : c === 0 || !row.hard ? C_INK : c === 1 ? C_DANGER : C_FOREST;
      ctx.fillText(text, cols[c], rowY, (c === 2 ? PAD_X + INNER_W - 24 : cols[c + 1] - 16) - cols[c]);
    });
  });

  // Time on foot and by car, on one line
  const kpiY = y + COMPARE_H - 52;
  ctx.strokeStyle = C_FOREST_LINE;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD_X + 32, kpiY - 12);
  ctx.lineTo(PAD_X + INNER_W - 32, kpiY - 12);
  ctx.stroke();

  ctx.fillStyle = C_INK;
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText(
    `예상 도보 ${course.metrics.afterWalkMin}분` +
      (course.metrics.walkSavedMin > 0 ? ` (고른 대로 가면 ${course.metrics.beforeWalkMin}분)` : ''),
    PAD_X + 32,
    kpiY + 26
  );

  // ==================== 3. Visual Route Timeline (steps) ====================
  y += COMPARE_H + 44;
  ctx.fillStyle = C_INK;
  ctx.font = `800 30px ${FONT}`;
  ctx.fillText('추천 동선 타임라인', PAD_X, y + 32);

  ctx.textAlign = 'right';
  ctx.fillStyle = C_INK3;
  ctx.font = `600 19px ${FONT}`;
  ctx.fillText(
    course.metrics.totalDriveMin > 0
      ? `총 차량 이동 약 ${course.metrics.totalDriveMin}분 · ${course.metrics.totalRoadKm}km`
      : '맞춤 코스 동선',
    W - PAD_X,
    y + 32
  );
  ctx.textAlign = 'left';

  ctx.fillStyle = C_INK;
  ctx.fillRect(PAD_X, y + 48, INNER_W, 2);

  y += TIMELINE_HEAD_H;

  const trackX = PAD_X + 44;

  course.stops.forEach((stop, idx) => {
    // Inter-stop leg connector
    if (idx > 0 && stop.legFromPrev) {
      ctx.strokeStyle = C_FOREST_LINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(trackX, y - 6);
      ctx.lineTo(trackX, y + LEG_GAP_H + 6);
      ctx.stroke();

      ctx.fillStyle = C_INK3;
      ctx.font = `600 18px ${FONT}`;
      ctx.fillText(
        `↓ ${stop.lunchAt ? `${stop.lunchAt} 점심 1시간 · ` : ''}${stop.legFromPrev.walk ? '걸어서' : '차량'} 약 ${stop.legFromPrev.minutes}분 · ${stop.legFromPrev.distanceKm}km 이동`,
        trackX + 34,
        y + 20
      );
      y += LEG_GAP_H;
    }

    const rowTop = y;
    const STOP_ROW_H = stopHeights[idx];
    const tipLines = stopTips[idx];
    // Vertical spine through stop
    if (idx < course.stops.length - 1) {
      ctx.strokeStyle = C_FOREST_LINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(trackX, rowTop + 34);
      ctx.lineTo(trackX, rowTop + STOP_ROW_H);
      ctx.stroke();
    }

    // Time badge square
    ctx.fillStyle = C_FOREST;
    ctx.fillRect(PAD_X, rowTop + 8, 88, 34);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 20px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(stop.timeLabel, PAD_X + 44, rowTop + 32);
    ctx.textAlign = 'left';

    ctx.fillStyle = C_INK3;
    ctx.font = `600 16px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`코스 ${stop.slotIndex}`, PAD_X + 44, rowTop + 66);
    ctx.textAlign = 'left';

    const contentX = PAD_X + 112;
    const thumbW = 168;
    const thumbH = 126;
    const hasThumb = Boolean(stopImgs[idx]);
    const textMaxW = hasThumb ? INNER_W - 112 - thumbW - 24 : INNER_W - 112;

    // Swap header line
    if (stop.swapped) {
      ctx.fillStyle = C_DANGER;
      ctx.font = `700 19px ${FONT}`;
      const origTxt = `${stop.original.name} (${shortBadge(stop.original)})`;
      ctx.fillText(origTxt, contentX, rowTop + 26);
      const origW = ctx.measureText(origTxt).width;
      // Strikethrough line
      ctx.strokeStyle = C_DANGER;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(contentX, rowTop + 20);
      ctx.lineTo(contentX + origW, rowTop + 20);
      ctx.stroke();

      ctx.fillStyle = C_FOREST;
      ctx.font = `700 19px ${FONT}`;
      ctx.fillText(
        `  →  다른 곳으로 바꿈${stop.distanceToSwapKm !== null ? ` (${stop.distanceToSwapKm}km 떨어진 곳)` : ''}`,
        contentX + origW,
        rowTop + 26
      );
    } else if (stop.status === 'eased') {
      ctx.fillStyle = C_FOREST;
      ctx.font = `600 18px ${FONT}`;
      ctx.fillText('덜 걷는 길로 가세요', contentX, rowTop + 26);
    } else if (stop.status === 'caution_kept') {
      ctx.fillStyle = C_CAUTION;
      ctx.font = `700 19px ${FONT}`;
      ctx.fillText(stop.cautionNote, contentX, rowTop + 26);
    } else if (stop.status === 'forced_kept') {
      ctx.fillStyle = C_DANGER;
      ctx.font = `700 19px ${FONT}`;
      ctx.fillText(`원래 장소 유지 · ${stop.final.floorBadge} (${stop.swapReason})`, contentX, rowTop + 26);
    } else {
      ctx.fillStyle = C_FOREST;
      ctx.font = `700 19px ${FONT}`;
      ctx.fillText(stop.final.floors ? `편하게 오를 수 있는 높이 · ${stop.final.floorBadge}` : stopBadge(stop.final), contentX, rowTop + 26);
    }

    // Main place title + GenRank badge
    ctx.fillStyle = C_INK;
    ctx.font = `800 32px ${FONT}`;
    ctx.fillText(stop.final.name, contentX, rowTop + 68);
    const nameW = ctx.measureText(stop.final.name).width;

    const metaInline = [stop.status !== 'safe_kept' && stopBadge(stop.final), stop.final.genrankRank && `GenRank.com ${stop.final.genrankCategory} ${stop.final.genrankRank}위`].filter(Boolean).join(' · ');
    ctx.fillStyle = C_FOREST;
    ctx.font = `700 20px ${FONT}`;
    if (nameW + 20 + ctx.measureText(metaInline).width <= textMaxW) {
      ctx.fillText(metaInline, contentX + nameW + 16, rowTop + 66);
    }

    // Bypass / visit tip (wrapped)
    ctx.fillStyle = C_INK2;
    ctx.font = `500 20px ${FONT}`;
    tipLines.forEach((line, li) => {
      ctx.fillText(line, contentX, rowTop + 106 + li * 28);
    });

    // Sub meta
    ctx.fillStyle = C_INK3;
    ctx.font = `500 17px ${FONT}`;
    ctx.fillText(
      `${stop.final.loc} · ${stop.final.isIndoor ? '실내' : '야외'} · ${stop.stayLabel}`,
      contentX,
      rowTop + STOP_ROW_H - 26
    );

    // Right 4:3 destination photo
    if (stopImgs[idx]) {
      const img = stopImgs[idx]!;
      const left = W - PAD_X - thumbW;
      if (stop.final.photoWhole) {
        const scale = Math.min(thumbW / img.naturalWidth, thumbH / img.naturalHeight);
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        ctx.drawImage(img, left + (thumbW - w) / 2, rowTop + 12 + (thumbH - h) / 2, w, h);
      } else {
        drawCoverImage(ctx, img, left, rowTop + 12, thumbW, thumbH);
      }
    }

    // Bottom hairline
    ctx.strokeStyle = C_HAIR;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(contentX, rowTop + STOP_ROW_H - 6);
    ctx.lineTo(W - PAD_X, rowTop + STOP_ROW_H - 6);
    ctx.stroke();

    y += STOP_ROW_H;
  });

  // ==================== 4. Companion Checklist + GenRank Footer ====================
  y += 36;
  ctx.fillStyle = C_PLATE;
  ctx.fillRect(PAD_X, y, INNER_W, CHECKLIST_H - 22);
  ctx.fillStyle = C_FOREST;
  ctx.fillRect(PAD_X, y, 5, CHECKLIST_H - 22);

  ctx.fillStyle = C_FOREST;
  ctx.font = `800 21px ${FONT}`;
  ctx.fillText(`출발 전 체크 (${course.modeLabel})`, PAD_X + 28, y + 38);

  ctx.fillStyle = C_INK;
  ctx.font = `500 20px ${FONT}`;
  checkLines.forEach((line, i) => ctx.fillText(line, PAD_X + 28, y + 76 + i * 32));

  // Footer provenance
  const footY = TOTAL_H - FOOTER_H + 34;
  ctx.strokeStyle = C_HAIR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD_X, footY - 20);
  ctx.lineTo(W - PAD_X, footY - 20);
  ctx.stroke();

  ctx.fillStyle = C_INK2;
  ctx.font = `700 18px ${FONT}`;
  const week = course.genrankCredits[0]?.weekStart;
  ctx.fillText(
    `출처: GenRank.com${week ? ` (${formatWeek(week)})` : ''} · 한국관광공사 무장애 여행 · 한국문화정보원(2022년 11월 자료)`,
    PAD_X,
    footY + 6
  );

  ctx.fillStyle = C_INK3;
  ctx.font = `500 17px ${FONT}`;
  ctx.fillText('AI는 계단을 몰라요 · 부모님이 오를 수 있는 만큼만 걷는 여행 코스', PAD_X, footY + 34);
  creditLines.forEach((line, i) => ctx.fillText(line, PAD_X, footY + 62 + i * 26));

  // Trigger download
  const safeName = course.title.replace(/[^\w가-힣-]+/g, '_');
  const link = document.createElement('a');
  link.download = `${safeName}_원페이저.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
