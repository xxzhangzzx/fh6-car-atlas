/* Track rankings / 赛道榜
 * renderTrackRankings(host, data, api)
 *   host  empty DOM node to render into (it is cleared on each call)
 *   data  {asOf, tracks:[{id,name,zh,discipline,format}],
 *          boards:[{trackId,class,source,capturedAt,rows:[{rank,car,driver,timeMs,pi?,code?,evidence?,gearbox?}]}],
 *          runs:[{trackId,class,car,driver,timeMs,code,source,pi?,note?,noteEn?}]}
 *   api   {t(zh,en), carName(enName), copy(code,button), carImage(enName) -> url | ""}
 * Only one track and one class are drawn at a time: up to 3 different cars from the leaderboards, then up to 3 community runs with share codes.
 * Calling it again (for example after a language change) keeps the chosen track, class, filters and search.
 */
(function () {
  "use strict";

  const CLASSES = ["D","C","B","A","S1","S2","R","X"];
  const DISCIPLINES = {
    Road:["公路竞速赛","Road racing"],Street:["街头竞速赛","Street racing"],Dirt:["泥地竞速赛","Dirt racing"],
    CrossCountry:["越野竞速赛","Cross country"],Drag:["直线竞速赛","Drag racing"],DragMeet:["直线加速聚会","Drag meet"],Touge:["山道赛","Touge"],TimeAttack:["计时赛","Time attack"]
  };
  // Evidence links on rows and runs. Only "verified" is a second, independent record of the same run.
  const LINK_KINDS = {
    recap:["车手复盘","Driver commentary","作者说明了干净圈成绩，视频示范为另一圈。","The driver discusses the clean result and demonstrates a different lap."],
    timing:["原片用时吻合","Video time matches","赛道、等级、车手和用时吻合，原片车型待核实。","Track, class, driver and time match. The car has not been independently confirmed."],
    seconds:["原帖核至整秒","Post matches to the second","赛道、等级、车型、车手和整秒用时吻合。毫秒取自成绩榜。","Track, class, car, driver and whole seconds match. Milliseconds come from the leaderboard."],
    capture:["成绩截图","Result screenshot","原帖的游戏成绩截图","In-game result shown in the original post"],
    pick:["选车表也推荐","Also a track pick","独立选车表在同赛道、同等级推荐这款车。只核对选车。","The independent selection sheet also recommends this car on this track in this class."],
    verified:["独立核对","Independent match","另一来源独立记录到同一场次的车手、车款和时间","Another source independently records the same run: driver, car and time"],
    video:["车手录像","Driver video","该车手的录像，不算第二个独立记录","The driver's own video; not a second independent record"],
    tune:["用码出处","Tune source","车手或调校师发布该用码的原始页面。","Original page where the driver or tuner published the share code."],
    sheet:["同作者证据页","Same author's page","同一作者或车手发布的另一证据页，不算独立记录","Another page by the same author or driver; not an independent record"]
  };
  const FORMATS = {Circuit:["环道","Circuit"],Sprint:["短程","Sprint"],Drag:["直线","Drag"],TimeAttack:["计时","Time attack"]};
  const DATA_FILTERS = [["all","全部组合","All combinations"],["records","有榜单成绩","With leaderboard times"],["codes","有实测用码","With tested share codes"],["verified","成绩已交叉核对","Cross-checked times"],["empty","暂无成绩","No times yet"]];
  // Kept between calls so a re-render (language switch) lands on the same view.
  const memory = {track:null,cls:null,lastTrack:null,query:"",discipline:"",classFilter:"",dataFilter:"all",pickerOpen:false};

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function fold(value) {
    return String(value || "").normalize("NFKC").toLowerCase().replace(/[\s\-_.·'’"()（）]/g,"");
  }

  function isUrl(value) {
    return typeof value === "string" && /^https:\/\//i.test(value);
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./,""); } catch { return url; }
  }

  // Digits after the second, as recorded by the source (0-3). A source with one decimal is never shown as milliseconds.
  function precisionOf(item) {
    const value = Number(item?.timePrecision);
    return Number.isInteger(value) && value >= 0 && value <= 3 ? value : 3;
  }

  // 83456 -> {main:"1:23", ms:".456"}; with precision 1 -> {main:"1:23", ms:".5"}
  function timeParts(ms, precision = 3) {
    if (!Number.isFinite(ms) || ms < 0) return null;
    const unit = 10 ** (3 - precision);
    const total = Math.round(ms / unit) * unit;
    const minutes = Math.floor(total / 60000);
    const seconds = Math.floor(total % 60000 / 1000);
    const rest = precision ? "." + String(Math.round(total % 1000 / unit)).padStart(precision,"0") : "";
    return {main:minutes ? minutes + ":" + String(seconds).padStart(2,"0") : String(seconds),ms:rest};
  }

  function timeText(ms, precision = 3) {
    const parts = timeParts(ms,precision);
    return parts ? parts.main + parts.ms : "—";
  }

  function timeNode(ms, className, precision = 3) {
    const box = el("span",className);
    const parts = timeParts(ms,precision);
    if (!parts) {
      box.textContent = "—";
      return box;
    }
    box.append(el("span","tr-time-main",parts.main));
    if (parts.ms) box.append(el("span","tr-time-ms",parts.ms));
    return box;
  }

  function gapText(ms, precision = 3) {
    if (!Number.isFinite(ms)) return "";
    return "+" + timeText(ms,precision);
  }

  function codeText(code) {
    const digits = String(code || "").replace(/\D/g,"");
    return digits.length === 9 ? digits.replace(/(\d{3})(\d{3})(\d{3})/,"$1 $2 $3") : "";
  }

  function classIndex(cls) {
    const index = CLASSES.indexOf(cls);
    return index < 0 ? CLASSES.length : index;
  }

  // ---------- data model ----------
  function model(data) {
    const tracks = (Array.isArray(data?.tracks) ? data.tracks : []).filter(track => track && track.id != null);
    const classSet = new Set(CLASSES);
    const combos = new Map();
    const key = (trackId, cls) => trackId + "\u0000" + cls;
    const combo = (trackId, cls) => {
      const id = key(trackId,cls);
      if (!combos.has(id)) combos.set(id,{rows:[],runs:[],boards:[]});
      return combos.get(id);
    };
    for (const board of Array.isArray(data?.boards) ? data.boards : []) {
      if (!board || board.trackId == null || !board.class) continue;
      classSet.add(board.class);
      const entry = combo(board.trackId,board.class);
      entry.boards.push(board);
      for (const row of Array.isArray(board.rows) ? board.rows : []) {
        if (!row || !row.car) continue;
        entry.rows.push({...row,source:row.source || board.source,capturedAt:row.capturedAt || board.capturedAt});
      }
    }
    for (const run of Array.isArray(data?.runs) ? data.runs : []) {
      if (!run || run.trackId == null || !run.class || !run.car) continue;
      classSet.add(run.class);
      combo(run.trackId,run.class).runs.push(run);
    }
    const classes = [...classSet].sort((a,b) => classIndex(a) - classIndex(b) || String(a).localeCompare(String(b)));
    const get = (trackId, cls) => combos.get(key(trackId,cls)) || {rows:[],runs:[],boards:[]};
    const status = (trackId, cls) => {
      const entry = get(trackId,cls);
      const hasRecord = entry.rows.some(row => Number.isFinite(row.timeMs));
      const hasCode = entry.runs.some(run => codeText(run.code)) || entry.rows.some(row => codeText(row.code));
      const verified = [...entry.rows,...entry.runs].some(r => r.links?.some(l => ["verified","timing"].includes(l.kind)));
      return {hasRecord,hasCode,verified,hasAny:hasRecord || entry.runs.length > 0};
    };
    return {tracks,classes,get,status};
  }

  // Up to `limit` different cars, each with its best time; sorted fastest first.
  function topCars(list, limit) {
    const best = new Map();
    for (const item of list) {
      if (!Number.isFinite(item.timeMs)) continue;
      const id = fold(item.car);
      const current = best.get(id);
      if (!current || item.timeMs < current.timeMs || (item.timeMs === current.timeMs && (item.rank || 1e9) < (current.rank || 1e9))) best.set(id,item);
    }
    return [...best.values()].sort((a,b) => a.timeMs - b.timeMs).slice(0,limit);
  }

  function renderTrackRankings(host, data, api) {
    if (!host) return;
    const t = (zh, en) => api && typeof api.t === "function" ? api.t(zh,en) : en;
    const carName = name => api && typeof api.carName === "function" ? api.carName(name) || name : name;
    const carImage = name => {
      try { return api && typeof api.carImage === "function" ? api.carImage(name) || "" : ""; } catch { return ""; }
    };
    const M = model(data);
    const trackName = track => t(track.zh || track.name || String(track.id),track.name || track.zh || String(track.id));
    const disciplineLabel = value => DISCIPLINES[value] ? t(...DISCIPLINES[value]) : value || "";
    const formatLabel = value => FORMATS[value] ? t(...FORMATS[value]) : value || "";
    // Drag and Time attack name both the event type and the format; show the word once.
    const formatFor = track => track.format && track.format !== track.discipline ? formatLabel(track.format) : "";
    const phone = window.matchMedia("(max-width: 899px)");

    const trackOf = new Map(M.tracks.map(track => [track.id,track]));
    const weekly = track => track?.board === "weekly";
    // Regular Rivals boards stop at R: an X combination there is "not set", not missing data.
    const isUnset = (trackId, cls) => cls === "X" && !weekly(trackOf.get(trackId)) && !M.status(trackId,cls).hasAny;
    const matchesData = (trackId, cls, filter) => {
      if (filter === "all") return true;
      if (filter === "empty" && isUnset(trackId,cls)) return false;
      const state = M.status(trackId,cls);
      if (filter === "records") return state.hasRecord;
      if (filter === "verified") return state.verified;
      if (filter === "codes") return state.hasCode;
      return !state.hasAny;
    };
    const classesInScope = () => memory.classFilter ? [memory.classFilter] : M.classes;
    const visibleTracks = () => {
      const terms = fold(memory.query);
      return M.tracks.filter(track => {
        if (memory.discipline && track.discipline !== memory.discipline) return false;
        if (terms && ![track.name,track.zh,track.id,...(track.aliases || [])].some(value => fold(value).includes(terms))) return false;
        return classesInScope().some(cls => matchesData(track.id,cls,memory.dataFilter));
      });
    };

    // Start with an actionable leader when the exact tune and run are public.
    const pickDefault = () => {
      let best = null;
      let bestScore = -1;
      for (const track of M.tracks) {
        for (const cls of M.classes) {
          const entry = M.get(track.id,cls);
          const state = M.status(track.id,cls);
          if (!state.hasAny) continue;
          const cars = topCars(entry.rows,3);
          const leader = cars[0];
          const hasLeaderCode = Boolean(codeText(leader?.code));
          const confirmedLeader = leader?.links?.some(link => link.kind === "verified");
          const score = (state.hasRecord ? 20 : 0) + cars.length * 4 + Math.min(3,entry.runs.length) * 3 +
            (state.hasCode ? 6 : 0) + (hasLeaderCode ? 12 : 0) + (confirmedLeader ? 8 : 0) +
            (cls === "A" || cls === "S1" ? 5 : 0) + (track.format === "Circuit" ? 2 : 0);
          if (score > bestScore) {
            bestScore = score;
            best = {track:track.id,cls};
          }
        }
      }
      return best || {track:M.tracks[0]?.id ?? null,cls:M.classes.includes("A") ? "A" : M.classes[0]};
    };
    if (memory.track == null || !M.tracks.some(track => track.id === memory.track)) Object.assign(memory,pickDefault());
    if (!M.classes.includes(memory.cls)) memory.cls = M.classes[0];

    // ---------- skeleton ----------
    host.replaceChildren();
    const root = el("section","tr");
    root.setAttribute("aria-labelledby","tr-title");

    const head = el("header","tr-head");
    const headText = el("div","tr-head-text");
    const title = el("h2","",t("赛道榜","Track rankings"));
    title.id = "tr-title";
    headText.append(title);
    let recordCombos = 0;
    let codeCombos = 0;
    for (const track of M.tracks) for (const cls of M.classes) {
      const state = M.status(track.id,cls);
      if (state.hasRecord) recordCombos += 1;
      if (state.hasCode) codeCombos += 1;
    }
    const stats = el("dl","tr-stats");
    for (const [value,zh,en] of [[M.tracks.length,"赛道","Tracks"],[recordCombos,"劲敌榜单","Rivals boards"],[codeCombos,"有用码组合","Combos with codes"],
      [data?.asOf || "—","数据日期","Data as of"]]) {
      const item = el("div","tr-stat");
      const reading = el("dd","",String(value));
      if (zh === "数据日期" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        reading.replaceChildren(el("span","tr-date-year",value.slice(0,5)),document.createTextNode(value.slice(5)));
        reading.title = value + t("（洛杉矶）"," (Los Angeles)");
        reading.setAttribute("aria-label",reading.title);
      }
      item.append(el("dt","",t(zh,en)),reading);
      stats.append(item);
    }
    head.append(headText,stats);

    const filters = el("div","tr-filters");
    filters.setAttribute("role","search");
    const searchWrap = el("label","tr-search");
    searchWrap.append(el("span","tr-sr",t("搜索赛道","Search tracks")));
    const search = el("input");
    search.type = "search";
    search.autocomplete = "off";
    search.value = memory.query;
    search.placeholder = t("搜索赛道（中文或英文）","Search tracks (English or Chinese)");
    searchWrap.append(search);
    const disciplineSelect = el("select","tr-select");
    disciplineSelect.setAttribute("aria-label",t("赛事类型","Event type"));
    disciplineSelect.append(new Option(t("全部赛事类型","All event types"),""));
    const presentDisciplines = [...new Set(M.tracks.map(track => track.discipline).filter(Boolean))];
    for (const value of Object.keys(DISCIPLINES).filter(value => presentDisciplines.includes(value)).concat(presentDisciplines.filter(value => !DISCIPLINES[value]))) {
      disciplineSelect.append(new Option(disciplineLabel(value),value));
    }
    disciplineSelect.value = memory.discipline;
    const dataSelect = el("select","tr-select");
    dataSelect.setAttribute("aria-label",t("数据状态","Data"));
    for (const [value,zh,en] of DATA_FILTERS) dataSelect.append(new Option(t(zh,en),value));
    dataSelect.value = memory.dataFilter;
    const classBar = el("div","tr-classbar");
    classBar.setAttribute("role","group");
    classBar.setAttribute("aria-label",t("等级筛选","Class filter"));
    for (const value of ["",...M.classes]) {
      const chip = el("button","tr-chip" + (value ? " tr-c-" + value : ""),value || t("全部等级","All classes"));
      chip.type = "button";
      chip.dataset.value = value;
      chip.setAttribute("aria-pressed",String(memory.classFilter === value));
      classBar.append(chip);
    }
    const count = el("p","tr-count");
    count.setAttribute("aria-live","polite");
    const reset = el("button","tr-reset",t("清除筛选","Clear filters"));
    reset.type = "button";
    const filterToggle = el("button","tr-filter-toggle");
    filterToggle.type = "button";
    const advanced = el("div","tr-filter-options");
    advanced.id = "tr-filter-options";
    filterToggle.setAttribute("aria-controls",advanced.id);
    const setFilterPanel = () => {
      const n = Number(Boolean(memory.discipline)) + Number(Boolean(memory.classFilter)) + Number(memory.dataFilter !== "all");
      filterToggle.setAttribute("aria-expanded",String(Boolean(memory.filtersOpen)));
      filterToggle.textContent = t("赛事与等级筛选","Event and class filters") + (n ? " · " + n : "") + (memory.filtersOpen ? " ▴" : " ▾");
      filters.classList.toggle("is-open",Boolean(memory.filtersOpen));
    };
    filterToggle.addEventListener("click",() => { memory.filtersOpen = !memory.filtersOpen; setFilterPanel(); });
    advanced.append(disciplineSelect,dataSelect,classBar);
    filters.append(searchWrap,filterToggle,advanced,count,reset);

    const body = el("div","tr-body");
    const side = el("nav","tr-side");
    side.setAttribute("aria-label",t("赛道","Tracks"));
    const picker = el("button","tr-picker");
    picker.type = "button";
    picker.setAttribute("aria-controls","tr-track-list");
    const list = el("ul","tr-list");
    list.id = "tr-track-list";
    side.append(picker,list);
    const panel = el("section","tr-panel");
    panel.setAttribute("aria-live","polite");
    body.append(side,panel);
    root.append(head,filters,body);
    const sources = el("details","tr-methods");
    sources.append(el("summary","",t("排名与资料来源","Ranking method and sources")));
    sources.append(el("p","",t("常设劲敌榜取自游戏百强快照。每款车保留最快一次，名次沿用原榜。社区用码与成绩逐次对应，选车表另行注明。","Permanent Rivals standings come from captured in-game top 100s. Each car keeps its quickest time and original rank. Community codes refer to a particular run. Car picks are credited separately.")));
    const creditLinks = el("p","tr-source");
    for (const [zh,en,url] of [
      ["劲敌榜快照","Rivals captures","https://fhstats.com/rivals/world-records"],
      ["玩家遥测","Player telemetry","https://better-rivals-fh6.org/"],
      ["审核录像","Moderated runs","https://www.speedrun.com/fh6"],
      ["车手选车原表","Rivals car picks","https://docs.google.com/spreadsheets/d/1mHbd09yLGEy3gAlplREnrIbk6xHcLieExw--CuYp0e8/edit"],
      ["官方周榜规则","Official weekly rules","https://forza.net/news/forza-horizon-6-car-culture"]
    ]) {
      const a = el("a","",t(zh,en));
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      creditLinks.append(a);
    }
    sources.append(creditLinks);
    root.append(sources);
    host.append(root);

    // ---------- list ----------
    function renderList() {
      const tracks = visibleTracks();
      if (tracks.length && !tracks.some(track => track.id === memory.track)) memory.track = tracks[0].id;
      count.textContent = t("显示 " + tracks.length + " / " + M.tracks.length + " 条赛道","Showing " + tracks.length + " of " + M.tracks.length + " tracks");
      reset.hidden = !(memory.query || memory.discipline || memory.classFilter || memory.dataFilter !== "all");
      list.replaceChildren(...tracks.map(track => {
        const item = el("li");
        const button = el("button","tr-track");
        button.type = "button";
        button.dataset.track = String(track.id);
        if (track.id === memory.track) button.setAttribute("aria-current","true");
        const text = el("span","tr-track-text");
        text.append(el("span","tr-track-name",trackName(track)),el("span","tr-track-meta",[disciplineLabel(track.discipline),formatFor(track)].filter(Boolean).join(" · ")));
        // One cell per class: filled = leaderboard time, dot = tested code, empty = nothing recorded.
        const strip = el("span","tr-strip");
        strip.setAttribute("aria-hidden","true");
        let withTimes = 0;
        for (const cls of M.classes) {
          const state = M.status(track.id,cls);
          if (state.hasAny) withTimes += 1;
          strip.append(el("span","tr-cell tr-c-" + cls + (state.hasRecord ? " is-record" : state.hasAny ? " is-run" : isUnset(track.id,cls) ? " is-na" : "") + (state.hasCode ? " is-code" : "")));
        }
        button.setAttribute("aria-label",trackName(track) + " · " + t(withTimes + " 个等级有成绩",withTimes + " classes with times"));
        button.append(text,strip);
        item.append(button);
        return item;
      }));
      if (!tracks.length) list.append(el("li","tr-list-empty",t("没有符合筛选的赛道。","No track matches these filters.")));
      const current = M.tracks.find(track => track.id === memory.track);
      picker.replaceChildren(el("span","tr-picker-label",t("赛道","Track")),el("span","tr-picker-name",current && tracks.length ? trackName(current) : t("无匹配","No match")),
        el("span","tr-picker-count",tracks.length + " ▾"));
      picker.setAttribute("aria-expanded",String(memory.pickerOpen));
      side.classList.toggle("is-open",memory.pickerOpen);
      const active = list.querySelector('[aria-current="true"]');
      if (active && !phone.matches) list.scrollTop = Math.max(0,active.offsetTop - list.clientHeight / 2 + active.offsetHeight / 2);
      return tracks;
    }

    // ---------- panel ----------
    function evidenceNode(item) {
      const allLinks = [...(item.links || [])];
      if (item.modelPick) allLinks.push({kind:"pick",url:item.modelPick});
      const links = allLinks.filter(entry => entry && LINK_KINDS[entry.kind] && isUrl(entry.url))
        .sort((a,b) => Object.keys(LINK_KINDS).indexOf(a.kind) - Object.keys(LINK_KINDS).indexOf(b.kind));
      const verified = links.filter(entry => entry.kind === "verified").length;
      const box = el("div","tr-proofs");
      const timeMatch = links.some(link => link.kind === "timing");
      const secondsMatch = links.some(link => link.kind === "seconds");
      const badge = el("span","tr-check " + (verified || timeMatch ? "is-verified" : "is-single"),verified ?
        t("成绩已交叉核对","Time cross-checked") : timeMatch ? t("用时已核 · 车款待核","Time matched · car unconfirmed") : secondsMatch ? t("已核至整秒","Whole seconds matched") : t("单来源成绩","Single-source time"));
      badge.title = verified ? t(LINK_KINDS.verified[2],LINK_KINDS.verified[3]) :
        t("只有一个来源记录了这次成绩；录像、调校表和转载不算第二个独立记录。","Only one source records this run; videos, tune sheets and reposts do not count as a second independent record.");
      if (timeMatch && !verified) badge.title = t(LINK_KINDS.timing[2],LINK_KINDS.timing[3]);
      if (secondsMatch && !timeMatch && !verified) badge.title = t(LINK_KINDS.seconds[2],LINK_KINDS.seconds[3]);
      box.append(badge);
      for (const entry of links) {
        const [zh,en,whyZh,whyEn] = LINK_KINDS[entry.kind];
        const anchor = el("a","tr-proof is-" + entry.kind,t(zh,en));
        anchor.href = entry.url;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.title = t(whyZh,whyEn) + " · " + hostOf(entry.url);
        box.append(anchor);
      }
      if (item.evidence) {
        if (isUrl(item.evidence)) {
          const proof = el("a","tr-proof",t("证据","Evidence"));
          proof.href = item.evidence;
          proof.target = "_blank";
          proof.rel = "noopener noreferrer";
          box.append(proof);
        } else box.append(el("span","tr-proof is-text",String(item.evidence)));
      }
      return box;
    }

    function sourceNode(source, date) {
      const box = el("span","tr-source");
      if (isUrl(source)) {
        const anchor = el("a","",hostOf(source));
        anchor.href = source;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        box.append(anchor);
      } else if (source) box.append(String(source));
      if (date) {
        const text = String(date);
        const time = el("time","",text);
        time.dateTime = text;
        if (text.includes("T") && Number.isFinite(Date.parse(text))) {
          const fmt = new Intl.DateTimeFormat(t("zh-CN","en-GB"),{timeZone:"America/Los_Angeles",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
          time.textContent = fmt.format(new Date(text)) + " PT";
          time.title = t("榜单采集时间","Leaderboard capture") + " · " + text;
        }
        box.append(time);
      }
      return box;
    }

    function carNode(name) {
      const box = el("span","tr-car");
      const frame = el("span","tr-car-img");
      const src = carImage(name);
      if (src) {
        const image = el("img");
        image.alt = "";
        image.loading = "lazy";
        image.decoding = "async";
        image.referrerPolicy = "no-referrer";
        image.addEventListener("error",() => image.remove(),{once:true});
        image.src = src;
        frame.append(image);
      }
      box.append(frame,el("span","tr-car-name",carName(name)));
      return box;
    }

    function codeNode(code, missing) {
      const text = codeText(code);
      const box = el("span","tr-code");
      if (!text) {
        box.classList.add("is-missing");
        box.textContent = missing;
        return box;
      }
      box.append(el("span","tr-code-digits",text));
      const button = el("button","tr-copy",t("复制","Copy"));
      button.type = "button";
      button.setAttribute("aria-label",t("复制用码 " + text,"Copy share code " + text));
      button.addEventListener("click",() => {
        if (api && typeof api.copy === "function") api.copy(String(code).replace(/\D/g,""),button);
      });
      box.append(button);
      return box;
    }

    function piText(cls, pi) {
      if (pi == null || pi === "") return "";
      return typeof pi === "number" ? cls + " " + pi : String(pi);
    }

    function renderPanel(tracks) {
      const track = tracks.length ? M.tracks.find(item => item.id === memory.track) : null;
      if (!track) {
        const empty = el("div","tr-empty is-filters");
        empty.append(el("p","tr-empty-title",t("没有符合筛选的赛道或组合","No track or class matches these filters")),
          el("p","",t("换个关键词，或清除筛选查看全部赛道（包括暂无成绩的组合）。","Try another keyword, or clear the filters to see every track, including those without times.")));
        const clear = el("button","tr-reset is-inline",t("清除筛选","Clear filters"));
        clear.type = "button";
        clear.addEventListener("click",clearFilters);
        empty.append(clear);
        panel.replaceChildren(empty);
        return;
      }
      if (memory.classFilter) memory.cls = memory.classFilter;
      else if (!matchesData(track.id,memory.cls,memory.dataFilter)) memory.cls = M.classes.find(cls => matchesData(track.id,cls,memory.dataFilter)) || memory.cls;
      else if (memory.lastTrack !== track.id && memory.dataFilter === "all" && !M.status(track.id,memory.cls).hasAny) {
        // Opening another track on a class it has no times for: move to its nearest class that has some. Empty classes stay one tab away.
        const current = classIndex(memory.cls);
        const withData = M.classes.filter(cls => M.status(track.id,cls).hasAny);
        if (withData.length) memory.cls = withData.reduce((best,cls) => Math.abs(classIndex(cls) - current) < Math.abs(classIndex(best) - current) ? cls : best);
      }
      memory.lastTrack = track.id;

      const top = el("header","tr-track-head");
      const nameBox = el("div","tr-track-title");
      nameBox.append(el("h3","",trackName(track)));
      const tags = el("p","tr-tags");
      if (track.discipline) tags.append(el("span","tr-tag",disciplineLabel(track.discipline)));
      if (track.km && isUrl(track.distanceSource)) {
        const distance = el("a","tr-tag",t(track.km + " 公里",track.km + " km"));
        distance.href = track.distanceSource;
        distance.target = "_blank";
        distance.rel = "noopener noreferrer";
        distance.title = track.format === "Circuit" ? t("单圈距离","Lap distance") : t("全程距离","Course length");
        tags.append(distance);
      }
      if (formatFor(track)) tags.append(el("span","tr-tag is-format",formatFor(track)));
      const lap = track.format === "Circuit";
      const timing = el("span","tr-tag is-timing",lap ? t("单圈计时","Lap times") : t("完赛计时","Finish times"));
      timing.title = lap ? t("环道成绩为单圈时间","Circuit times are single laps") : t("点到点成绩为起点到终点的完赛时间","Point-to-point times run from start to finish");
      tags.append(timing);
      if (track.raceLaps && isUrl(track.raceSource)) {
        const laps = el("a","tr-tag",t("常规比赛 " + track.raceLaps + " 圈","Standard race: " + track.raceLaps + " laps"));
        laps.href = track.raceSource;
        laps.target = "_blank";
        laps.rel = "noopener noreferrer";
        tags.append(laps);
      }
      if (weekly(track)) tags.append(el("span","tr-tag is-weekly",t("每周重置","Resets weekly")));
      nameBox.append(tags);
      top.append(nameBox);

      const tabs = el("div","tr-classes");
      tabs.setAttribute("role","tablist");
      tabs.setAttribute("aria-label",t("等级","Class"));
      for (const cls of M.classes) {
        const state = M.status(track.id,cls);
        const best = topCars(M.get(track.id,cls).rows,1)[0];
        const unset = isUnset(track.id,cls);
        const tab = el("button","tr-class tr-c-" + cls + (state.hasAny ? "" : " is-empty") + (unset ? " is-na" : ""));
        tab.type = "button";
        tab.setAttribute("role","tab");
        tab.dataset.cls = cls;
        tab.setAttribute("aria-selected",String(cls === memory.cls));
        tab.tabIndex = cls === memory.cls ? 0 : -1;
        if (memory.dataFilter !== "all" && !matchesData(track.id,cls,memory.dataFilter)) tab.classList.add("is-muted");
        tab.append(el("span","tr-class-letter",cls),el("span","tr-class-best",best ? timeText(best.timeMs,precisionOf(best)) : state.hasAny ? t("有实测","Tested") : unset ? t("未设","Not set") : t("暂无","None")));
        if (state.hasCode) tab.append(el("span","tr-class-dot"));
        tabs.append(tab);
      }

      const entry = M.get(track.id,memory.cls);
      const leaders = topCars(entry.rows,3);
      const runs = topCars(entry.runs,3);
      const sheet = el("div","tr-sheet tr-c-" + memory.cls);
      sheet.setAttribute("role","tabpanel");

      // Leaderboard block
      const board = el("section","tr-block");
      const boardHead = el("div","tr-block-head");
      if (weekly(track)) {
        boardHead.append(el("h4","",t("历史实测 · 周榜快照 · " + memory.cls + " 级","Past runs · weekly board snapshots · class " + memory.cls)),
          el("span","tr-block-note",t("这类开放地图计时每周重置；以下是历史实测，不是当前周排名","These open-map times reset every week; these are past runs, not this week's ranking")));
      } else {
        boardHead.append(el("h4","",t("榜单前列 · " + memory.cls + " 级","Leaderboard · class " + memory.cls)),
          el("span","tr-block-note",t("取公开百强中最快的三款不同车","Fastest distinct cars in the captured top 100")));
      }
      board.append(boardHead);
      if (leaders.length) {
        const rows = el("ol","tr-rows");
        const leader = leaders[0].timeMs;
        const leaderPrecision = precisionOf(leaders[0]);
        leaders.forEach((row,index) => {
          const item = el("li","tr-row" + (index === 0 ? " is-leader" : ""));
          item.append(el("span","tr-pos",String(index + 1)));
          const main = el("div","tr-row-main");
          main.append(carNode(row.car));
          const who = el("p","tr-driver");
          if (row.driver) who.append(el("span","tr-driver-name",String(row.driver)));
          const pi = piText(memory.cls,row.pi);
          if (pi) who.append(el("span","tr-pi",pi));
          const gearLabels = {A:["自动","Auto"],M:["手动","Manual"],EM:["手动带离合","Manual + clutch"],MC:["手动带离合","Manual + clutch"]};
          if (gearLabels[row.gearbox]) who.append(el("span","tr-gear",t(...gearLabels[row.gearbox])));
          if (row.tuner) who.append(el("span","tr-tuner",t("调校 ","Tune by ") + row.tuner));
          main.append(who);
          const timing = el("div","tr-timing");
          timing.append(timeNode(row.timeMs,"tr-time",precisionOf(row)),el("span","tr-gap",index === 0 ? (weekly(track) ? t("最快","Fastest") : t("榜首","Leader")) :
            gapText(row.timeMs - leader,Math.min(precisionOf(row),leaderPrecision))));
          const meta = el("div","tr-row-meta");
          meta.append(codeNode(row.code,t("本次用码未公开","Code not published for this run")));
          const origin = el("p","tr-origin");
          if (row.rank != null) origin.append(el("span","tr-rank",weekly(track) ? t("当时周榜 #" + row.rank,"Weekly board #" + row.rank + " then") :
            t("原排名 #" + row.rank,"Source rank #" + row.rank)));
          origin.append(sourceNode(row.source,row.capturedAt));
          meta.append(origin,evidenceNode(row));
          item.append(main,timing,meta);
          rows.append(item);
        });
        board.append(rows);
        if (entry.boards.some(b => b.disputedSummary)) {
          const note = el("p","tr-origin",t("该组采用逐条排名，汇总页记录的榜首时间有出入。","The detailed board and summary disagree on the fastest time. This list follows the detailed board."));
          note.append(sourceNode("https://fhstats.com/rivals/world-records"));
          board.append(note);
        }
      } else {
        const none = el("div","tr-empty");
        const unset = isUnset(track.id,memory.cls);
        if (unset) none.classList.add("is-na");
        none.append(el("p","tr-empty-title",unset ? t("常规劲敌未设 X 级榜单","Regular Rivals have no X class board") :
          entry.boards.length ? t("这个榜单还没有可用成绩","This leaderboard has no usable times yet") :
          t(trackName(track) + " · " + memory.cls + " 级暂无榜单成绩",trackName(track) + " · class " + memory.cls + ": no leaderboard times yet")));
        if (unset) none.append(el("p","",t("这一组合在游戏里不存在，不是缺数据。","This combination does not exist in the game; it is not missing data.")));
        const sources = entry.boards.filter(item => item.source || item.capturedAt);
        if (sources.length) {
          const line = el("p","tr-origin");
          for (const item of sources) line.append(sourceNode(item.source,item.capturedAt));
          none.append(line);
        } else if (data?.asOf && !unset) none.append(el("p","",t("截至 " + data.asOf + " 的数据未收录这一组合。","Not in the data as of " + data.asOf + ".")));
        board.append(none);
      }

      // Community runs block
      const community = el("section","tr-block is-community");
      const communityHead = el("div","tr-block-head");
      communityHead.append(el("h4","",weekly(track) ? t("往期实测 · " + memory.cls + " 级","Past runs · class " + memory.cls) : t("社区实测用码","Community-tested share codes")),
        el("span","tr-block-note",weekly(track) ? t("每周重置。下列成绩与用码取自往期玩家记录。","The board resets weekly. These times and tunes come from past player runs.") : t("同赛道、同等级，按公开实测用时排列","Published runs for this track and class, ordered by time")));
      community.append(communityHead);
      if (runs.length) {
        const rows = el("ol","tr-rows is-runs");
        runs.forEach(run => {
          const item = el("li","tr-row is-run");
          const main = el("div","tr-row-main");
          main.append(carNode(run.car));
          const who = el("p","tr-driver");
          if (run.driver) who.append(el("span","tr-driver-name",String(run.driver)));
          if (run.tuner) who.append(el("span","tr-tuner",t("调校 ","Tune by ") + run.tuner));
          const pi = piText(memory.cls,run.pi);
          if (pi) who.append(el("span","tr-pi",pi));
          main.append(who);
          if (run.note || run.noteEn) main.append(el("p","tr-note",t(run.note || run.noteEn,run.noteEn || run.note)));
          const timing = el("div","tr-timing");
          timing.append(timeNode(run.timeMs,"tr-time",precisionOf(run)),el("span","tr-gap is-label",precisionOf(run) < 3 ?
            (precisionOf(run) === 0 ? t("精确到秒","Whole seconds") : t("实测 · " + precisionOf(run) + " 位小数","Tested · " + precisionOf(run) + " decimals")) : t("实测","Tested")));
          const meta = el("div","tr-row-meta");
          meta.append(codeNode(run.code,t("用码未提供","No code given")));
          const origin = el("p","tr-origin");
          origin.append(sourceNode(run.source,run.date));
          meta.append(origin,evidenceNode(run));
          item.append(main,timing,meta);
          rows.append(item);
        });
        community.append(rows);
      } else {
        community.append(el("p","tr-empty-line",t("这个组合暂无社区实测用码。","No community-tested codes for this combination yet.")));
      }

      if (weekly(track) && !leaders.length) sheet.append(runs.length ? community : board);
      else sheet.append(board,community);
      panel.replaceChildren(top,tabs,sheet);
    }

    function draw(focusTrack) {
      setFilterPanel();
      const tracks = renderList();
      renderPanel(tracks);
      for (const chip of classBar.children) chip.setAttribute("aria-pressed",String(memory.classFilter === chip.dataset.value));
      if (focusTrack) list.querySelector('[aria-current="true"]')?.focus({preventScroll:true});
    }

    function clearFilters() {
      Object.assign(memory,{query:"",discipline:"",classFilter:"",dataFilter:"all"});
      search.value = "";
      disciplineSelect.value = "";
      dataSelect.value = "all";
      draw();
    }

    // ---------- events ----------
    search.addEventListener("input",() => {
      memory.query = search.value;
      if (phone.matches && memory.query) memory.pickerOpen = true;
      draw();
    });
    search.addEventListener("keydown",event => {
      if (event.key === "Enter") {
        const first = list.querySelector(".tr-track");
        if (first) {
          event.preventDefault();
          memory.track = resolveTrack(first.dataset.track);
          memory.pickerOpen = false;
          draw();
          panel.querySelector("h3")?.setAttribute("tabindex","-1");
          panel.querySelector("h3")?.focus();
        }
      } else if (event.key === "Escape" && search.value) {
        event.preventDefault();
        search.value = "";
        memory.query = "";
        draw();
      } else if (event.key === "ArrowDown") {
        const first = list.querySelector(".tr-track");
        if (first) {
          event.preventDefault();
          memory.pickerOpen = true;
          side.classList.add("is-open");
          picker.setAttribute("aria-expanded","true");
          first.focus();
        }
      }
    });
    disciplineSelect.addEventListener("change",() => {
      memory.discipline = disciplineSelect.value;
      draw();
    });
    dataSelect.addEventListener("change",() => {
      memory.dataFilter = dataSelect.value;
      draw();
    });
    classBar.addEventListener("click",event => {
      const chip = event.target.closest(".tr-chip");
      if (!chip) return;
      memory.classFilter = chip.dataset.value;
      if (memory.classFilter) memory.cls = memory.classFilter;
      draw();
    });
    reset.addEventListener("click",clearFilters);
    picker.addEventListener("click",() => {
      memory.pickerOpen = !memory.pickerOpen;
      picker.setAttribute("aria-expanded",String(memory.pickerOpen));
      side.classList.toggle("is-open",memory.pickerOpen);
      if (memory.pickerOpen) list.querySelector('[aria-current="true"]')?.scrollIntoView({block:"nearest"});
    });
    const resolveTrack = value => M.tracks.find(track => String(track.id) === value)?.id;
    list.addEventListener("click",event => {
      const button = event.target.closest(".tr-track");
      if (!button) return;
      memory.track = resolveTrack(button.dataset.track);
      if (phone.matches) memory.pickerOpen = false;
      draw(!phone.matches);
      if (phone.matches) {
        picker.focus();
        panel.scrollIntoView({block:"nearest"});
      }
    });
    list.addEventListener("keydown",event => {
      const buttons = [...list.querySelectorAll(".tr-track")];
      const index = buttons.indexOf(document.activeElement);
      if (index < 0) return;
      let next = -1;
      if (event.key === "ArrowDown") next = Math.min(buttons.length - 1,index + 1);
      else if (event.key === "ArrowUp") next = index - 1;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = buttons.length - 1;
      else return;
      event.preventDefault();
      if (next < 0) search.focus();
      else buttons[next].focus();
    });
    panel.addEventListener("click",event => {
      const tab = event.target.closest(".tr-class");
      if (!tab) return;
      memory.cls = tab.dataset.cls;
      if (memory.classFilter && memory.classFilter !== memory.cls) memory.classFilter = "";
      draw();
      panel.querySelector(`.tr-class[data-cls="${CSS.escape(memory.cls)}"]`)?.focus();
    });
    panel.addEventListener("keydown",event => {
      const tab = event.target.closest(".tr-class");
      if (!tab) return;
      const tabsList = [...panel.querySelectorAll(".tr-class")];
      const index = tabsList.indexOf(tab);
      let next = -1;
      if (event.key === "ArrowRight") next = (index + 1) % tabsList.length;
      else if (event.key === "ArrowLeft") next = (index - 1 + tabsList.length) % tabsList.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabsList.length - 1;
      else return;
      event.preventDefault();
      tabsList[next].click();
    });

    draw();
  }

  window.renderTrackRankings = renderTrackRankings;
})();
