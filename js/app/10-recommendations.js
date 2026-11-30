let recommendationIndex;
const recommendationClassOrder = ["A","S1","B","S2","C","D","R","X"];

function recommendationDiscipline(value) {
  const category = tuneCategory(value);
  return category === "Race" || category === "Unknown" ? "" : category;
}

function recommendationClass(value) {
  return String(value || "").toUpperCase().trim().match(/^(S[12]|[DABCXR])(?=\b|[0-9])/)?.[0];
}

function recommendationCode(value) {
  const code = String(value ?? "").replace(/[\s-]/g,"");
  return /^\d{9}$/.test(code) ? code : "";
}

function getRecommendationIndex() {
  if (recommendationIndex) return recommendationIndex;
  const tunesByCode = new Map();
  const candidates = [];
  for (const [name,tunes] of Object.entries(tuneData.tunes)) {
    const key = tuneCarKey(name);
    const car = carRoster.get(key);
    if (!car) continue;
    for (const tune of tunes) {
      const code = recommendationCode(tune.code);
      if (!code) continue;
      tunesByCode.set(key + "|" + code,tune);
      const className = recommendationClass(tune.class);
      const discipline = recommendationDiscipline(tune.discipline);
      const sources = tune.sources?.filter(index => /^https:\/\//i.test(tuneData.sources[index]?.url || "")) || [];
      if (className && discipline && sources.length && hasTuneEvidence(tune) && (tune.details || tune.drive || tune.tire)) {
        candidates.push({car,key,className,discipline,tune:{...tune,code,sources}, evidence:null});
      }
    }
  }
  for (const record of recommendationRecords) {
    const key = tuneCarKey(String(record.car || ""));
    const car = carRoster.get(key);
    const code = recommendationCode(record.code);
    const className = recommendationClass(record.class);
    const discipline = recommendationDiscipline(record.discipline);
    if (!car || !code || !className || !discipline || !/^https:\/\//i.test(record.sourceUrl || "")) continue;
    const known = tunesByCode.get(key + "|" + code);
    if (!Object.hasOwn(tuneEvidenceRanks,record.evidenceLevel) && !(known && hasTuneEvidence(known))) continue;
    const tune = {
      ...known,
      code,
      class:className,
      discipline,
      pi:record.pi ?? known?.pi,
      tuner:record.tuner || record.creator || known?.tuner,
      drive:record.drive || known?.drive,
      tire:record.tire || known?.tire,
      details:record.details || known?.details || "",
      detailsEn:record.detailsEn || known?.detailsEn || "",
      sources:known?.sources || []
    };
    const entry = {car,key,className,discipline,tune,evidence:record};
    candidates.push(entry);
    if (record.rivals && discipline !== "Rivals") candidates.push({...entry,discipline:"Rivals"});
  }
  recommendationIndex = candidates;
  return recommendationIndex;
}

function recommendationRank(record) {
  const rank = Number(record?.rank);
  return Number.isInteger(rank) && rank > 0 ? rank : Number.MAX_SAFE_INTEGER;
}

function recommendationTire(value) {
  const variants = {"Off-road":"Offroad",Slicks:"Slick","Snow Tires":"Snow"};
  if (value === "Soft Slicks") return t("软质光头胎","Soft slicks");
  return variants[value] || value;
}

function compareRecommendations(a,b) {
  const checked = Number(Boolean(b.evidence)) - Number(Boolean(a.evidence));
  if (checked) return checked;
  if (a.evidence && b.evidence) {
    const evidenceRank = {ranked:3,tested:2,reviewed:1,published:0};
    const byEvidence = (evidenceRank[b.evidence.evidenceLevel] || 0) - (evidenceRank[a.evidence.evidenceLevel] || 0);
    if (byEvidence) return byEvidence;
    const byCreator = Number(b.evidence.sourceKind === "creator") - Number(a.evidence.sourceKind === "creator");
    if (byCreator) return byCreator;
    if (a.evidence.sourceAuthor && a.evidence.sourceAuthor === b.evidence.sourceAuthor) {
      const creatorTier = {Meta:4,"Near Meta":3,"Very Strong":2,Strong:1};
      const byTier = (creatorTier[b.evidence.tier] || 0) - (creatorTier[a.evidence.tier] || 0);
      if (byTier) return byTier;
    }
    const byScore = (b.evidence.score ?? 0) - (a.evidence.score ?? 0);
    if (byScore) return byScore;
    if (a.evidence.sourceUrl === b.evidence.sourceUrl) {
      const byRank = recommendationRank(a.evidence) - recommendationRank(b.evidence);
      if (byRank) return byRank;
    }
  }
  const buildFields = tune => Number(Boolean(tune.drive)) + Number(Boolean(tune.tire)) + Number(Boolean(tune.details));
  if (!a.evidence) {
    const byDetails = buildFields(b.tune) - buildFields(a.tune) || (b.tune.mentions || 0) - (a.tune.mentions || 0);
    if (byDetails) return byDetails;
  }
  return compareCars(a.car,b.car);
}

function recommendationGroupLabel(group) {
  const discipline = tuneCategoryLabel(group.discipline);
  return t(group.className + " 级","Class " + group.className) + " · " + discipline;
}

function recommendationCard(record,others) {
  const card = node("div","rec-card card");
  if (record.car.image) card.append(carPicture(record.car,null));
  const body = node("div","rec-body");
  const evidence = record.evidence;
  const evidenceLabels = {
    ranked:t("有榜单成绩","Leaderboard result"),
    tested:t("来源有实测","Source-tested"),
    reviewed:t("竞速推荐","Racing recommendation")
  };
  const status = evidenceLabels[evidence?.evidenceLevel];
  body.append(node("p",status ? "rec-status rec-checked" : "rec-status",
    status || t("公开调教方案","Published tune")));
  const heading = node("h3","rec-car-name");
  heading.append(vehicleButton(record.car,null,displayCarName(record.car)));
  body.append(heading);
  const sources = [];
  if (evidence) {
    const detail = t(evidence.evidenceZh || evidence.evidenceEn, evidence.evidenceEn || evidence.evidenceZh);
    const rank = recommendationRank(evidence);
    if (rank !== Number.MAX_SAFE_INTEGER) {
      sources.push(node("p","rec-evidence",t("来源名次 #" + rank,"Source placement #" + rank)));
    } else if (evidence.tier) {
      sources.push(node("p","rec-evidence",t("来源评级 " + evidence.tier,"Source tier " + evidence.tier)));
    }
    if (detail) sources.push(node("p","rec-evidence",detail));
    const website = new URL(evidence.sourceUrl).hostname.replace(/^www\./,"");
    if (evidence.originalUrl?.startsWith("https://")) sources.push(link(evidence.originalUrl,evidence.originalName,"rec-source"));
    const label = evidence.sourceName || t("来源 · " + website,"Source · " + website);
    sources.push(link(evidence.sourceUrl,label,"rec-source"));
    if (/^https:\/\//.test(evidence.dataSourceUrl || "") && evidence.dataSourceUrl !== evidence.sourceUrl) {
      sources.push(link(evidence.dataSourceUrl,t("原作者调教表","Creator's tuning sheet"),"rec-source"));
    }
  }
  const tune = tuneCard({
    ...record.tune,
    tire:recommendationTire(record.tune.tire)
  },false,sources);
  if (others?.length) tune.append(recommendationMoreSources(record,others));
  body.append(tune);
  card.append(body);
  return card;
}

// Who stands behind a source: the publisher, or the tuner when the page names no publisher.
function recommendationAuthor(evidence) {
  const name = evidence.sourceAuthor || evidence.tuner || evidence.creator || new URL(evidence.sourceUrl).hostname;
  return String(name).trim().toLowerCase();
}

// Other published sources of the same car and code. They stay on the one card; a repost by the same
// author on another platform adds a link but not another recommendation.
function recommendationMoreSources(record,others) {
  const details = node("details","source-links rec-more-sources");
  details.append(node("summary","",t("更多来源 · " + others.length,"More sources · " + others.length)));
  const authors = new Set([record.evidence,...others].map(recommendationAuthor)).size;
  details.append(node("p","rec-evidence",authors === 1
    ? t("同一调教码的其他出处，都来自同一作者，只算一次推荐。","Other posts of this code, all by the same author. They count as one recommendation.")
    : t(`同一调教码共有 ${authors} 位作者推荐，同一作者的转载只算一次。`,`${authors} authors recommend this code. Reposts by the same author count once.`)));
  const seen = new Set([record.evidence.sourceUrl,record.evidence.originalUrl,record.evidence.dataSourceUrl].filter(Boolean));
  for (const evidence of others) {
    const website = new URL(evidence.sourceUrl).hostname.replace(/^www\./,"");
    for (const [url,label] of [
      [evidence.sourceUrl,evidence.sourceName || t("来源 · " + website,"Source · " + website)],
      [evidence.originalUrl,evidence.originalName],
      [evidence.dataSourceUrl,t("原作者调教表","Creator's tuning sheet")]
    ]) {
      if (!/^https:\/\//.test(url || "") || seen.has(url)) continue;
      seen.add(url);
      details.append(link(url,label || url,"rec-source"));
    }
  }
  return details;
}

function renderRecommendations() {
  const groups = new Map();
  const terms = searchTerms();
  const byClass = tuneClass.value;
  const byDiscipline = tuneDiscipline.value;
  for (const record of getRecommendationIndex()) {
    if (byClass && record.className !== byClass || byDiscipline && record.discipline !== byDiscipline) continue;
    if (!matchesFacets(record.car,false)) continue;
    const tune = record.tune;
    const topic = tuneCategoryLabel(record.discipline);
    const keywords = [record.className, record.discipline, topic, localized(topic), tune.code, tune.tuner, tune.details, tune.detailsEn,
      localized(tune.details), record.evidence?.evidenceZh, record.evidence?.evidenceEn].filter(Boolean).join(" ");
    if (terms.length && !matchesText(record.car,terms,keywords)) continue;
    const key = record.className + "|" + record.discipline;
    if (!groups.has(key)) groups.set(key,{className:record.className,discipline:record.discipline,records:[]});
    groups.get(key).records.push(record);
  }
  const moreSources = new Map();
  const ordered = [...groups.values()].map(group => {
    const shownByCar = new Map();
    group.records = group.records.sort(compareRecommendations).filter(record => {
      const shown = shownByCar.get(record.key);
      if (!shown) {
        shownByCar.set(record.key,record);
        return true;
      }
      // Same car and same code from another source: listed under the shown card's "More sources".
      if (shown.evidence && record.evidence && shown.tune.code === record.tune.code &&
          record.evidence.sourceUrl !== shown.evidence.sourceUrl) {
        if (!moreSources.has(shown)) moreSources.set(shown,[]);
        const list = moreSources.get(shown);
        if (!list.some(other => other.sourceUrl === record.evidence.sourceUrl)) list.push(record.evidence);
      }
      return false;
    });
    group.hasEvidence = group.records.some(record => record.evidence && record.evidence.evidenceLevel !== "published");
    if (!terms.length) {
      const curated = group.records.filter(record => record.evidence);
      group.records = curated.length >= 3 ? curated : group.records.slice(0,curated.length ? 3 : 6);
    }
    if (resultSort.value) group.records.sort((a,b) => compareCars(a.car,b.car));
    return group;
  }).sort((a,b) =>
    Number(b.hasEvidence) - Number(a.hasEvidence) ||
    recommendationClassOrder.indexOf(a.className) - recommendationClassOrder.indexOf(b.className) ||
    a.discipline.localeCompare(b.discipline));

  const totalCars = new Set(ordered.flatMap(group => group.records.map(record => record.key))).size;
  const vehicleCount = t(totalCars + " 款车", totalCars + (totalCars === 1 ? " car" : " cars"));
  $("#result-count").textContent = ordered.length < 2 ? vehicleCount :
    t(`${ordered.length} 个等级与项目组合`,`${ordered.length} class and event combinations`) + " · " + vehicleCount;
  if (!ordered.length) {
    results.append(node("p","empty",t(
      "当前来源中没有符合筛选条件且可核对的方案。可以调整等级、用途或搜索词。",
      "The current sources have no documented builds matching these filters. Try another class, discipline or search term.")));
    return;
  }

  if (!byClass && !byDiscipline && !terms.length) {
    const shortcuts = node("div","rec-shortcuts");
    shortcuts.setAttribute("aria-label",t("常见比赛组合","Common class and event combinations"));
    for (const [className,discipline] of [["A","Road"],["A","Dirt"],["B","Road"],["B","Dirt"],["S1","Road"],["S1","Drift"]]) {
      const group = groups.get(className + "|" + discipline);
      if (!group) continue;
      const button = node("button","small-action",recommendationGroupLabel(group));
      button.type = "button";
      button.addEventListener("click",() => {
        tuneClass.value = className;
        tuneDiscipline.value = discipline;
        tuneDiscipline.dispatchEvent(new Event("change",{bubbles:true}));
      });
      shortcuts.append(button);
    }
    if (shortcuts.children.length) results.append(shortcuts);
  }

  const sections = node("div","rec-sections");
  const moreGroups = node("button","small-action rec-more",t("显示更多项目","Show more events"));
  moreGroups.type = "button";
  results.append(sections,moreGroups);
  let shown = 0;
  function appendGroups() {
    for (const group of ordered.slice(shown,shown + 6)) {
      const section = node("section","rec-group");
      section.append(node("h2","rec-group-heading",recommendationGroupLabel(group)));
      if (!group.hasEvidence) {
        section.append(node("p","rec-group-note",t(
          "这一组合目前有公开调教方案，竞赛证据尚待补充。",
          "Published tunes are available for this combination. Competitive evidence is still pending.")));
      }
      const grid = node("div","cards rec-grid");
      const initial = byClass && byDiscipline ? 6 : 3;
      for (const record of group.records.slice(0,initial)) grid.append(recommendationCard(record,moreSources.get(record)));
      section.append(grid);
      if (group.records.length > initial) {
        const more = node("button","small-action rec-more",t("显示更多车辆","Show more cars"));
        more.type = "button";
        let cursor = initial;
        more.addEventListener("click",() => {
          for (const record of group.records.slice(cursor,cursor + 6)) grid.append(recommendationCard(record,moreSources.get(record)));
          cursor += 6;
          more.hidden = cursor >= group.records.length;
        });
        section.append(more);
      }
      sections.append(section);
    }
    shown += 6;
    moreGroups.hidden = shown >= ordered.length;
  }
  moreGroups.addEventListener("click",appendGroups);
  appendGroups();
}
