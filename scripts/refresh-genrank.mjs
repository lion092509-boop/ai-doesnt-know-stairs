/**
 * Weekly GenRank API v2 snapshot refresher.
 * - Calls GET /api/v2/runs?language=ko, /categories/{key}/rankings, /categories/{key}/questions,
 *   /questions/{slug}/results, and /entities/search + /entities/{id}/overview when needed
 * - Includes rate-limit pacing & HTTP 429 retry backoff
 * - Stamps every rank with the week it was measured in, so a rank that could not be refreshed keeps its old week
 * - Uses official GenRank web deep links (/ko-kr/c/..., /ko-kr/e/..., /ko-kr/q/...)
 * - Exits cleanly when GENRANK_API_KEY is absent (keyless static build safe)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../src/data');
const SPOTS_PATH = path.join(DATA_DIR, 'spots.json');
const AUDIT_PATH = path.join(DATA_DIR, 'audit.json');
const BF_PATH = path.join(DATA_DIR, 'bfPlaces.json');
const PICKS_PATH = path.join(DATA_DIR, 'aiPicks.json');
const AREA_PATH = path.join(DATA_DIR, 'areaPlaces.json');

const API_KEY = process.env.GENRANK_API_KEY;
if (!API_KEY) {
  console.log('[refresh-genrank] GENRANK_API_KEY not set. Keeping existing static snapshot.');
  process.exit(0);
}

const CATS = [
  ['places-travel-attractions', '관광 명소'],
  ['places-cultural', '박물관·미술관·문화'],
  ['places-travel-unesco', '유네스코 세계유산'],
  ['places-travel-parks', '국립공원·자연'],
];

const KEYWORDS = ['계단', '경사', '언덕', '오르막', '휠체어', '유모차', '무장애', '엘리베이터', '경사로', '단차', '보행', '거동'];
const PARENT_KEYWORDS = ['부모님', '어르신', '효도', '노약자', '가족', '아이', '시니어'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function stripMd(text) {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, '')
    .replace(/\|\s*[-:]+\s*(?:\|\s*[-:]+\s*)+\|?/g, ' ')
    .replace(/\s*\|\s*/g, ' · ')
    .replace(/#{1,6}\s*/g, '')
    .replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1')
    .replace(/_{1,3}([^_]+)_{1,3}/g, '$1')
    .replace(/(?:^|\s)\*\s+/g, ' ')
    .replace(/---+/g, ' ')
    .replace(/[\u{1F1E0}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, '')
    .replace(/(?:\s*·\s*){2,}/g, ' · ')
    .replace(/\s+/g, ' ')
    .replace(/^[ ·]+|[ ·]+$/g, '');
}

async function getJson(apiPath) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const res = await fetch(`https://www.genrank.com${apiPath}`, {
      headers: { Authorization: `Bearer ${API_KEY}`, 'User-Agent': 'ai-doesnt-know-stairs/1.2' },
    });
    if (res.status === 429) {
      const retrySec = Number(res.headers.get('retry-after') || 22);
      console.warn(`[refresh-genrank] 429 rate-limit on ${apiPath}, waiting ${retrySec}s...`);
      await sleep(retrySec * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`GenRank ${apiPath} -> HTTP ${res.status}`);
    await sleep(2100);
    return res.json();
  }
  throw new Error(`GenRank ${apiPath} failed after retries`);
}

/** Current rank of an entity outside the top 100 lists. Null when GenRank has none in our categories. */
async function fetchEntityRank(slug) {
  try {
    const data = await getJson(`/api/v2/entities/${encodeURIComponent(slug)}/overview?language=ko`);
    const labels = new Map(CATS);
    const best = (data.categories || [])
      .filter((c) => labels.has(c.key) && c.rank)
      .sort((a, b) => (b.score || 0) - (a.score || 0))[0];
    if (!best) return null;
    return {
      category: best.key,
      category_label: labels.get(best.key),
      category_rank: best.rank,
      score: Number(Number(best.score || 0).toFixed(2)),
    };
  } catch (err) {
    console.warn(`[refresh-genrank] ${slug} overview skipped:`, err.message);
    return null;
  }
}

async function main() {
  const spots = JSON.parse(fs.readFileSync(SPOTS_PATH, 'utf-8'));
  const existingAudit = JSON.parse(fs.readFileSync(AUDIT_PATH, 'utf-8'));

  let weekStart = '';
  let methodologyVersion = existingAudit.methodology_version || '7.2';
  try {
    const runs = await getJson('/api/v2/runs?language=ko');
    if (runs.runs && runs.runs[0]) {
      weekStart = runs.runs[0].week_start || '';
      methodologyVersion = runs.runs[0].methodology_version || methodologyVersion;
    }
  } catch (err) {
    console.warn('[refresh-genrank] /runs check warning:', err.message);
  }

  const brandMap = new Map();
  for (const [catKey, catLabel] of CATS) {
    const data = await getJson(`/api/v2/categories/${catKey}/rankings?language=ko&limit=100`);
    if (!weekStart && data.week_start) weekStart = data.week_start;
    for (const item of data.rankings || []) {
      const prev = brandMap.get(item.name);
      if (!prev || Number(item.score) > prev.score) {
        brandMap.set(item.name, {
          name: item.name,
          slug: item.slug,
          category: catKey,
          category_label: catLabel,
          category_rank: item.rank,
          previous_rank: item.previous_rank ?? null,
          score: Number(Number(item.score || 0).toFixed(2)),
          in_top_rankings: true,
          url: `https://www.genrank.com/ko-kr/e/${encodeURIComponent(item.slug)}`,
          category_url: `https://www.genrank.com/ko-kr/c/${catKey}`,
        });
      }
    }
  }

  const categories = [];
  const familyEvidence = [];
  const entityModels = new Map();
  let totalResponses = 0;
  let totalMentions = 0;
  let totalCitations = 0;
  let vkCitations = 0;

  for (const [catKey, catLabel] of CATS) {
    const qData = await getJson(`/api/v2/categories/${catKey}/questions?language=ko`);
    let cResp = 0;
    let cMent = 0;
    for (const q of qData.questions || []) {
      const rData = await getJson(`/api/v2/questions/${q.slug}/results?language=ko`);
      const modelLookup = new Map((rData.models || []).map((m) => [m.model_id, m.name || m.model_id]));
      for (const r of rData.responses || []) {
        const txt = (r.response_text || '').trim();
        if (!txt) continue;
        const mName = modelLookup.get(r.model_id) || r.model_name || r.model_id || 'AI';
        cResp += 1;
        totalResponses += 1;

        for (const cit of r.citations || []) {
          totalCitations += 1;
          const u = `${cit.url || ''} ${cit.domain || ''}`;
          if (u.includes('access.visitkorea.or.kr')) vkCitations += 1;
        }
        for (const ent of r.entities || []) {
          if (ent.name) {
            if (!entityModels.has(ent.name)) entityModels.set(ent.name, new Set());
            entityModels.get(ent.name).add(mName);
          }
        }

        const hitKw = KEYWORDS.filter((k) => txt.includes(k));
        if (hitKw.length > 0) {
          cMent += 1;
          totalMentions += 1;
        }
        if (q.slug === 'attractions-families-ko') {
          const clean = stripMd(txt);
          familyEvidence.push({
            question_slug: q.slug,
            question_text: q.text || '가족이 가기 좋은 명소는?',
            model: mName,
            mentioned_parent_terms: PARENT_KEYWORDS.filter((k) => txt.includes(k)),
            mentioned_mobility_terms: hitKw,
            excerpt: clean.length > 230 ? `${clean.slice(0, 230)}…` : clean,
            genrank_question_url: `https://www.genrank.com/ko-kr/q/${q.slug}`,
          });
        }
      }
    }
    categories.push({
      category: catKey,
      label: catLabel,
      responses: cResp,
      mobility_mentions: cMent,
      mention_rate: cResp ? Number(((cMent / cResp) * 100).toFixed(1)) : 0,
      url: `https://www.genrank.com/ko-kr/c/${catKey}`,
    });
  }

  for (const spot of spots) {
    const gr = brandMap.get(spot.genrank_name) || brandMap.get(spot.name);
    const recSet = new Set(spot.genrank.recommended_models || []);
    for (const [enm, mset] of entityModels.entries()) {
      if (enm === spot.name || enm.includes(spot.name) || spot.name.includes(enm)) {
        for (const m of mset) recSet.add(m);
      }
    }
    if (gr) {
      spot.genrank = {
        ...spot.genrank,
        score: gr.score,
        category: gr.category,
        category_label: gr.category_label,
        category_rank: gr.category_rank,
        previous_rank: gr.previous_rank,
        in_top_rankings: gr.in_top_rankings,
        recommended_models: [...recSet].sort(),
        url: gr.url,
        category_url: gr.category_url,
        week_start: weekStart || spot.genrank.week_start,
      };
    } else {
      spot.genrank.recommended_models = [...recSet].sort();
      const slug = decodeURIComponent(spot.genrank.url.split('/e/')[1]);
      const rank = await fetchEntityRank(slug);
      if (rank && weekStart) {
        Object.assign(spot.genrank, rank, {
          previous_rank: null,
          in_top_rankings: false,
          category_url: `https://www.genrank.com/ko-kr/c/${rank.category}`,
          week_start: weekStart,
        });
      }
    }
  }

  spots.sort((a, b) => b.genrank.score - a.genrank.score);
  spots.forEach((s, i) => {
    s.ai_rank = i + 1;
  });

  // Ranks shown on the nationwide barrier-free places.
  const bf = JSON.parse(fs.readFileSync(BF_PATH, 'utf-8'));
  if (weekStart && weekStart !== bf.genrank_week) {
    const bySlug = new Map([...brandMap.values()].map((b) => [b.slug, b]));
    for (const row of bf.items) {
      const rank = row[7];
      if (!rank) continue;
      const slug = rank[2];
      if (!bySlug.has(slug)) bySlug.set(slug, await fetchEntityRank(slug));
      const now = bySlug.get(slug);
      row[7] = now
        ? [now.category_rank, now.score, slug, now.category_label]
        : [...rank.slice(0, 4), rank[4] || bf.genrank_week];
    }
    bf.genrank_week = weekStart;
    fs.writeFileSync(BF_PATH, JSON.stringify(bf), 'utf-8');

    // 첫 화면은 이 두 파일의 순위와 주를 보여 준다.
    const areas = JSON.parse(fs.readFileSync(AREA_PATH, 'utf-8'));
    const ranked = new Map(bf.items.filter((row) => row[7]).map((row) => [`${row[0]}|${row[4]}`, row[7]]));
    for (const place of Object.values(areas).flat()) {
      const rank = ranked.get(`${place.name}|${place.lat}`);
      if (rank) place.rank = [rank[3], rank[0]];
    }
    fs.writeFileSync(AREA_PATH, JSON.stringify(areas, null, 1) + '\n', 'utf-8');
    const picks = JSON.parse(fs.readFileSync(PICKS_PATH, 'utf-8'));
    picks.week = weekStart;
    fs.writeFileSync(PICKS_PATH, JSON.stringify(picks, null, 1) + '\n', 'utf-8');
  }

  const nowKst = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  const audit = {
    ...existingAudit,
    generated_at: `${nowKst} KST`,
    week_start: weekStart || existingAudit.week_start,
    methodology_version: methodologyVersion,
    total_responses: totalResponses,
    total_mobility_mentions: totalMentions,
    mention_rate: totalResponses ? Number(((totalMentions / totalResponses) * 100).toFixed(1)) : 0,
    total_citations: totalCitations,
    visitkorea_access_citations: vkCitations,
    visitkorea_citation_rate: totalCitations ? Number(((vkCitations / totalCitations) * 100).toFixed(1)) : 0,
    categories,
    family_question_evidence: familyEvidence,
    sources: {
      genrank: 'https://www.genrank.com/ko-kr/c/places-travel-attractions',
      visitkorea: 'https://access.visitkorea.or.kr/',
    },
  };

  fs.writeFileSync(SPOTS_PATH, JSON.stringify(spots, null, 2) + '\n', 'utf-8');
  fs.writeFileSync(AUDIT_PATH, JSON.stringify(audit, null, 2) + '\n', 'utf-8');
  console.log(`[refresh-genrank] Updated ${spots.length} spots & ${totalResponses} AI responses (week ${weekStart}).`);
}

main().catch((err) => {
  console.error('[refresh-genrank] Error:', err.message);
  process.exit(1);
});
