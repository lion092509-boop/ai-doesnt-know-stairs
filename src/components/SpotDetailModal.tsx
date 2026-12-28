import { placeIntro } from '../utils/placeIntro';
import { photoAlt } from '../utils/photoCredits';
import { PhotoCreditLine } from './PhotoCreditLine';
import { evaluateSpotGradeForMode } from '../utils/bfPlaces';
import { floorsText } from '../utils/floors';
import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Copy, Download, ExternalLink, X } from 'lucide-react';
import type { CompanionMode, Spot } from '../types';
import { placePath } from '../utils/placeUrl';
import { alternativeBadge, type FlatAlternative } from '../utils/hiddenSpots';
import { formatWeek } from '../utils/week';
import { StairVisualizer } from './StairVisualizer';

interface PanelProps {
  spot: Spot;
  mode: CompanionMode;
  limit: number;
  alternatives: FlatAlternative[];
  onPickAlternative: (alt: FlatAlternative) => void;
  onClose?: () => void;
  onBackToPaste?: () => void;
  isInline?: boolean;
}

const gradeLabel = (grade: Spot['mobility']['grade'], spot: Spot): string =>
  grade === 'safe' ? floorsText(spot.mobility) : grade === 'caution' ? '우회 확인' : '계단 주의';

const HUMAN_KEY_MAP: Record<string, string> = {
  '접근로': '입구 길',
  '출입통로': '출입구 문턱',
  '휠체어': '휠체어 대여',
  '휠체어 대수': '휠체어 비치',
  '유모차': '유모차 대여',
  '엘리베이터': '엘리베이터',
  '주차여부': '장애인 주차',
  '화장실': '장애인 화장실',
  '보조견동반': '보조견 동반',
  '수유실': '수유실',
};

export function getSpotPhotoUrl(spotId: string): string {
  return `${import.meta.env.BASE_URL}photos/${spotId}.jpg`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export const SpotDetailPanel: React.FC<PanelProps> = ({
  spot,
  mode,
  limit,
  alternatives,
  onPickAlternative,
  onClose,
  onBackToPaste,
  isInline = false,
}) => {
  const [copied, setCopied] = useState(false);
  const grade = evaluateSpotGradeForMode(spot, mode, limit);

  const buildShareUrl = () => {
    // The place's own page, so a chat preview shows this place's photo and floor count.
    return new URL(placePath(spot.name), document.baseURI).toString();
  };

  const handleCopyKakao = async () => {
    const floors = spot.mobility.apartment_floors;
    const alt = alternatives[0];
    const hl = (spot.visitkorea.highlights || [])
      .filter((h) => !h.includes('항목'))
      .slice(0, 3)
      .join(', ');

    const lines: string[] = [];
    if (spot.mobility.grade === 'safe') {
      lines.push(
        `부모님 모시고 ${spot.name}(${spot.region}) 어때요? ${
          floors === 0 ? '계단 없는 평지라' : `${floorsText(spot.mobility)}${floorsText(spot.mobility).endsWith('평지') ? '라' : '이라'}`
        } 걷기 편하대요 (도보 약 ${spot.mobility.walk_min}분)`
      );
      if (spot.mobility.bypass_tip) lines.push(`• 가는 팁: ${spot.mobility.bypass_tip}`);
      if (hl) lines.push(`• 편의시설: ${hl}`);
    } else {
      lines.push(
        `이번에 알아본 ${spot.name}(${spot.region}), 확인해 보니 ${floors === null ? '계단이랑 오르막이 많대요' : `걸으면 아파트 약 ${floors}층 높이래요`} (도보 약 ${spot.mobility.walk_min}분)`
      );
      if (spot.mobility.bypass_tip) lines.push(`• ${spot.mobility.can_bypass ? '덜 걷는 법' : '알아 둘 점'}: ${spot.mobility.bypass_tip}`);
      if (alt) {
        lines.push(`• 대신 ${alt.name} 어때요?`);
      }
    }
    lines.push(`자세히 보기: ${buildShareUrl()}`);
    lines.push(`(출처: GenRank.com · 한국관광공사 무장애 여행)`);

    const msg = lines.join('\n');
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('가족 단톡방에 붙여넣기 하세요:', msg);
    }
  };

  const handleDownloadCard = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const clipText = (str: string, maxLen: number) =>
      str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str;

    const drawRoundedImage = (
      img: HTMLImageElement | null,
      x: number,
      y: number,
      w: number,
      h: number,
      r: number
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.clip();
      if (img) {
        const scale = Math.max(w / img.width, h / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#EAE8E1';
        ctx.fillRect(x, y, w, h);
      }
      ctx.restore();
    };

    // Warm paper background (GenRank editorial tone)
    ctx.fillStyle = '#FBFBF9';
    ctx.fillRect(0, 0, 960, 540);

    const accent =
      spot.mobility.grade === 'safe'
        ? '#1B6B4A'
        : spot.mobility.grade === 'caution'
        ? '#B25E12'
        : '#C83E2B';

    // Top editorial hairline header
    ctx.fillStyle = '#16181A';
    ctx.font = '700 17px Pretendard, sans-serif';
    ctx.fillText('AI는 계단을 몰라요', 48, 50);

    ctx.fillStyle = '#767A80';
    ctx.font = '500 15px Pretendard, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('부모님 동행 체크카드', 912, 50);
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#E6E4DD';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(48, 66);
    ctx.lineTo(912, 66);
    ctx.stroke();

    const alt = spot.mobility.grade !== 'safe' ? alternatives[0] : undefined;
    const [spotImg, altImg] = await Promise.all([
      loadImage(getSpotPhotoUrl(spot.id)),
      alt?.kind === 'core' ? loadImage(getSpotPhotoUrl(alt.id)) : Promise.resolve(null),
    ]);

    if (alt) {
      ctx.fillStyle = '#16181A';
      ctx.font = '700 30px Pretendard, sans-serif';
      ctx.fillText(
        `${clipText(spot.name, 12)}, 가기 전에 확인 · ${floorsText(spot.mobility)}`,
        48,
        114
      );

      // Left photo + text (Trap)
      drawRoundedImage(spotImg, 48, 140, 412, 224, 12);
      ctx.fillStyle = 'rgba(200, 62, 43, 0.88)';
      ctx.beginPath();
      ctx.roundRect(62, 154, 146, 28, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 14px Pretendard, sans-serif';
      ctx.fillText(`${floorsText(spot.mobility)}`, 74, 173);

      ctx.fillStyle = '#16181A';
      ctx.font = '700 24px Pretendard, sans-serif';
      ctx.fillText(clipText(spot.name, 16), 48, 398);

      ctx.fillStyle = '#4A4D52';
      ctx.font = '500 15px Pretendard, sans-serif';
      ctx.fillText(
        `${spot.region} · 도보 ${spot.mobility.walk_min}분 · ${clipText(spot.mobility.bypass_tip, 20)}`,
        48,
        426
      );

      // Center arrow
      ctx.fillStyle = '#16181A';
      ctx.font = '700 24px Pretendard, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('→', 480, 260);
      ctx.textAlign = 'left';

      // Right photo + text (Safe Alt)
      if (altImg) {
        drawRoundedImage(altImg, 500, 140, 412, 224, 12);
      } else {
        ctx.fillStyle = '#E8F1EC';
        ctx.beginPath();
        ctx.roundRect(500, 140, 412, 224, 12);
        ctx.fill();
        ctx.strokeStyle = '#1B6B4A';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(560, 270);
        ctx.lineTo(852, 270);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(27, 107, 74, 0.90)';
      ctx.beginPath();
      ctx.roundRect(514, 154, 176, 28, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 14px Pretendard, sans-serif';
      ctx.fillText(
        '대신 갈 곳',
        526,
        173
      );

      ctx.fillStyle = '#16181A';
      ctx.font = '700 24px Pretendard, sans-serif';
      ctx.fillText(clipText(alt.name, 16), 500, 398);

      ctx.fillStyle = '#4A4D52';
      ctx.font = '500 15px Pretendard, sans-serif';
      ctx.fillText(
        `${alt.kind === 'core' ? alt.spot.region : alt.bf.loc} · 약 ${Math.max(1, Math.round(alt.km))}km`,
        500,
        426
      );
    } else {
      ctx.fillStyle = '#16181A';
      ctx.font = '700 30px Pretendard, sans-serif';
      ctx.fillText(
        spot.mobility.apartment_floors === 0
          ? '부모님 모시고 가기 편한 완전 평지 명소예요'
          : '부모님과 함께 가기 좋은 완만한 명소예요',
        48,
        114
      );

      drawRoundedImage(spotImg, 48, 144, 420, 300, 12);

      ctx.fillStyle = accent;
      ctx.font = '600 16px Pretendard, sans-serif';
      ctx.fillText(
        grade === 'safe' ? floorsText(spot.mobility) : `${gradeLabel(grade, spot)} · ${floorsText(spot.mobility)}`,
        504,
        186
      );

      ctx.fillStyle = '#16181A';
      ctx.font = '700 34px Pretendard, sans-serif';
      ctx.fillText(clipText(spot.name, 14), 504, 232);

      ctx.fillStyle = '#4A4D52';
      ctx.font = '500 17px Pretendard, sans-serif';
      ctx.fillText(`${spot.region} · ${spot.is_indoor ? '실내' : '야외'} · 도보 약 ${spot.mobility.walk_min}분`, 504, 268);

      ctx.fillStyle = '#16181A';
      ctx.font = '600 17px Pretendard, sans-serif';
      ctx.fillText('가는 팁', 504, 326);
      ctx.fillStyle = '#4A4D52';
      ctx.font = '400 16px Pretendard, sans-serif';
      ctx.fillText(clipText(spot.mobility.bypass_tip, 26), 504, 354);

      const hl = (spot.visitkorea.highlights || [])
        .filter((h) => !h.includes('항목'))
        .slice(0, 3)
        .join(' · ');
      ctx.fillStyle = '#16181A';
      ctx.font = '600 17px Pretendard, sans-serif';
      ctx.fillText('편의시설', 504, 404);
      ctx.fillStyle = '#4A4D52';
      ctx.font = '400 16px Pretendard, sans-serif';
      ctx.fillText(clipText(hl || '한국관광공사 무장애 편의 확인됨', 28), 504, 432);
    }

    ctx.strokeStyle = '#E6E4DD';
    ctx.beginPath();
    ctx.moveTo(48, 474);
    ctx.lineTo(912, 474);
    ctx.stroke();

    ctx.fillStyle = '#767A80';
    ctx.font = '500 14px Pretendard, sans-serif';
    ctx.fillText('출처: GenRank.com · 한국관광공사 무장애 여행 (access.visitkorea.or.kr)', 48, 504);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `계단체크_${spot.name}.png`;
    a.click();
  };

  const detailEntries = Object.entries(spot.visitkorea.details || {}).slice(0, 4);
  const highlights = (spot.visitkorea.highlights || []).filter((h) => !h.includes('항목'));

  return (
    <div className={isInline ? 'inspector-card' : 'drawer-sheet'}>
      <div className="drawer-hero-photo">
        <img
          src={getSpotPhotoUrl(spot.id)}
          alt={photoAlt(spot)}
          className="drawer-hero-img"
        />
        <div className="drawer-hero-scrim" />

        {onBackToPaste && (
          <button type="button" className="drawer-float-back" onClick={onBackToPaste}>
            <ArrowLeft size={14} strokeWidth={1.75} /> 검사 결과로
          </button>
        )}

        {onClose && (
          <button
            type="button"
            className="drawer-float-close"
            onClick={onClose}
            aria-label="상세 패널 닫기"
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        )}

        <div className="drawer-hero-caption">
          <div className="drawer-hero-eyebrow num">
            <span className={`drawer-grade-dot ${grade}`} />
            {gradeLabel(grade, spot)} · {spot.region} · {spot.is_indoor ? '실내' : '야외'}
            {spot.genrank.category_rank <= 15 ? ` · ${spot.genrank.category_label} ${spot.genrank.category_rank}위` : ''}
          </div>
          <h2 id={isInline ? undefined : 'modal-spot-title'} className="drawer-hero-title">
            {spot.name}
          </h2>
        </div>
      </div>

      <div className="drawer-body">
        <p className="place-intro">{placeIntro(spot.id)}</p>
        <PhotoCreditLine spotId={spot.id} />
        <StairVisualizer spot={spot} mode={mode} limit={limit} />

        {grade !== 'safe' && alternatives.length > 0 && (
          <section className="alt-section" aria-label="대신 갈 곳">
            <h3 className="drawer-sec-title">대신 갈 곳</h3>
            <div className="alt-list">
              {alternatives.map((alt) => (
                <button
                  key={alt.id}
                  type="button"
                  className="alt-row-btn"
                  onClick={() => onPickAlternative(alt)}
                >
                  {alt.kind === 'core' && (
                    <img src={getSpotPhotoUrl(alt.id)} alt={alt.name} className="alt-thumb" loading="lazy" />
                  )}
                  <div className="alt-row-body">
                    <div className="alt-btn-name">{alt.name}</div>
                    <div className="alt-btn-meta num">
                      {alternativeBadge(alt)} · {alt.kind === 'core' ? alt.spot.region : alt.bf.loc} · 약 {Math.max(1, Math.round(alt.km))}km
                    </div>
                  </div>
                  <ArrowRight size={16} strokeWidth={1.5} className="alt-arrow" />
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="vk-section" aria-label="편의시설 확인">
          <div className="vk-head">
            <h3 className="drawer-sec-title">편의시설 확인</h3>
            {spot.visitkorea.registered && spot.visitkorea.cotId && (
              <a
                href={spot.visitkorea.url}
                target="_blank"
                rel="noopener noreferrer"
                className="ext-link"
              >
                관광공사 공식 정보 <ExternalLink size={12} strokeWidth={1.5} />
              </a>
            )}
          </div>

          {spot.visitkorea.registered ? (
            <>
              {highlights.length > 0 && (
                <p className="vk-summary-line">{highlights.join(' · ')}</p>
              )}
              {detailEntries.length > 0 && (
                <ul className="vk-detail-list">
                  {detailEntries.map(([k, v]) => (
                    <li key={k} className="vk-detail-item">
                      <span className="vk-detail-key">{HUMAN_KEY_MAP[k] || k}</span>
                      <span className="vk-detail-val">{v}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="unregistered-warn">
              한국관광공사 무장애 편의 정보가 등록되지 않은 곳이에요. 계단이나 경사가 많아 부모님·휠체어와 함께라면 위에 적은 다른 곳을 권해드려요.
            </p>
          )}
        </section>

        <div className="action-row">
          <button type="button" className="btn-primary" onClick={handleCopyKakao}>
            {copied ? <Check size={16} strokeWidth={1.75} /> : <Copy size={16} strokeWidth={1.5} />}
            {copied ? '단톡방 문구를 복사했어요' : '가족 단톡방에 공유하기'}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleDownloadCard}
            title="공유 이미지로 저장"
          >
            <Download size={15} strokeWidth={1.5} />
            {grade !== 'safe' && alternatives.length > 0 ? '비교 카드' : '카드 저장'}
          </button>
        </div>

        <div className="ext-links">
          <div className="ext-source-note num">
            AI 추천 {spot.genrank.category_label} {spot.genrank.category_rank}위, 출처{' '}
            <a href={spot.genrank.url} target="_blank" rel="noopener noreferrer" className="ext-link">
              GenRank.com <ExternalLink size={11} strokeWidth={1.5} />
            </a>
            {' · '}
            <a
              href={spot.genrank.category_url}
              target="_blank"
              rel="noopener noreferrer"
              className="ext-link"
            >
              전체 순위
            </a>
            {', '}
            {formatWeek(spot.genrank.week_start)}
          </div>
          {spot.genrank.recommended_models && spot.genrank.recommended_models.length > 0 && (
            <div className="ext-models-note num">
              추천 관측 AI ({spot.genrank.recommended_models.length}개):{' '}
              {spot.genrank.recommended_models.join(' · ')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface ModalProps {
  spot: Spot;
  mode: CompanionMode;
  limit: number;
  alternatives: FlatAlternative[];
  onPickAlternative: (alt: FlatAlternative) => void;
  onClose: () => void;
  onBackToPaste?: () => void;
}

export const SpotDetailModal: React.FC<ModalProps> = (props) => {
  const { onClose, onBackToPaste } = props;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (onBackToPaste) onBackToPaste();
        else onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, onBackToPaste]);

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-spot-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <SpotDetailPanel {...props} />
    </div>
  );
};
