import React from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import type { AuditData } from '../types';
import AI_COUNTS from '../data/aiCounts.json';
import { categoryUrl } from '../utils/genrankLabel';
import { formatWeek } from '../utils/week';

const num = (n: number) => n.toLocaleString('ko-KR');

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
            <h2 className="evidence-title num">
              10주 동안 AI가 국내 여행지 {num(AI_COUNTS.places_over)}여 곳을 {num(AI_COUNTS.recommendations_over)}번 넘게 추천했어요
            </h2>
            <p className="evidence-desc">
              ChatGPT·Claude·Gemini·네이버 AI·구글 AI 등 AI 서비스 {AI_COUNTS.ai_services}개의 답변을 GenRank.com에서 모아
              셌어요. 2026년 10월 25일 주부터 12월 27일 주까지예요.
            </p>
            <p className="evidence-desc">
              같은 기간의 관광 명소·문화·유네스코·국립공원 답변{' '}
              <strong className="num">{num(AI_COUNTS.answers_read)}개</strong>에서 계단이나 휠체어, 유모차로 다니기 어떤지 말한
              답변은 <strong className="num">{AI_COUNTS.answers_with_stairs_or_wheels}개</strong>였어요. 오르막이나 체력
              이야기까지 넓게 세도 {AI_COUNTS.answers_with_any_walking_burden}개예요. 그래서 이 앱이 계단 높이를 붙였어요.
            </p>
            <p className="evidence-method">
              센 방법: 낱말이 나온 자리를 하나씩 읽고 “계단식 폭포”처럼 다니기와 상관없는 말은 뺐어요. 등산할 산, 섬, 해변을 물은 답변은 세지 않았어요. 산은 AI도 오르막을 자주 말해요.
            </p>
            <p className="evidence-method">
              판정 기준: 실내는 공공 무장애 편의시설(출입구·휠체어·화장실·주차), 야외는 SRTM 30m 지형 경사(1층 ≈ 3m)와
              무장애 편의를 함께 반영합니다. · 결합 데이터: GenRank.com 주간 AI 추천 지수({formatWeek(audit.week_start)}) + 한국관광공사
              무장애 여행(access.visitkorea.or.kr) + 한국문화정보원 전국 배리어프리 문화예술관광지(2022년 11월 자료, 공공데이터포털 15111386)
            </p>
          </div>

          <div className="audit-table" role="region" aria-label="분야별로 계단이나 휠체어, 유모차를 말한 답변 수">
            {AI_COUNTS.categories.map((cat) => (
              <div key={cat.category} className="audit-row">
                <a href={categoryUrl(cat.category) ?? undefined} target="_blank" rel="noopener noreferrer" className="audit-cat-link">
                  {cat.label}
                </a>
                <div className="audit-bar-bg" aria-hidden="true">
                  <div className="audit-bar-fill" style={{ width: `${(cat.mentions / cat.answers) * 100}%` }} />
                </div>
                <span className="audit-count num">
                  {cat.answers}개 중 {cat.mentions}개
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
