import React from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import type { AuditData } from '../types';
import { formatWeek } from '../utils/week';

interface Props {
  audit: AuditData;
}

export const EvidenceSection: React.FC<Props> = ({ audit }) => {
  return (
    <details className="evidence-drawer">
      <summary className="evidence-drawer-summary">
        <div className="evidence-summary-left">
          <span className="evidence-kicker">데이터 출처</span>
          <span className="evidence-headline">
            <strong>GenRank.com</strong> AI 추천 순위와 한국관광공사 무장애 여행 정보를 결합했어요
          </span>
        </div>
        <span className="evidence-toggle-label">
          산출 기준 보기 <ChevronDown size={15} strokeWidth={1.5} />
        </span>
      </summary>

      <div className="evidence-body">
        <div className="evidence-intro-grid">
          <div>
            <h2 className="evidence-title">GenRank.com AI 추천 데이터 관측 요약</h2>
            <p className="evidence-desc">
              ChatGPT·Claude·Gemini·네이버 AI·구글 AI의 국내 여행 답변{' '}
              <strong className="num">{audit.total_responses}건</strong>(출처{' '}
              <strong className="num">{audit.total_citations}개</strong>)을 GenRank API v2로 수집해
              교차 대조했어요. 이 중 계단·휠체어·무장애 정보가 포함된 답변은{' '}
              <strong className="num">{audit.total_mobility_mentions}건({audit.mention_rate}%)</strong>,
              한국관광공사 무장애 DB 인용은{' '}
              <strong className="num">
                {audit.visitkorea_access_citations}개({audit.visitkorea_citation_rate}%)
              </strong>
              로 확인돼, 추천 순위에 무장애 정보를 결합해 제공합니다.
            </p>
            <p className="evidence-method">
              판정 기준: 실내는 공공 무장애 편의시설(출입구·휠체어·화장실·주차), 야외는 SRTM 30m 지형 경사(1층 ≈ 3m)와
              무장애 편의를 함께 반영합니다. · 결합 데이터: GenRank.com 주간 AI 추천 지수({formatWeek(audit.week_start)}) + 한국관광공사
              무장애 여행(access.visitkorea.or.kr) + 한국문화정보원 전국 배리어프리 문화예술관광지(2022년 11월 자료, 공공데이터포털 15111386)
            </p>
          </div>

          <div className="audit-table" role="region" aria-label="카테고리별 무장애 언급률">
            {audit.categories.map((cat) => (
              <div key={cat.category} className="audit-row">
                <a href={cat.url} target="_blank" rel="noopener noreferrer" className="audit-cat-link">
                  {cat.label}
                </a>
                <div className="audit-bar-bg" aria-hidden="true">
                  <div
                    className="audit-bar-fill"
                    style={{ width: `${Math.max(cat.mention_rate, 3)}%` }}
                  />
                </div>
                <span className="audit-count num">
                  {cat.mobility_mentions}/{cat.responses} ({cat.mention_rate}%)
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="evidence-newsroom">
          <h3 className="evidence-subhead">“가족이 가기 좋은 명소는?” 실제 AI 답변 발췌</h3>
          <div className="evidence-grid">
            {audit.family_question_evidence.slice(0, 4).map((item, idx) => (
              <article key={`${item.model}-${idx}`} className="evidence-col">
                <div className="evidence-meta-top">
                  <span className="model-name">{item.model}</span>
                  <span className={`zero-label num ${item.mentioned_mobility_terms.length > 0 ? 'has' : ''}`}>
                    {item.mentioned_mobility_terms.length === 0
                      ? '계단 언급 0건'
                      : `${item.mentioned_mobility_terms.join('·')} 언급`}
                  </span>
                </div>
                <p className="evidence-excerpt">“{item.excerpt}”</p>
                <a
                  href={item.genrank_question_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ext-link"
                >
                  GenRank 원문 <ExternalLink size={11} strokeWidth={1.5} />
                </a>
              </article>
            ))}
          </div>
        </div>
      </div>
    </details>
  );
};
