import { MAX_COURSE_STOPS, compareStop, compareTitle, kmBetween, shortBadge } from '../utils/courseEngine';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  Footprints,
  Loader2,
  MapPin,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { CompanionMode, SamplePasteText, Spot } from '../types';
import {
  type BfPlace,
  type ElevationResult,
  evaluateBfGrade,
  fetchBatchElevations,
  getBfFloorBadge,
  loadBfPlaces,
  matchBfPlacesInText,
  normalizePlaceName,
  searchBfPlaces,
} from '../utils/bfPlaces';
import {
  COURSE_PRESETS,
  MODE_CRITERIA_NOTE,
  type CoursePlace,
  bfToCoursePlace,
  buildKakaoCourseText,
  buildRedesignedCourse,
  spotToCoursePlace,
  stopBadge,
} from '../utils/courseEngine';
import { downloadCourseOnePagerPng } from '../utils/onePagerCanvas';
import { breakName } from '../utils/breakName';
import { loadPlaceMedia, type PlaceMedia } from '../utils/placeMedia';
import { formatWeek } from '../utils/week';

interface Props {
  spots: Spot[];
  samples: SamplePasteText[];
  mode: CompanionMode;
  /** How many floors the companion climbs without a rest. */
  limit: number;
  onChangeMode: (next: CompanionMode) => void;
  selectedPlaces: CoursePlace[];
  /** 처음에 보여 주는 예시 그대로인지. 직접 담으면 예시를 비운다. */
  isExample: boolean;
  onChangeSelectedPlaces: (next: CoursePlace[]) => void;
  onSelectSpot: (spot: Spot) => void;
  /** 첫 화면에서 힘든 곳 대신 고른 곳. 원래 장소의 uid로 찾는다. */
  firstSwaps: Record<string, CoursePlace>;
  onClearFirstSwaps: () => void;
  manualSwaps: Record<string, CoursePlace>;
  setManualSwaps: React.Dispatch<React.SetStateAction<Record<string, CoursePlace>>>;
  keepOriginalUids: Set<string>;
  setKeepOriginalUids: React.Dispatch<React.SetStateAction<Set<string>>>;
}

const COMPANION_MODES: { id: CompanionMode; label: string }[] = [
  { id: 'knee', label: '무릎 약한 부모님' },
  { id: 'wheelchair', label: '휠체어 · 유모차' },
];


const ANALYSIS_STEPS = [
  '1/3 · 계단과 경사 확인 중…',
  '2/3 · 대신 갈 곳 찾는 중…',
  '3/3 · 한 장으로 정리 중…',
];

export const PasteCheckerView: React.FC<Props> = ({
  spots,
  samples,
  mode,
  limit,
  onChangeMode,
  selectedPlaces,
  isExample,
  onChangeSelectedPlaces,
  onSelectSpot,
  firstSwaps,
  onClearFirstSwaps,
  manualSwaps,
  setManualSwaps,
  keepOriginalUids,
  setKeepOriginalUids,
}) => {
  // Wheels go by the entrance and the slope, not by the floor count.
  const terrainLimit = mode === 'wheelchair' ? undefined : limit;
  const [bfList, setBfList] = useState<BfPlace[]>([]);
  const [elevations, setElevations] = useState<Record<string, ElevationResult>>({});
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [pasteDrawerOpen, setPasteDrawerOpen] = useState<boolean>(false);
  const [pasteDraft, setPasteDraft] = useState<string>('');
  const [pasteNotice, setPasteNotice] = useState<string>('');
  const [copiedKakao, setCopiedKakao] = useState<boolean>(false);
  const [downloadingPng, setDownloadingPng] = useState<boolean>(false);
  const [searchFeedback, setSearchFeedback] = useState<string>('');
  const [analysisPhase, setAnalysisPhase] = useState<'idle' | 'running' | 'done'>('idle');
  const [analysisStep, setAnalysisStep] = useState<number>(0);
  const [analysisSummary, setAnalysisSummary] = useState<string>('');
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const onePagerWrapRef = useRef<HTMLDivElement | null>(null);
  const analysisTimersRef = useRef<number[]>([]);

  const triggerCourseAnalysis = useCallback((summaryLabel: string, shouldScroll = false) => {
    analysisTimersRef.current.forEach((id) => window.clearTimeout(id));
    analysisTimersRef.current = [];

    setAnalysisPhase('running');
    setAnalysisStep(0);
    setAnalysisSummary(summaryLabel);

    if (shouldScroll) {
      window.requestAnimationFrame(() => {
        onePagerWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    const t1 = window.setTimeout(() => setAnalysisStep(1), 180);
    const t2 = window.setTimeout(() => setAnalysisStep(2), 360);
    const t3 = window.setTimeout(() => {
      setAnalysisPhase('done');
    }, 560);

    analysisTimersRef.current = [t1, t2, t3];
  }, []);

  useEffect(() => {
    return () => {
      analysisTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  useEffect(() => {
    let alive = true;
    loadBfPlaces()
      .then((list) => {
        if (alive) setBfList(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Close autocomplete popover on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Fetch missing outdoor elevation for selected bfPlaces if needed
  useEffect(() => {
    const bfSelected = selectedPlaces
      .filter((p) => p.kind === 'bf' && p.bf && !p.bf.isIndoor && !p.bf.heightUnknown && !p.bf.elevation && !elevations[p.id])
      .map((p) => p.bf!);
    if (bfSelected.length === 0) return;
    let alive = true;
    fetchBatchElevations(bfSelected).then((res) => {
      if (alive && Object.keys(res).length > 0) {
        setElevations((prev) => ({ ...prev, ...res }));
      }
    });
    return () => {
      alive = false;
    };
  }, [selectedPlaces, elevations]);

  const coreNorms = useMemo(() => {
    const s = new Set<string>();
    spots.forEach((sp) => {
      s.add(normalizePlaceName(sp.name));
      (sp.aliases || []).forEach((a) => s.add(normalizePlaceName(a)));
    });
    return s;
  }, [spots]);

  const selectedUidSet = useMemo(() => new Set(isExample ? [] : selectedPlaces.map((p) => p.uid)), [isExample, selectedPlaces]);

  // Search suggestions across 48 core + 8,049 nationwide bfPlaces
  const searchSuggestions = useMemo<CoursePlace[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      // Quick popular suggestions when focused with empty query
      return spots
        .filter((sp) => !selectedUidSet.has(`core:${sp.id}`))
        .slice(0, 6)
        .map(spotToCoursePlace);
    }

    const coreHits = spots
      .filter((sp) => {
        if (selectedUidSet.has(`core:${sp.id}`)) return false;
        return (
          sp.name.toLowerCase().includes(q) ||
          sp.region.toLowerCase().includes(q) ||
          (sp.aliases || []).some((a) => a.toLowerCase().includes(q))
        );
      })
      .slice(0, 5)
      .map(spotToCoursePlace);

    const bfHits =
      bfList.length > 0
        ? searchBfPlaces(q, bfList, coreNorms, '전체', 8)
            .filter((bf) => !selectedUidSet.has(`bf:${bf.id}`))
            .slice(0, Math.max(3, 8 - coreHits.length))
            .map((bf) => bfToCoursePlace(bf, elevations[bf.id]))
        : [];

    return [...coreHits, ...bfHits].slice(0, 8);
  }, [searchQuery, spots, bfList, coreNorms, selectedUidSet, elevations]);

  const [placeMedia, setPlaceMedia] = useState<Record<string, PlaceMedia>>({});
  useEffect(() => {
    let alive = true;
    loadPlaceMedia().then((table) => alive && setPlaceMedia(table)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const swaps = useMemo(() => {
    const picked = new Set(selectedPlaces.map((p) => p.uid));
    const first = Object.entries(firstSwaps).filter(([uid, to]) => !keepOriginalUids.has(uid) && !picked.has(to.uid));
    return { ...Object.fromEntries(first), ...manualSwaps };
  }, [firstSwaps, manualSwaps, keepOriginalUids, selectedPlaces]);

  const course = useMemo(
    () =>
      buildRedesignedCourse(
        selectedPlaces,
        spots,
        bfList,
        mode,
        swaps,
        elevations,
        keepOriginalUids,
        limit,
        placeMedia
      ),
    [selectedPlaces, spots, bfList, mode, swaps, elevations, keepOriginalUids, limit, placeMedia]
  );

  // Detect active preset id
  const activePresetId = useMemo(() => {
    const selectedIds = selectedPlaces.map((p) => p.id).join(',');
    const hit = COURSE_PRESETS.find((pr) => pr.spotIds.join(',') === selectedIds);
    return hit ? hit.id : null;
  }, [selectedPlaces]);

  const handleApplyPreset = (presetLabel: string, spotIds: string[]) => {
    const mapped = spotIds
      .map((id) => spots.find((s) => s.id === id))
      .filter((s): s is Spot => Boolean(s))
      .map(spotToCoursePlace);
    setManualSwaps({});
    onClearFirstSwaps();
    setKeepOriginalUids(new Set());
    onChangeSelectedPlaces(mapped);
    setPasteNotice('');
    setSearchFeedback('');
    triggerCourseAnalysis(`‘${presetLabel}’ ${mapped.length}곳 분석 완료`, true);
  };

  const handleAddPlace = (place: CoursePlace, scrollToResult = false) => {
    if (selectedPlaces.length >= MAX_COURSE_STOPS) {
      setSearchFeedback('최대 5곳까지 담을 수 있어요. 기존 장소를 빼고 추가해 주세요.');
      return;
    }
    if (selectedUidSet.has(place.uid)) {
      setSearchFeedback(`‘${place.name}’은(는) 이미 코스에 담겨 있어요.`);
      return;
    }
    const nextList = isExample ? [place] : [...selectedPlaces, place];
    onChangeSelectedPlaces(nextList);
    setSearchQuery('');
    setSearchOpen(false);
    setSearchFeedback('');
    triggerCourseAnalysis(`‘${place.name}’ 반영 완료 · 총 ${nextList.length}곳 재설계`, scrollToResult);
  };

  const handleSubmitSearch = (scrollToResult = true) => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchOpen(true);
      return;
    }
    if (selectedPlaces.length >= MAX_COURSE_STOPS) {
      setSearchFeedback('최대 5곳까지 담을 수 있어요. 기존 장소를 빼고 추가해 주세요.');
      return;
    }
    if (searchSuggestions.length > 0) {
      handleAddPlace(searchSuggestions[0], scrollToResult);
      return;
    }
    // Check if already selected
    const already = selectedPlaces.find(
      (p) => p.name.toLowerCase().includes(q.toLowerCase())
    );
    if (already) {
      setSearchFeedback(`‘${already.name}’은(는) 이미 코스에 포함되어 있어요.`);
      triggerCourseAnalysis(`‘${already.name}’ 포함 · 총 ${selectedPlaces.length}곳 확인 완료`, scrollToResult);
      return;
    }
    setSearchFeedback(`‘${q}’와 일치하는 관광지를 찾지 못했어요. 공식 명칭으로 검색해 보세요.`);
  };

  const handleRemovePlace = (uid: string) => {
    const target = selectedPlaces.find((p) => p.uid === uid);
    setManualSwaps((prev) => {
      const next = { ...prev };
      delete next[uid];
      return next;
    });
    setKeepOriginalUids((prev) => {
      if (!prev.has(uid)) return prev;
      const next = new Set(prev);
      next.delete(uid);
      return next;
    });
    const nextList = selectedPlaces.filter((p) => p.uid !== uid);
    onChangeSelectedPlaces(nextList);
    if (nextList.length > 0 && target) {
      triggerCourseAnalysis(`‘${target.name}’ 제외 · ${nextList.length}곳 동선 재정렬 완료`, false);
    } else {
      setAnalysisPhase('idle');
    }
  };

  const handleManualSwapPick = (origUid: string, replacement: CoursePlace) => {
    setKeepOriginalUids((prev) => {
      if (!prev.has(origUid)) return prev;
      const next = new Set(prev);
      next.delete(origUid);
      return next;
    });
    setManualSwaps((prev) => ({ ...prev, [origUid]: replacement }));
    triggerCourseAnalysis(`‘${replacement.name}’ 다른 곳으로 교체 완료`, false);
  };

  const handleKeepOriginalToggle = (orig: CoursePlace, keep: boolean) => {
    if (keep) {
      setManualSwaps((prev) => {
        const next = { ...prev };
        delete next[orig.uid];
        return next;
      });
      setKeepOriginalUids((prev) => {
        const next = new Set(prev);
        next.add(orig.uid);
        return next;
      });
      triggerCourseAnalysis(`‘${orig.name}’ 원래 장소 그대로 유지 완료`, false);
    } else {
      setKeepOriginalUids((prev) => {
        const next = new Set(prev);
        next.delete(orig.uid);
        return next;
      });
      triggerCourseAnalysis(`‘${orig.name}’ 다른 곳으로 바꿈 다시 적용`, false);
    }
  };

  const handleModeSwitch = (nextMode: CompanionMode) => {
    onChangeMode(nextMode);
    if (selectedPlaces.length > 0) {
      const label = COMPANION_MODES.find((m) => m.id === nextMode)?.label || '동행 조건';
      triggerCourseAnalysis(`‘${label}’ 기준으로 ${selectedPlaces.length}곳 재분석 완료`, false);
    }
  };

  const handleRunAnalyzeNow = () => {
    if (selectedPlaces.length === 0) return;
    triggerCourseAnalysis(`선택한 ${selectedPlaces.length}곳 계단 분석 · 한 장 일정 완성`, true);
  };

  const handleParsePastedText = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) {
      setPasteNotice('붙여넣을 여행 일정을 입력해 주세요.');
      return;
    }
    const cleanNoSpace = clean.replace(/\s+/g, '');
    const foundCore: CoursePlace[] = [];
    const foundNorms = new Set<string>();

    for (const sp of spots) {
      const cands = [sp.name, ...(sp.aliases || [])].filter((c) => c && c.length >= 2);
      if (cands.some((c) => clean.includes(c) || cleanNoSpace.includes(c.replace(/\s+/g, '')))) {
        foundCore.push(spotToCoursePlace(sp));
        foundNorms.add(normalizePlaceName(sp.name));
        (sp.aliases || []).forEach((a) => foundNorms.add(normalizePlaceName(a)));
      }
    }

    const foundBf =
      bfList.length > 0
        ? matchBfPlacesInText(clean, bfList, foundNorms, 6).map((bf) => bfToCoursePlace(bf, elevations[bf.id]))
        : [];

    const merged = [...foundCore, ...foundBf].slice(0, MAX_COURSE_STOPS);
    if (merged.length === 0) {
      setPasteNotice('일치하는 장소를 찾지 못했어요. 관광지·박물관·공원 이름을 넣어보세요.');
      return;
    }

    setManualSwaps({});
    onClearFirstSwaps();
    setKeepOriginalUids(new Set());
    onChangeSelectedPlaces(merged);
    setPasteNotice(`${merged.length}곳을 불러와 덜 걷는 코스로 바로 다시 짰어요.`);
    setPasteDrawerOpen(false);
    triggerCourseAnalysis(`붙여넣은 일정에서 ${merged.length}곳 추출 · 코스 완성`, true);
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setPasteDraft(clip);
        handleParsePastedText(clip);
      }
    } catch {
      setPasteNotice('브라우저에서 클립보드 읽기가 제한되어 있어요. 아래 입력창에 Ctrl+V로 붙여넣어 주세요.');
    }
  };

  const handleCopyKakao = async () => {
    if (!course) return;
    const text = buildKakaoCourseText(course);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKakao(true);
      setTimeout(() => setCopiedKakao(false), 2200);
    } catch {
      window.prompt('카톡으로 공유할 코스 일정입니다:', text);
    }
  };

  const handleDownloadPng = async () => {
    if (!course || downloadingPng) return;
    setDownloadingPng(true);
    try {
      await downloadCourseOnePagerPng(course);
    } finally {
      setDownloadingPng(false);
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };


  return (
    <section className="course-planner-section" aria-label="코스 만들기">
      {/* ==================== Top Planner Input Console (Hidden in Print) ==================== */}
      <div className="cp-console no-print">
        <div className="cp-console-head">
          <div>
            <h1 className="cp-h1">고른 곳으로 하루 코스를 짜 드려요</h1>
          </div>

          <div className="cp-mode-wrap">
            <div className="cp-mode-bar" role="tablist" aria-label="동행 조건 선택">
              {COMPANION_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === m.id || (m.id === 'wheelchair' && mode === 'stroller') || (m.id === 'knee' && mode === 'short_walk')}
                  className={`cp-mode-btn ${mode === m.id || (m.id === 'wheelchair' && mode === 'stroller') || (m.id === 'knee' && mode === 'short_walk') ? 'active' : ''}`}
                  onClick={() => handleModeSwitch(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="cp-mode-criteria">
              {mode === 'wheelchair' || mode === 'stroller'
                ? MODE_CRITERIA_NOTE.wheelchair
                : MODE_CRITERIA_NOTE.knee}
            </p>
          </div>
        </div>

        {/* 1-Click Presets */}
        <div className="cp-preset-row" aria-label="추천 코스 바로 보기">
          <span className="cp-row-label">예시 코스</span>
          <div className="cp-preset-list">
            {COURSE_PRESETS.map((pr) => (
              <button
                key={pr.id}
                type="button"
                className={`cp-preset-tab ${activePresetId === pr.id ? 'active' : ''}`}
                onClick={() => handleApplyPreset(pr.label, pr.spotIds)}
              >
                <strong>{pr.label}</strong>
                <span>{pr.subtitle}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Place Picker + Search */}
        <div className="cp-picker-box">
          <div className="cp-selected-row">
            <span className="cp-row-label num">
              {isExample ? `예시 ${selectedPlaces.length}곳 · 직접 담으면 비워져요` : `선택한 곳 (${selectedPlaces.length}/${MAX_COURSE_STOPS})`}
            </span>
            <div className="cp-selected-chips">
              {selectedPlaces.length === 0 ? (
                <span className="cp-empty-hint">아래에서 가고 싶은 관광지 2~5곳을 골라보세요</span>
              ) : (
                selectedPlaces.map((pl) => (
                  <span key={pl.uid} className={`cp-picked-item ${pl.grade}`}>
                    <i className={`legend-dot ${pl.grade}`} aria-hidden="true" />
                    <span className="cp-picked-name">{pl.name}</span>
                    <span className="cp-picked-floor num">
                      {shortBadge(pl)}
                    </span>
                    <button
                      type="button"
                      className="cp-picked-del"
                      onClick={() => handleRemovePlace(pl.uid)}
                      aria-label={`${pl.name} 제외`}
                    >
                      <X size={12} strokeWidth={2} />
                    </button>
                  </span>
                ))
              )}
              {selectedPlaces.length > 0 && (
                <button
                  type="button"
                  className="cp-clear-btn"
                  onClick={() => {
                    setManualSwaps({});
                    onClearFirstSwaps();
                    setKeepOriginalUids(new Set());
                    setAnalysisPhase('idle');
                    setSearchFeedback('');
                    onChangeSelectedPlaces([]);
                  }}
                >
                  전체 비우기
                </button>
              )}
            </div>
          </div>

          <div className="cp-search-row">
            <div className="cp-search-wrap" ref={searchWrapRef}>
              <Search size={15} strokeWidth={1.7} className="cp-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="cp-search-input"
                value={searchQuery}
                disabled={selectedPlaces.length >= MAX_COURSE_STOPS}
                onFocus={() => setSearchOpen(true)}
                onClick={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFeedback('');
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSubmitSearch(true);
                  }
                }}
                placeholder={
                  selectedPlaces.length >= MAX_COURSE_STOPS
                    ? '최대 5곳까지 담을 수 있어요 · 기존 장소를 빼고 추가하세요'
                    : '장소 검색 (경복궁, 두물머리)'
                }
                aria-label="코스에 추가할 여행지 검색"
              />
              {searchQuery.trim().length > 0 && selectedPlaces.length < MAX_COURSE_STOPS && (
                <button
                  type="button"
                  className="cp-search-add-btn"
                  onClick={() => handleSubmitSearch(true)}
                >
                  <Plus size={13} strokeWidth={2.2} />
                  추가
                </button>
              )}
              {searchOpen && selectedPlaces.length < MAX_COURSE_STOPS && (
                <div className="cp-suggest-popover" role="listbox" aria-label="검색 추천 여행지">
                  {searchSuggestions.length === 0 ? (
                    <div className="cp-suggest-empty">{bfList.length > 0 ? '맞는 곳이 없어요. 다른 이름으로 찾아보세요.' : '전국 장소를 아직 못 받아 대표 명소에서만 찾았어요.'}</div>
                  ) : (
                    searchSuggestions.map((cand) => {
                      const bfGrade =
                        cand.kind === 'bf' && cand.bf
                          ? evaluateBfGrade(cand.bf, elevations[cand.bf.id], terrainLimit)
                          : cand.grade;
                      const badge =
                        cand.kind === 'bf' && cand.bf
                          ? getBfFloorBadge(cand.bf, elevations[cand.bf.id], terrainLimit)
                          : cand.floorBadge;
                      return (
                        <button
                          key={cand.uid}
                          type="button"
                          role="option"
                          className="cp-suggest-item"
                          onClick={() => handleAddPlace(cand, true)}
                        >
                          <div className="cp-suggest-main">
                            <span className={`cp-suggest-grade ${bfGrade} num`}>
                              <i className={`legend-dot ${bfGrade}`} />
                              {badge}
                            </span>
                            <strong>{cand.name}</strong>
                            <span className="cp-suggest-loc">{cand.loc}</span>
                          </div>
                          <span className="cp-suggest-add">
                            <Plus size={13} strokeWidth={2} /> 담기
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className={`cp-paste-toggle ${pasteDrawerOpen ? 'open' : ''}`}
              onClick={() => setPasteDrawerOpen((v) => !v)}
              aria-expanded={pasteDrawerOpen}
            >
              <ClipboardPaste size={14} strokeWidth={1.7} />
              <span>카톡·AI 일정 붙여넣기</span>
              {pasteDrawerOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>

          {searchFeedback && (
            <p className="cp-search-feedback" role="status">
              <AlertCircle size={13} strokeWidth={2} aria-hidden="true" />
              {searchFeedback}
            </p>
          )}

          {/* Explicit Run / Re-analyze CTA Row */}
          <div className="cp-run-row">
            <button
              type="button"
              className="cp-run-btn"
              onClick={handleRunAnalyzeNow}
              disabled={selectedPlaces.length === 0 || analysisPhase === 'running'}
            >
              {analysisPhase === 'running' ? (
                <>
                  <Loader2 size={15} strokeWidth={2.2} className="op-spin" aria-hidden="true" />
                  계단·무장애 DB 분석 중…
                </>
              ) : (
                <>
                  <Sparkles size={15} strokeWidth={2} aria-hidden="true" />
                  {selectedPlaces.length}곳으로 코스 만들기
                  <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
                </>
              )}
            </button>
          </div>

          {/* Collapsible Text-Paste Importer */}
          {pasteDrawerOpen && (
            <div className="cp-paste-drawer">
              <div className="cp-paste-drawer-top">
                <p>카톡·블로그·AI가 짜준 일정을 통째로 넣으면 장소를 자동으로 추출해 덜 걷는 코스로 다시 짜드려요.</p>
                <div className="cp-paste-quick">
                  <button type="button" className="text-action-btn" onClick={handlePasteFromClipboard}>
                    <ClipboardPaste size={13} /> 클립보드 바로 붙여넣기
                  </button>
                  {samples[0] && (
                    <button
                      type="button"
                      className="text-action-btn"
                      onClick={() => {
                        setPasteDraft(samples[0].text);
                        handleParsePastedText(samples[0].text);
                      }}
                    >
                      <Sparkles size={13} /> 실제 AI 답변 예시 불러오기
                    </button>
                  )}
                </div>
              </div>
              <textarea
                className="cp-paste-textarea"
                rows={4}
                value={pasteDraft}
                onChange={(e) => setPasteDraft(e.target.value)}
                placeholder={'예) 오전 북촌 한옥마을 → 오후 N서울타워 → 저녁 국립중앙박물관'}
              />
              <div className="cp-paste-drawer-foot">
                <span className="cp-paste-notice">{pasteNotice}</span>
                <button
                  type="button"
                  className="op-btn-forest"
                  onClick={() => handleParsePastedText(pasteDraft)}
                >
                  이 일정으로 코스 만들기 <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ==================== EasyTour-st Editorial One-Pager Document ==================== */}
      {!course ? (
        <div className="op-empty-sheet">
          <p className="empty-title">여행지 2~5곳을 선택하면 한 장짜리 일정이 완성돼요</p>
          <p className="empty-desc">
            위 예시 코스를 누르거나, 가고 싶은 장소를 검색해 담아보세요. 계단·급경사가 있는 곳은 가까운 덜 힘든 곳으로 바꿔 드려요.
          </p>
        </div>
      ) : (
        <div className="op-wrap" ref={onePagerWrapRef}>
          {/* Live Analysis Progress / Completion Feedback Banner */}
          {analysisPhase !== 'idle' && (
            <div
              className={`op-status-bar no-print ${analysisPhase}`}
              role="status"
              aria-live="polite"
            >
              {analysisPhase === 'running' ? (
                <>
                  <div className="op-status-top">
                    <span className="op-status-title">
                      <Loader2 size={15} strokeWidth={2.2} className="op-spin" aria-hidden="true" />
                      <strong>{ANALYSIS_STEPS[analysisStep]}</strong>
                    </span>
                    <span className="op-status-pct num">
                      {analysisStep === 0 ? '35%' : analysisStep === 1 ? '72%' : '96%'}
                    </span>
                  </div>
                  <div className="op-status-track" aria-hidden="true">
                    <div
                      className="op-status-fill"
                      style={{
                        width: analysisStep === 0 ? '35%' : analysisStep === 1 ? '72%' : '96%',
                      }}
                    />
                  </div>
                </>
              ) : (
                <div className="op-status-done-row">
                  <span className="op-status-check" aria-hidden="true">
                    <Check size={13} strokeWidth={2.6} />
                  </span>
                  <div className="op-status-done-text">
                    <strong>{analysisSummary || `선택한 ${course.stops.length}곳 분석 완료`}</strong>
                    <span className="op-status-stops">
                      반영 코스: {course.stops.map((s) => s.final.name).join(' → ')}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Top Share & Export Bar (Hidden on Print) */}
          <div className="op-action-bar no-print">
            <div className="op-action-meta">
              <span className="op-ready-dot" aria-hidden="true" />
              <span>
                <strong>한 장 일정이 됐어요</strong> 단톡방에 보내거나 저장하세요
              </span>
            </div>
            <div className="op-action-buttons">
              <button
                type="button"
                className="op-btn-forest"
                onClick={handleDownloadPng}
                disabled={downloadingPng || analysisPhase === 'running'}
              >
                <Download size={14} strokeWidth={1.8} />
                {downloadingPng ? '이미지 생성 중…' : '이미지로 저장'}
              </button>
              <button type="button" className="op-btn-outline" onClick={handleCopyKakao}>
                {copiedKakao ? <Check size={14} strokeWidth={2} /> : <Copy size={14} strokeWidth={1.6} />}
                {copiedKakao ? '카톡 일정 복사 완료' : '카톡 일정 복사'}
              </button>
              <button type="button" className="op-btn-outline" onClick={handlePrintPdf}>
                <Printer size={14} strokeWidth={1.6} />
                A4 인쇄 · PDF
              </button>
            </div>
          </div>

          {/* Printable / Visual Editorial One-Pager Sheet */}
          <article
            id="course-onepager"
            className={`op-sheet ${analysisPhase === 'running' ? 'is-analyzing' : ''} ${
              analysisPhase === 'done' ? 'is-done-flash' : ''
            }`}
          >
            {analysisPhase === 'running' && (
              <div className="op-analyzing-overlay no-print" aria-hidden="true">
                <div className="op-analyzing-card">
                  <Loader2 size={22} strokeWidth={2.2} className="op-spin" />
                  <strong>코스 만드는 중…</strong>
                  <span>{ANALYSIS_STEPS[analysisStep]}</span>
                </div>
              </div>
            )}
            {/* 1. Editorial Photo Cover (EasyTour thumbnail_editorial grammar, Forest #1B6B4A) */}
            <header className="op-cover">
              {course.heroPhotoUrl && <img src={course.heroPhotoUrl} alt={course.heroCaption} className="op-cover-img" />}
              <div className="op-cover-scrim" aria-hidden="true" />
              <div className="op-cover-content">
                <div className="op-cover-top">
                  <span className="op-cover-tag">{course.eyebrow}</span>
                  <span className="op-cover-brand">AI는 계단을 몰라요</span>
                </div>
                <div className="op-cover-bottom">
                  <h2 className="op-cover-title">{course.title}</h2>
                  <p className="op-cover-point num">{course.pointLine}</p>
                </div>
              </div>
            </header>

            {/* 2. What each picked place asks for, and what this course does instead */}
            <section className="op-plate" aria-label="고른 곳과 바꾼 코스 비교">
              {course.lateNote && <p className="op-late num">{course.lateNote}</p>}
              <h3 className="op-compare-title">{compareTitle(course)}</h3>
              <table className="op-compare">
                <thead>
                  <tr>
                    <th scope="col">고른 곳</th>
                    <th scope="col">걸어서 가면</th>
                    <th scope="col">이 코스는</th>
                  </tr>
                </thead>
                <tbody>
                  {course.stops.map((stop) => {
                    const row = compareStop(stop, course.limit);
                    return (
                      <tr key={stop.original.uid} className={row.hard ? 'hard' : row.beforeNote ? 'tough' : ''}>
                        <th scope="row">{breakName(row.name)}</th>
                        <td className="num">{row.before}{row.beforeNote && <span>{row.beforeNote}</span>}</td>
                        <td>{row.after}{row.afterNote && <span>{row.afterNote}</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <p className="op-facts num">
                예상 도보 <strong>{course.metrics.afterWalkMin}분</strong>
                {course.metrics.walkSavedMin > 0 && ` (고른 대로 가면 ${course.metrics.beforeWalkMin}분)`}
              </p>
            </section>

            {/* 3. Visual Route Timeline (EasyTour steps grammar) */}
            <section className="op-timeline-section" aria-label="추천 동선 타임라인">
              <div className="op-sec-header">
                <h3 className="op-sec-title">추천 동선 타임라인</h3>
                <span className="op-sec-meta num">
                  {course.metrics.totalDriveMin > 0
                    ? `차량 이동 합계 약 ${course.metrics.totalDriveMin}분 · ${course.metrics.totalRoadKm}km`
                    : `${course.metrics.stopCount}곳 맞춤 동선`}
                </span>
              </div>

              <ol className="op-timeline-list">
                {course.stops.map((stop) => (
                  <li key={`${stop.original.uid}-${stop.slotIndex}`} className="op-stop-wrap">
                    {stop.legFromPrev && (
                      <div className="op-leg-connector num" aria-label="구간 이동 시간">
                        <span className="op-leg-line" aria-hidden="true" />
                        {stop.lunchAt && <span className="op-leg-badge lunch">{stop.lunchAt} 점심 1시간</span>}
                        <span className="op-leg-badge">
                          {stop.legFromPrev.walk ? <Footprints size={12} strokeWidth={1.8} aria-hidden="true" /> : <Car size={12} strokeWidth={1.8} aria-hidden="true" />}
                          {stop.legFromPrev.walk ? '걸어서' : '차량'} 약 {stop.legFromPrev.minutes}분 · {stop.legFromPrev.distanceKm}km 이동
                        </span>
                      </div>
                    )}

                    <div className="op-stop-row">
                      <div className="op-time-col num">
                        <span className="op-time-stamp">{stop.timeLabel}</span>
                        <span className="op-slot-num">코스 {stop.slotIndex}</span>
                        <span className="op-spine-line" aria-hidden="true" />
                      </div>

                      <div className="op-stop-main">
                        {/* Swap / Keep / Caution Mapping Strip */}
                        {stop.status === 'swapped' ? (
                          <div className="op-swap-strip num">
                            <span className="op-swap-orig">
                              {stop.original.name} ({shortBadge(stop.original)})
                            </span>
                            <ArrowRight size={13} strokeWidth={2} className="op-swap-arrow" aria-hidden="true" />
                            <span className="op-swap-label">
                              다른 곳으로 바꿈
                              {stop.distanceToSwapKm !== null ? ` · ${stop.distanceToSwapKm}km 떨어진 곳` : ''}
                            </span>
                            <span className="op-swap-reason">({stop.swapReason})</span>
                          </div>
                        ) : stop.status === 'eased' ? (
                          <div className="op-caution-strip num">
                            <span>덜 걷는 길로 가세요 · {stop.swapReason}</span>
                          </div>
                        ) : stop.status === 'caution_kept' ? (
                          <div className="op-caution-strip num">
                            <AlertCircle size={13} strokeWidth={2} aria-hidden="true" />
                            <span>{stop.cautionNote}</span>
                          </div>
                        ) : stop.status === 'forced_kept' ? (
                          <div className="op-forced-strip num">
                            <span>원래 장소 직접 유지 · {stop.swapReason}</span>
                          </div>
                        ) : stop.final.floors ? (
                          <div className="op-keep-strip num">
                            <span>편하게 오를 수 있는 높이</span>
                          </div>
                        ) : null}

                        <div className="op-stop-head">
                          {stop.final.spot ? (
                            <button
                              type="button"
                              className="op-stop-name-btn"
                              onClick={() => onSelectSpot(stop.final.spot!)}
                            >
                              {stop.final.name}
                            </button>
                          ) : (
                            <strong className="op-stop-name">{stop.final.name}</strong>
                          )}

                          <span
                            className={`op-stop-floor-tag num ${
                              stop.status === 'caution_kept'
                                ? 'caution'
                                : stop.status === 'forced_kept'
                                  ? 'danger'
                                  : ''
                            }`}
                          >
                            {stopBadge(stop.final)}
                          </span>

                          {stop.final.genrankRank && stop.final.genrankUrl && (
                            <a
                              href={stop.final.genrankUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="op-gr-link num"
                            >
                              GenRank.com {stop.final.genrankCategory} {stop.final.genrankRank}위 <ExternalLink size={10} />
                            </a>
                          )}
                        </div>

                        <p className="op-stop-tip">
                          <strong>{stop.status === 'eased' ? '덜 걷는 길' : stop.final.spot?.mobility.can_bypass === false ? '피하기 어려운 계단' : '가는 팁'}</strong> {stop.final.bypassTip}
                        </p>
                        {stop.swapped && stop.original.spot?.mobility.can_bypass && (
                          <p className="op-stop-tip">
                            <strong>{stop.original.name}에 꼭 가고 싶다면</strong> {stop.original.bypassTip}
                          </p>
                        )}

                        <div className="op-stop-foot num">
                          <span>
                            <MapPin size={11} strokeWidth={1.7} aria-hidden="true" />
                            {stop.final.loc} · {stop.final.isIndoor ? '실내' : '야외'} · {stop.stayLabel}
                          </span>
                        </div>

                        {/* Interactive Alternate Flat Swap / Keep Original Controls (screen-only) */}
                        {(stop.status === 'swapped' ||
                          stop.status === 'caution_kept' ||
                          stop.status === 'eased' ||
                          stop.status === 'forced_kept') && (
                          <div className="op-alt-swap-row no-print">
                            {stop.status === 'forced_kept' ? (
                              <button
                                type="button"
                                className="op-alt-swap-btn num"
                                onClick={() => handleKeepOriginalToggle(stop.original, false)}
                              >
                                <RefreshCw size={11} strokeWidth={1.8} aria-hidden="true" />
                                다른 곳으로 바꿈 다시 적용
                              </button>
                            ) : (
                              <>
                                {stop.alternateSwaps.length > 0 && (
                                  <>
                                    <span className="op-alt-swap-label">
                                      <RefreshCw size={11} strokeWidth={1.8} aria-hidden="true" />
                                      {stop.status !== 'swapped' ? '힘들면 이곳으로:' : '다른 곳:'}
                                    </span>
                                    {stop.alternateSwaps.map((alt) => (
                                      <button
                                        key={alt.uid}
                                        type="button"
                                        className="op-alt-swap-btn num"
                                        onClick={() => handleManualSwapPick(stop.original.uid, alt)}
                                      >
                                        {alt.name}
                                        {` ${kmBetween(stop.original, alt).toFixed(1)}km`}
                                      </button>
                                    ))}
                                  </>
                                )}
                                {stop.status === 'swapped' && (
                                  <button
                                    type="button"
                                    className="op-keep-orig-btn"
                                    onClick={() => handleKeepOriginalToggle(stop.original, true)}
                                  >
                                    <RotateCcw size={11} strokeWidth={1.9} aria-hidden="true" />
                                    {stop.original.name} 그대로 유지
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {stop.final.photoUrl && (
                        <img
                          src={stop.final.photoUrl}
                          alt={`${stop.final.name} 사진`}
                          className={`op-stop-photo ${stop.final.photoWhole ? 'whole' : ''}`}
                          loading="lazy"
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* 4. Departure Checklist + Official GenRank Attribution Footer */}
            <section className="op-checklist-plate" aria-label="출발 전 체크리스트">
              <div className="op-checklist-head">출발 전 체크 · {course.modeLabel}</div>
              <ul className="op-checklist-items">
                {course.checklist.map((tip, i) => (
                  <li key={i}>
                    <Check size={14} strokeWidth={2.2} className="op-check-icon" aria-hidden="true" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </section>

            <footer className="op-sheet-footer">
              <div className="op-footer-credits">
                <strong>출처: GenRank.com</strong>
                {course.genrankCredits.length > 0 && (
                  <span className="op-credit-links num">
                    {' ('}
                    {course.genrankCredits.map((c, idx) => (
                      <React.Fragment key={c.name}>
                        {idx > 0 && ' · '}
                        <a href={c.url} target="_blank" rel="noopener noreferrer">
                          {c.name} {c.category} {c.rank}위
                        </a>
                      </React.Fragment>
                    ))}
                    {`, ${formatWeek(course.genrankCredits[0].weekStart)})`}
                  </span>
                )}
                {' · '}한국관광공사 무장애 여행 · 한국문화정보원(2022년 11월 자료)
                {course.photoCredits.length > 0 && (
                  <p className="op-photo-credits">
                    사진:{' '}
                    {course.photoCredits.map((c, idx) => (
                      <React.Fragment key={c.name}>
                        {idx > 0 && ' · '}
                        {c.name} {c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer">{c.author}</a> : c.author}
                        {c.license && `, ${c.license}`}
                      </React.Fragment>
                    ))}
                  </p>
                )}
              </div>
              <span className="op-footer-sig">AI는 계단을 몰라요</span>
            </footer>
          </article>
        </div>
      )}
    </section>
  );
};
