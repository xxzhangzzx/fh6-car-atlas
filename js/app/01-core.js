const data = FH6Data.get("catalog");
let tuneData;
let recommendationRecords;
const tuneEvidenceRanks = {ranked:3,tested:2,reviewed:1};
const translations = FH6Data.get("i18n");
let languageMode = readPreference("fh6-language", "auto");
if (!["auto","zh","en"].includes(languageMode)) languageMode = "auto";
let uiLanguage = resolveLanguage(languageMode);
const gameNames = new Map(Object.entries(translations.cars).map(([name,value]) => [tuneCarKey(name),value]));
const allCars = Object.values(data.cars);
const pointRewards = data.rewards.filter(row => ["Series Reward", "Season Reward"].includes(row.kind));
const extraRewards = data.rewards.filter(row => !pointRewards.includes(row));
const history = new Map(allCars.map(car => [car.name, []]));
for (const row of data.rewards) history.get(row.name).push(row);

const seasons = {Series:"赛季总计",Summer:"夏季",Autumn:"秋季",Winter:"冬季",Spring:"春季"};
const calendar = new Map(Object.entries(data.series).map(([number, entry]) => [
  Number(number), new Map(Object.keys(seasons).map((window, index) => {
    const offset = Math.max(0, index - 1) * 7;
    const dates = entry.dates?.[window];
    const rollover = entry.rolloverUtc || "14:30";
    const start = dates ? Date.parse(dates.start + "T" + rollover + ":00Z") :
      Date.parse(entry.start + "T" + rollover + ":00Z") + offset * 86400000;
    const end = dates ? Date.parse(dates.end + "T" + rollover + ":00Z") :
      start + (window === "Series" ? 28 : 7) * 86400000;
    return [window, {start, end}];
  }))
]));
const now = Date.now();
const currentSeries = [...calendar.keys()].reverse().find(number => windowState(number, "Series") === "live");
const currentSeason = currentSeries && Object.keys(seasons).slice(1)
  .find(window => windowState(currentSeries, window) === "live");
const latestSeries = [...calendar.keys()].at(-1);
const focusSeries = currentSeries || latestSeries;
const lastCheck = data.asOf;
const weeks = new Set(pointRewards.filter(row => row.season !== "Series").map(row => row.series + row.season));
const gifts = extraRewards.filter(row => row.kind === "Community Gift").length;
const historyRewards = extraRewards.filter(row => row.kind === "Playlist History").length;
const routes = {Autoshow:"车展",Wheelspin:"抽奖","Collection Journal":"收集簿",Seasonal:"嘉年华游戏列表",Treasure:"寻宝",Aftermarket:"改装车辆",Loyalty:"老玩家奖励","Autoshow DLC":"DLC 车展",
  "Festival Playlist":"嘉年华游戏列表","Barn Find":"车房宝物","Treasure Car":"寻宝","Car Mastery":"车辆专精",Wristband:"腕带奖励","Car Pass":"车辆通行证",
  "Welcome Pack":"欢迎包",VIP:"VIP","Pre-order":"预购","Trolli promo":"Trolli 联名","Fanta promo":"Fanta 联名","Italian Passion":"意大利激情车包","Time Attack":"计时赛赛车包"};
const eventNames = {Championship:"季节锦标赛","Community Gift":"社区赠礼","Playlist History":"累计历史奖励","Horizon Life - The Trial":"终极考验",
  "Horizon Play - Racing":"地平线竞速","Horizon Play - Horizon Racing":"地平线竞速","Horizon Play - Hide & Seek":"捉迷藏",
  "Seasonal Job - Food Delivery":"季节工作 · 外卖","Horizon Play - Touge Showdown":"山道对决",Collectibles:"季节收藏品",
  "Horizon Play - Horizon Drift":"地平线漂移","Horizon Play - The Eliminator":"淘汰之王","Horizon Play - Spec Racing":"规格竞速","Horizon Play - Custom Racing":"自定义竞速"};
const brandAliases = {Mazda:"马自达",Nissan:"日产",Toyota:"丰田",Honda:"本田",Mitsubishi:"三菱",Subaru:"斯巴鲁",BMW:"宝马",Audi:"奥迪",Renault:"雷诺",Lamborghini:"兰博基尼",Ferrari:"法拉利",Ford:"福特",Bentley:"宾利",McLaren:"迈凯伦",Abarth:"阿巴斯",Citroën:"雪铁龙",
  Porsche:"保时捷",Lotus:"路特斯 莲花",FIAT:"菲亚特",Fiat:"菲亚特",Volkswagen:"大众",Jaguar:"捷豹",Chevrolet:"雪佛兰",Dodge:"道奇",Koenigsegg:"科尼赛克","Mercedes-AMG":"奔驰 梅赛德斯","Mercedes-Benz":"奔驰 梅赛德斯",Wuling:"五菱","Alfa Romeo":"阿尔法罗密欧",DeBerti:"德伯蒂 德贝蒂"};
function descriptions(view) { return ({
  points:t(`${calendar.size} 个赛季 · ${weeks.size} 个每周季节`,`${calendar.size} series · ${weeks.size} weekly seasons`),
  events:t(`${gifts} 次社区赠礼 · ${historyRewards} 项累计奖励`,`${gifts} community gifts · ${historyRewards} cumulative milestones`),
  expired:t("可在单车详情查看当前获取途径。","See current acquisition routes in the vehicle details."),
  rare:t("包含车展之外的获取途径和特殊版本。","Includes limited acquisition routes and special editions."),
  quality:t("按游戏数据库的稀有品质筛选。","Filtered by the game database's Rare quality."),
  tunes:t("每个等级每种用途保留一条。Unknown 只收录高热度、社群实测好评多或高关注度作者本人发布的调教。",
    "One tune per class and use. Unknown tunes require high engagement, positive community testing, or direct publication by a widely followed tuner.")
})[view]; }
const $ = selector => document.querySelector(selector);
const query = $("#query");
const primaryNav = $("#primary-nav");
const siteLanguage = $("#site-language");
const stockClass = $("#stock-class");
const resultSort = $("#result-sort");
const carDisplay = $("#car-display");
const resetSearch = $("#reset-search");
const activeFilters = $("#active-filters");
const series = $("#series");
const season = $("#season");
const route = $("#route");
const auctionRestriction = node("option","","有拍卖限制");
auctionRestriction.value = "AuctionRestricted";
route.append(auctionRestriction);
const results = $("#results");
const tabs = $("#tabs");
const guideType = $("#guide-type");
const makeFilter = $("#make-filter");
const vehicleDialog = $("#vehicle-dialog");
const vehicleDialogNav = vehicleDialog.querySelector(".vehicle-dialog-nav");
const vehicleDialogContent = $("#vehicle-dialog-content");
const auctionRulesUrl = "https://support.forza.net/hc/en-us/articles/51654831311507-Forza-Horizon-6-Auction-House";
const auctionCommonAliases = [
  [/mustang/i,"野马"], [/gt-?r\b/i,"战神 GTR"], [/corolla/i,"卡罗拉 花冠"],
  [/supra/i,"牛魔王"], [/skyline/i,"天际线"], [/911\b/i,"九幺幺"], [/miata|mx-5/i,"MX5 Miata"]
];
const guideArchive = "https://forza.net/fh6playlists";
const guideRecordList = [...data.rewards, ...(data.guidePermanent || [])];
const guideLookup = new Map(guideRecordList.map(row => [guideKey(row), row]));
const guideEventNames = {
  ...eventNames, "Series Reward":"赛季总积分","Season Reward":"每周季节积分","Permanent Mission":"常驻任务",
  "Weekly Challenge":"每周挑战","Daily Challenge":"每日挑战","Monthly Rivals":"月度劲敌","Photo Challenge":"拍照挑战",
  "Treasure Hunt":"寻宝","Horizon Life - Time Attack":"计时挑战","Horizon Life - Drift Attack":"漂移挑战",
  "Horizon Life - Drag Meet":"直线加速聚会","PR Stunt - Danger Sign":"危险标志","PR Stunt - Speed Trap":"测速照相",
  "PR Stunt - Speed Zone":"区间测速","PR Stunt - Trailblazer":"开拓者","PR Stunt - Drift Zone":"漂移区",
  "Horizon Play - Horizon Stunt Party":"特技派对","Horizon Play - Stunt Party":"特技派对","Horizon Stunt Party":"特技派对","Hide & Seek":"捉迷藏"
};
const taskTextZh = data.taskTextZh || {};
const updateSchedule = {timeZone:"America/Los_Angeles",weekday:4,hour:9,minute:0};
const updateClock = new Intl.DateTimeFormat("en-US",{timeZone:updateSchedule.timeZone,hourCycle:"h23",
  year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"numeric"});
let updateFooterTimer;
const tuneClass = $("#tune-class");
const tuneDiscipline = $("#tune-discipline");
const tuneEvidence = $("#tune-evidence");
const tuneControls = [tuneClass, tuneDiscipline, tuneEvidence];
const tuneClasses = ["D","C","B","A","S1","S2","R","X"];
const tuneDisciplines = {Road:"公路赛",Street:"街头赛",Grip:"抓地",Dirt:"泥地／拉力","Cross Country":"越野","Offroad":"非铺装",Touge:"山道",Drift:"漂移",Drag:"直线加速","Time Attack":"计时赛",Rivals:"劲敌赛","Top Speed":"极速","PR Stunts":"特技挑战","Skill Points":"刷技能点",Allround:"综合",Seasonal:"季节赛事","Cross Country / Offroad":"越野／非铺装",Race:"竞速（类型未注明）",Unknown:"Unknown"};
const drivetrainNames = {AWD:"四驱",RWD:"后驱",FWD:"前驱"};
const tireNames = {Stock:"原厂胎",Street:"街道胎",Sport:"运动胎","Semi-Slick":"半热熔胎",Slick:"光头胎",Rally:"拉力胎",Offroad:"越野胎",Snow:"雪地胎",Drift:"漂移胎",Drag:"直线加速胎",Vintage:"复古赛车胎"};
const voteUnits = {likes:" 个赞",stars:" 个星标",votes:" 票"};
const tuneRoster = new Map(FH6Data.get("roster").map(car => [tuneCarKey(car.name),car]));
for (const car of allCars) {
  if (!tuneRoster.has(tuneCarKey(car.name))) tuneRoster.set(tuneCarKey(car.name),car);
}
let tunedCars;
const unknownTuneMinVotes = 100;
const unknownTuneMinFollowers = 5000;
const unknownTuneMinCommunityReviews = 5;
let displayedTunes;

async function loadBaseTunes() {
  const snapshot = await FH6Data.load("tunes");
  if (!tuneData) {
    tunedCars = new Map(Object.entries(snapshot.tunes).map(([name,builds]) => [tuneCarKey(name),builds]));
    tuneData = snapshot;
  }
}

async function loadReviewedTunes() {
  const [, recommendations] = await Promise.all([loadBaseTunes(), FH6Data.load("recommendations")]);
  if (!displayedTunes) {
    recommendationRecords = recommendations.records;
    displayedTunes = buildDisplayedTunes();
    tuneEvidence.querySelector('[value="votes"]').hidden =
      ![...displayedTunes.values()].some(builds => builds.some(hasTuneVotes));
  }
}
const catalogByKey = new Map(allCars.map(car => [tuneCarKey(car.name),car]));
const carRoster = new Map([...tuneRoster].map(([key, car]) => {
  const catalog = catalogByKey.get(key);
  const [channels, pack] = data.auctionChannels?.[car.name] || [];
  return [key, {...car, ...catalog, name:car.name, make:catalog?.make || car.make,
                routes:catalog?.routes || channels, pack:catalog?.pack || pack}];
}));
const carGuides = new Map();
for (const row of guideRecordList) {
  const key = tuneCarKey(row.name);
  if (!carGuides.has(key)) carGuides.set(key,[]);
  carGuides.get(key).push(row);
}
let currentView = "home";
let tuneLimit = 12;
let guideSeries = 0;
let guideDetail = null;
let vehicleContext = null;
let carLimit = 24;

function readPreference(key, fallback) {
  try { return localStorage.getItem(key) || fallback; }
  catch { return fallback; }
}

function savePreference(key, value) {
  try { localStorage.setItem(key,value); }
  catch { /* The current tab can still use the setting. */ }
}

function resolveLanguage(mode) {
  return FH6Data.resolveLanguage(mode);
}

function t(zh,en) {
  return uiLanguage === "zh" ? zh : en;
}

function localized(value) {
  if (uiLanguage === "zh" || typeof value !== "string") return value;
  const exact = translations.strings[value];
  if (exact) return exact;
  const trimmed = value.trim();
  return trimmed && translations.strings[trimmed] ? value.replace(trimmed,translations.strings[trimmed]) : value;
}

function seriesName(entry) {
  return t(entry.name,entry.english || localized(entry.name));
}

function gameIdentity(car) {
  return gameNames.get(tuneCarKey(car.name));
}

function displayCarName(car) {
  const game = gameIdentity(car);
  if (!game || uiLanguage === "en") return car.name;
  const year = car.name.match(/^\d{4}/)?.[0] || "";
  const make = game.makeZh || game.makeEn;
  const model = game.modelZh || game.modelEn;
  if (!make || !model) return car.name;
  if (!/\p{Script=Han}/u.test(make + model)) return car.name;
  return [year,normalize(model).startsWith(normalize(make)) ? "" : make,model].filter(Boolean).join(" ");
}

function carNameHeading(car, tag, className) {
  return node(tag,className,displayCarName(car));
}

function setLabel(selector, value) {
  $(selector).textContent = localized(value);
}

function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value != null) element.textContent = localized(value);
  return element;
}

function link(url, title, cls) {
  const element = node("a", cls, title);
  element.href = url;
  element.target = "_blank";
  element.rel = "noopener noreferrer";
  return element;
}

function normalize(value) {
  return value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9\p{Script=Han}]/gu, "");
}

function tuneCarKey(name) {
  return normalize(name).replace(/^(2008hondacivictyper)fd2$/, "$1");
}

function searchTerms(value = query.value) {
  const formatted = value.normalize("NFKC").trim().replace(/([A-Za-z])((?:19|20)\d{2})(?=$|\s)/g,"$1 $2");
  return formatted.split(/\s+/).flatMap(word => word.match(/\p{Script=Han}+|[^\p{Script=Han}]+/gu) || [])
    .map(normalize).filter(Boolean);
}

const vehicleSearchCache = new Map();
function vehicleSearchData(car) {
  const key = tuneCarKey(car.name);
  if (vehicleSearchCache.has(key)) return vehicleSearchCache.get(key);
  const full = carRoster.get(key) || car;
  const game = gameIdentity(full);
  const common = auctionAliases(full);
  const makes = [game?.makeZh,...(brandAliases[full.make] || "").split(" ")].filter(Boolean);
  const combinedAliases = auctionCommonAliases.filter(([pattern]) => pattern.test(full.name))
    .flatMap(([,alias]) => makes.flatMap(make => alias.split(" ").map(model => make + model)));
  const fields = [full.name,full.make,full.class,full.gameClass,common,
    game?.makeZh,game?.modelZh,game?.shortZh,game?.makeEn,game?.modelEn,game?.shortEn,
    [game?.makeZh,game?.modelZh].filter(Boolean).join(" "), ...combinedAliases,
    ...(data.acquisitionGuides?.[full.name]?.aliases || [])
  ].filter(Boolean);
  const index = {labels:fields.map(normalize),words:searchWords(fields.join(" "))};
  vehicleSearchCache.set(key,index);
  return index;
}

function searchWords(value) {
  return new Set((value.normalize("NFKC").match(/[A-Za-z0-9]+/g) || []).map(word => word.toLowerCase()));
}

function matchesText(car, terms, extra = "") {
  const {labels,words} = vehicleSearchData(car);
  const detail = normalize(extra);
  const detailWords = searchWords(extra);
  return terms.every(term => /^[a-z]{1,2}$/.test(term) ? words.has(term) || detailWords.has(term) :
    detail.includes(term) || labels.some(label => label.includes(term)));
}

function stockScore(car) {
  return Number((car.class || car.gameClass || "").match(/\d{3}$/)?.[0] ||
    (car.class || car.gameClass || "").match(/^\d{3}/)?.[0] || 0);
}

function matchesFacets(car, includeStock = true) {
  const full = carRoster.get(tuneCarKey(car.name)) || car;
  if (!makeFilter.hidden && makeFilter.value && full.make !== makeFilter.value) return false;
  const rating = (full.class || full.gameClass || "").match(/S[12]|[DABCXR]/)?.[0] || "";
  return !includeStock || stockClass.hidden || !stockClass.value || rating === stockClass.value;
}

function matchesRoute(car) {
  if (route.hidden || !route.value) return true;
  if (route.value === "AuctionRestricted") return Boolean(auctionRule(carRoster.get(tuneCarKey(car.name)) || car)?.blocked);
  if (route.value === "Autoshow") return (car.routes || "").split(", ").includes("Autoshow");
  if (route.value === "Treasure") return ["Barn Find","Treasure Car"].includes(car.gameSource) || car.routes?.includes("Treasure");
  return [car.routes,car.gameSource,car.name].some(item => item?.includes(route.value)) ||
    (route.value === "Bonus" && (car.promo || ["VIP","Preorder Bonus","Partnership DLC"].includes(car.pack)));
}

function relevance(car) {
  const requested = normalize(query.value);
  if (!requested) return 0;
  const game = gameIdentity(car);
  const labels = [car.name,game?.shortZh,game?.modelZh,game?.shortEn,game?.modelEn].filter(Boolean).map(normalize);
  if (labels.includes(requested)) return 3;
  if (labels.some(value => value.startsWith(requested))) return 2;
  return labels.some(value => value.includes(requested)) ? 1 : 0;
}

function compareCars(a,b) {
  const byName = () => displayCarName(a).replace(/^\d{4}\s+/,"").localeCompare(
    displayCarName(b).replace(/^\d{4}\s+/,""),t("zh-CN","en"),{numeric:true}) ||
    a.name.localeCompare(b.name,"en",{numeric:true});
  const year = car => Number(car.name.match(/^\d{4}/)?.[0] || 0);
  switch (resultSort.value) {
    case "name": return byName();
    case "newest": return year(b) - year(a) || byName();
    case "oldest": return year(a) - year(b) || byName();
    case "pi": return stockScore(b) - stockScore(a) || byName();
    default: return relevance(b) - relevance(a) || byName();
  }
}

function matches(car, row) {
  return matchesFacets(car) && matchesText(car,searchTerms(),[row?.event,car.note,car.rarity,
    row?.event && taskTextZh.titles?.[row.event],
    row?.series && "S" + row.series,row?.season && seasons[row.season],row?.season && localized(seasons[row.season])]
    .filter(Boolean).join(" "));
}

function dateRange(number, window) {
  const {start, end} = calendar.get(Number(number)).get(window);
  const short = time => new Date(time).toISOString().slice(5,10).replace("-", "/");
  return short(start) + "–" + short(end);
}

function nextUpdateAt(time) {
  const readClock = timestamp => Object.fromEntries(updateClock.formatToParts(timestamp)
    .filter(part => part.type !== "literal").map(part => [part.type,Number(part.value)]));
  const {year,month,day} = readClock(time);
  const localDay = new Date(Date.UTC(year,month - 1,day));
  const offset = (updateSchedule.weekday - localDay.getUTCDay() + 7) % 7;
  const atLocalTime = days => {
    const guess = Date.UTC(year,month - 1,day + days,updateSchedule.hour,updateSchedule.minute);
    const local = readClock(guess);
    const zoneOffset = Date.UTC(local.year,local.month - 1,local.day,local.hour,local.minute) - guess;
    return guess - zoneOffset;
  };
  const candidate = atLocalTime(offset);
  return candidate > time ? candidate : atLocalTime(offset + 7);
}

function refreshUpdateFooter() {
  const time = Date.now();
  const next = nextUpdateAt(time);
  const label = new Intl.DateTimeFormat(t("zh-CN","en-US"),{timeZone:updateSchedule.timeZone,
    year:"numeric",month:"long",day:"numeric",weekday:"long",hour:"2-digit",minute:"2-digit",hour12:false}).format(next);
  setLabel("#update-title",t("自动更新","Automatic updates"));
  setLabel("#update-summary",t("每周四 09:00（洛杉矶时间）核对赛季、任务、当周宝箱位置和实机图，以及车辆获取途径。",
    "Season rewards, tasks, the weekly chest location and screenshot, and car acquisition routes are checked every Thursday at 09:00 Los Angeles time."));
  setLabel("#update-next-label",t("下次资料核对","Next scheduled data check"));
  const output = $("#update-next");
  output.dateTime = new Date(next).toISOString();
  output.textContent = label + t("（洛杉矶时间）"," (Los Angeles time)");
  clearTimeout(updateFooterTimer);
  updateFooterTimer = setTimeout(refreshUpdateFooter,next - time + 100);
}

function windowState(number, window) {
  const {start, end} = calendar.get(Number(number)).get(window);
  if (now < start) return "upcoming";
  return now < end ? "live" : "ended";
}

function rewardState(row) {
  const state = windowState(row.series, row.season);
  if (row.kind === "Playlist History" && state === "ended") return "live";
  return state;
}

function expiredSeasonal(car) {
  if (car.routes !== "Seasonal") return false;
  const records = history.get(car.name);
  return records.some(row => rewardState(row) === "ended") &&
    records.every(row => rewardState(row) !== "live");
}

function acquisitionChannel(name) {
  if (["Collection Journal","Seasonal","Festival Playlist","Car Mastery"].includes(name)) {
    return t(routes[name],name === "Seasonal" ? "Festival Playlist" : name);
  }
  return localized(routes[name] || name);
}

function routeLabel(car) {
  const text = (car.routes || car.gameSource || "").split(", ").filter(Boolean).map(acquisitionChannel).join(" · ");
  if (car.pack) return [text, localized(routes[car.pack] || car.pack)].filter(Boolean).join(" · ");
  return text;
}

function statusFor(car) {
  const records = history.get(car.name);
  const playable = records.filter(row => rewardState(row) === "live" && row.kind !== "Community Gift");
  const permanent = car.routes && car.routes !== "Seasonal";
  if (car.promo) return "平台或地区促销资格";
  if (playable.some(row => row.kind === "Playlist History")) return "累计奖励仍可解锁";
  if (playable.length) return "当前可领";
  if (expiredSeasonal(car)) return "原活动已过期";
  if (permanent && car.routes.includes("Seasonal")) return "有其他获取渠道";
  if (car.routes === "Seasonal") return "等待已核实的获取窗口";
  return "";
}

function carPicture(car, rowForDetails = undefined) {
  const image = link(car.image || "https://forza.net/fh6cars", "", "car-image " + (car.imageKind ?? "thumb"));
  image.setAttribute("aria-label", t("查看 " + displayCarName(car) + " 图片","View photo of " + car.name));
  if (rowForDetails !== undefined) {
    image.tabIndex = -1;
    image.setAttribute("aria-label",t("查看 " + displayCarName(car) + " 详情","Details for " + displayCarName(car)));
    image.addEventListener("click",event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openVehicle(car,"guide",image.closest(".card")?.querySelector(".vehicle-action") || image,rowForDetails);
    });
  }
  image.append(node("span", "fallback", "查看车型资料"));
  if (car.image) {
    const picture = node("img");
    picture.alt = displayCarName(car);
    picture.loading = "lazy";
    picture.decoding = "async";
    picture.referrerPolicy = "no-referrer";
    picture.addEventListener("error", () => {
      if (car.backupImage && picture.src !== car.backupImage) {
        picture.src = car.backupImage;
        image.href = car.backupImage;
        image.classList.add("thumb");
      } else {
        picture.remove();
        image.href = "https://forza.net/fh6cars";
        image.classList.add("missing");
      }
    });
    picture.src = car.image;
    image.append(picture);
  } else {
    image.classList.add("missing");
  }
  return image;
}

function vehicleTabButton(car, tab, label, className = "small-action", row = null) {
  const button = node("button",className,label);
  button.type = "button";
  button.setAttribute("aria-haspopup","dialog");
  button.addEventListener("click",() => openVehicle(car,tab,button,row));
  return button;
}

function vehicleButton(car,row,label = t("查看详情","View details")) {
  if (row) return guideLink(label,row.series,row,"small-action guide-link vehicle-action");
  return vehicleTabButton(car,"guide",label,"small-action vehicle-action");
}

function tuningButton(car,row) {
  return vehicleTabButton(car,"tunes","查这款车的调教","small-action",row);
}

function auctionButton(car,row) {
  return vehicleTabButton(car,"auction","拍卖场怎么搜","small-action car-auction",row);
}

function carCard(car, row, view) {
  const card = node("article", "card");
  card.append(carPicture(car,row || null));
  const body = node("div", "body");
  let tag = car.class || car.gameClass;
  if (row?.points) tag = unlockThreshold(row);
  else if (row) tag = guideText("kinds",row.kind);
  else if (view === "quality") tag = "Rare · " + tag;
  else if (car.promo) tag = "促销／预购";
  if (tag) body.append(node("span", row?.points ? "card-tag tag-points" : "card-tag", tag));
  body.append(carNameHeading(car,"h4",""));
  if (row && !row.points && row.kind !== "Community Gift") body.append(node("p", "", guideText("titles",row.event)));
  const rollup = statusFor(car);
  if (row && row.kind !== "Community Gift") {
    const state = guideState(row);
    body.append(node("p", state.live ? "status" : "ended", state.label));
  } else if (!row && rollup) {
    body.append(node("p", expiredSeasonal(car) ? "ended" : "status", rollup));
  }
  const channels = routeLabel(car);
  if (!row && channels) body.append(node("p", "", channels));
  const actions = node("div", "guide-actions");
  actions.append(vehicleButton(car,row,row ? t("获取攻略","Unlock guide") : undefined));
  body.append(actions);
  card.append(body);
  return card;
}

function group(header, cars, rowAccessor, view, detail) {
  const section = node("section", "season");
  const title = node("h3", "", header);
  if (detail) title.append(node("span", "", detail));
  section.append(title);
  const grid = node("div", "cards");
  for (const car of cars) grid.append(carCard(data.cars[car.name], rowAccessor(car), view));
  section.append(grid);
  return section;
}

function seriesResults() {
  const records = currentView === "points" ? pointRewards : extraRewards;
  const visible = records.filter(row => {
    const selectedWindow = !season.value || season.value === row.season ||
      (season.value === "Current" && row.series === currentSeries && ["Series", currentSeason].includes(row.season));
    return (!series.value || Number(series.value) === row.series) && selectedWindow && matches(data.cars[row.name], row);
  });
  for (const [number, entry] of Object.entries(data.series)) {
    const rows = visible.filter(item => item.series === Number(number));
    if (!rows.length) continue;
    const section = node("section", "series");
    const heading = node("div", "series-head");
    heading.append(node("h2", "", "S" + number + " · " + seriesName(entry)), node("span", "dates",
      dateRange(number,"Series")));
    if (entry.calendar) heading.append(link(entry.calendar, "官方配图"));
    heading.append(link(entry.source, "赛季公告"));
    section.append(heading);
    for (const [window, label] of Object.entries(seasons)) {
      const current = rows.filter(item => item.season === window);
      if (current.length) section.append(group(label, current, item => item, currentView, dateRange(number, window)));
    }
    results.append(section);
  }
  return visible.length;
}

function carResults() {
  const mode = currentView;
  const justExpired = mode === "expired";
  const visible = allCars.filter(car => {
    const valid = justExpired ? expiredSeasonal(car) || car.promo : mode === "quality" ? car.rarity === "Rare" : car.hard;
    return valid && matchesRoute(car) && matches(car);
  });
  if (!visible.length) return 0;
  const sorted = visible.sort(compareCars);
  if (justExpired) {
    const promotions = sorted.filter(car => car.promo);
    const older = sorted.filter(car => expiredSeasonal(car));
    if (promotions.length) results.append(group("联名与预购", promotions, () => null, mode));
    if (older.length) results.append(group("原活动已过期", older, () => null, mode, "仅季节获取标签"));
  } else {
    results.append(group(mode === "quality" ? "稀有品质车辆" : "稀有获取车辆", sorted, () => null, mode));
  }
  return visible.length;
}

function rosterCard(car) {
  const card = node("article","card roster-card");
  card.append(carPicture(car,null));
  const body = node("div","body");
  body.append(carNameHeading(car,"h3","roster-name"));
  const meta = node("div","roster-car-meta");
  const pi = car.class?.replace(/^(\d+)\s+(\w+)$/,"$2 $1") || car.gameClass;
  if (pi) meta.append(node("span","pi-tag",pi));
  const channels = routeLabel(car);
  if (channels) meta.append(node("span","",channels));
  body.append(meta);
  const actions = node("div","guide-actions");
  const rewards = carGuides.get(tuneCarKey(car.name)) || [];
  const guide = rewards.find(row => guideState(row).live) || rewards.at(-1);
  actions.append(vehicleButton(car,guide));
  body.append(actions);
  card.append(body);
  return card;
}

function rosterResults() {
  const terms = searchTerms();
  const matching = [...carRoster.values()].filter(car => matchesFacets(car) && matchesRoute(car) && matchesText(car,terms));
  matching.sort(compareCars);
  setLabel("#result-count",t(`${matching.length} / ${carRoster.size} 款车辆`,`${matching.length} of ${carRoster.size} cars`));
  if (!matching.length) {
    results.append(node("p","empty",t("没有匹配的车型。试试其他车型名称或清除筛选。","No matching cars. Try another name or clear the filters.")));
    return;
  }
  const grid = node("div","roster-results" + (carDisplay.value === "list" ? " roster-list" : ""));
  for (const car of matching.slice(0,carLimit)) grid.append(rosterCard(car));
  results.append(grid);
  if (matching.length > carLimit) {
    const button = node("button","small-action results-more","显示更多车型");
    button.type = "button";
    button.addEventListener("click",() => {
      const next = carLimit;
      carLimit += 24;
      render();
      results.querySelectorAll(".roster-card")[next]?.scrollIntoView({block:"start"});
    });
    results.append(button);
  }
}

function tuneSearchLink(name) {
  return "https://www.bing.com/search?" + new URLSearchParams({q:"Forza Horizon 6 " + name + " tune share code"});
}

function tuneCategory(value) {
  const label = String(value || "").trim();
  if (Object.hasOwn(tuneDisciplines,label)) return label;
  const base = label.replace(/\s*\([^()]+\)$/,"");
  if (/^road(?: rac(?:e|ing))?$/i.test(base)) return "Road";
  if (/^street rac(?:e|ing)$/i.test(base)) return "Street";
  if (/^(?:dirt racing|rally)$/i.test(base)) return "Dirt";
  if (/^cross[ -]country$/i.test(base)) return "Cross Country";
  if (/^off[ -]?road$/i.test(base)) return "Offroad";
  if (/^(?:seasonal )?drift$/i.test(base)) return "Drift";
  if (/^drag(?: rac(?:e|ing))?$/i.test(base)) return "Drag";
  if (/^pr stunts?$/i.test(base)) return "PR Stunts";
  return "Unknown";
}

function tuneCategoryLabel(category) {
  if (category === "Unknown") return category;
  if (category === "Race") return t("竞速（类型未注明）","Racing (type unspecified)");
  if (category === "Cross Country / Offroad") return t("越野／非铺装",category);
  return localized(tuneDisciplines[category] || category);
}

function buildDisplayedTunes() {
  const buildsByCar = new Map([...tunedCars].map(([key,builds]) => [key,[...builds]]));
  const reviewedTuneRecords = recommendationRecords.filter(record =>
    Object.hasOwn(tuneEvidenceRanks,record.evidenceLevel) && /^https:\/\//i.test(record.sourceUrl || ""));
  for (const record of reviewedTuneRecords) {
    const key = tuneCarKey(record.car || "");
    const code = recommendationCode(record.code);
    const className = recommendationClass(record.class);
    const discipline = tuneCategory(record.discipline);
    if (!tuneRoster.has(key) || !code || !className || (discipline === "Unknown" && !verifiedTunePublisher(record))) continue;
    if (!buildsByCar.has(key)) buildsByCar.set(key,[]);
    const builds = buildsByCar.get(key);
    const index = builds.findIndex(build =>
      build.code === code && build.class === className && tuneCategory(build.discipline) === discipline);
    const known = index >= 0 ? builds[index] : builds.find(build => build.code === code && build.class === className);
    const rank = tuneEvidenceRanks[record.evidenceLevel];
    const reference = {url:record.sourceUrl,name:record.title || record.sourceAuthor || new URL(record.sourceUrl).hostname};
    const references = [...(known?.references || [])];
    if (!references.some(item => item.url === reference.url)) references.push(reference);
    if (record.originalUrl?.startsWith("https://") && !references.some(item => item.url === record.originalUrl)) {
      references.push({url:record.originalUrl,name:record.originalName});
    }
    const tune = rank < (known?.evidenceRank || 0) ? {...known,references} : {
      ...known,
      code,
      class:className,
      discipline,
      pi:record.pi ?? known?.pi,
      tuner:record.tuner || record.creator || known?.tuner,
      drive:record.drive || known?.drive,
      tire:recommendationTire(record.tire) || known?.tire,
      details:record.details || known?.details,
      detailsEn:record.detailsEn || known?.detailsEn,
      originalPublisher:record.originalPublisher || known?.originalPublisher,
      evidenceRank:rank,
      evidenceZh:record.evidenceZh,
      evidenceEn:record.evidenceEn,
      sources:known?.sources || [],
      references
    };
    if (index < 0) builds.push(tune);
    else builds[index] = tune;
  }
  return new Map([...buildsByCar].map(([key,builds]) => [key,selectTunePicks(builds)]));
}

function verifiedTunePublisher(tune) {
  const publisher = tune.originalPublisher;
  const tuner = String(tune.tuner || "").trim().toLowerCase();
  if (tuner && String(publisher?.tuner || "").trim().toLowerCase() === tuner &&
      Number.isInteger(publisher.followers) && publisher.followers >= unknownTuneMinFollowers &&
      /^https:\/\//i.test(publisher.profileUrl || "") && /^https:\/\//i.test(publisher.sourceUrl || "")) {
    return publisher;
  }
  return null;
}

function verifiedTuneCommunityFeedback(tune) {
  const feedback = tune.communityFeedback;
  // The count is for distinct players reporting positive results on the original post for this share code.
  return Number.isInteger(feedback?.positiveReviews) && feedback.positiveReviews >= unknownTuneMinCommunityReviews &&
    /^https:\/\//i.test(feedback.url || "") ? feedback : null;
}

function hasTuneEvidence(tune) {
  if (tuneCategory(tune.discipline) === "Unknown") {
    const popular = hasTuneVotes(tune) && tune.votes >= unknownTuneMinVotes &&
      tune.sources?.some(index => /^https:\/\//i.test(tuneData.sources[index]?.url || ""));
    return Boolean(popular || verifiedTunePublisher(tune) || verifiedTuneCommunityFeedback(tune));
  }
  return tune.featured || tune.creatorPick || tune.mentions > 1 || tune.evidenceRank > 0 ||
    tune.sources?.some(index => tuneData.sources[index]?.curated);
}

function compareTuneEvidence(a,b) {
  return Number(Boolean(b.featured)) - Number(Boolean(a.featured)) ||
    (b.mentions || 0) - (a.mentions || 0) ||
    (b.evidenceRank || 0) - (a.evidenceRank || 0) ||
    Number(Boolean(b.creatorPick)) - Number(Boolean(a.creatorPick)) ||
    Number(Number.isInteger(b.pi)) - Number(Number.isInteger(a.pi)) ||
    a.code.localeCompare(b.code);
}

function hasTuneVotes(tune) {
  return Boolean(tune.voteSource) && Number.isInteger(tune.votes) && tune.votes >= 0;
}

function selectTunePicks(builds) {
  const groups = new Map();
  for (const tune of builds) {
    if (!/^\d{9}$/.test(tune.code) || !tuneClasses.includes(tune.class) || !hasTuneEvidence(tune)) continue;
    const key = tune.class + "|" + tuneCategory(tune.discipline);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(tune);
  }
  return [...groups.values()].map(group => {
    const leaders = new Map();
    const communityLeaders = new Map();
    for (const tune of group) {
      const unknown = tuneCategory(tune.discipline) === "Unknown";
      const feedback = unknown ? verifiedTuneCommunityFeedback(tune) : null;
      if (feedback) {
        const platform = new URL(feedback.url).hostname;
        const current = communityLeaders.get(platform);
        if (!current || feedback.positiveReviews > current.communityFeedback.positiveReviews ||
            (feedback.positiveReviews === current.communityFeedback.positiveReviews && compareTuneEvidence(tune,current) < 0)) {
          communityLeaders.set(platform,tune);
        }
      }
      if (!hasTuneVotes(tune) || tune.votes === 0 || (unknown && tune.votes < unknownTuneMinVotes)) continue;
      const key = tune.voteSource + "|" + (tune.metric || "votes");
      const current = leaders.get(key);
      if (!current || tune.votes > current.votes ||
          (tune.votes === current.votes && compareTuneEvidence(tune,current) < 0)) {
        leaders.set(key,tune);
      }
    }
    // Vote totals are comparable only within the same site and metric.
    const ranked = leaders.size ? [...leaders.values()] : communityLeaders.size ? [...communityLeaders.values()] : group;
    return ranked.sort(compareTuneEvidence)[0];
  });
}

function sortTunes(a,b) {
  return tuneClasses.indexOf(a.class) - tuneClasses.indexOf(b.class) ||
    Number(tuneCategory(a.discipline) === "Unknown") - Number(tuneCategory(b.discipline) === "Unknown") ||
    Number(hasTuneVotes(b) && b.votes > 0) - Number(hasTuneVotes(a) && a.votes > 0) ||
    compareTuneEvidence(a,b);
}

function tuneClassCoverage(builds) {
  const known = new Set(builds.map(build => build.class));
  return tuneClasses.filter(level => known.has(level));
}

function tunesWithClassPreview(builds) {
  const ranked = [...builds].sort(sortTunes);
  const preview = new Set();
  const seen = new Set();
  for (const build of ranked) {
    if (!tuneClasses.includes(build.class) || seen.has(build.class)) continue;
    seen.add(build.class);
    preview.add(build);
  }
  return [...preview,...ranked.filter(build => !preview.has(build))];
}

function tuneCoverageLabel(classes) {
  const count = classes.length;
  const label = t(count + " 个等级",count + (count === 1 ? " class" : " classes"));
  return label + (count ? " · " + classes.join(" / ") : "");
}

async function copyText(value, button, label) {
  const dialog = button.closest("dialog");
  let copied = false;
  try {
    await navigator.clipboard.writeText(value);
    copied = true;
  } catch {
    const field = node("textarea", "tune-feedback");
    field.value = value;
    (dialog || document.body).append(field);
    field.select();
    try { copied = document.execCommand("copy"); }
    catch { copied = false; }
    field.remove();
    button.focus();
  }
  button.textContent = localized(copied ? "已复制" : "请手动复制");
  const feedback = dialog?.querySelector("[aria-live]") || $("#copy-feedback");
  feedback.textContent = copied ? t(label + "已复制。",localized(label) + " copied.") :
    t("可以选中" + label + "手动复制。","Select " + localized(label) + " to copy it manually.");
}

function tuneCard(tune, showPopularity = true, sourceItems = []) {
  const card = node("article", "card tune-card");
  const title = node("h3");
  const category = tuneCategory(tune.discipline);
  title.append(node("span", "tune-class", tune.class ? [tune.class,tune.pi].filter(Boolean).join(" ") : "等级未公开"));
  title.append(node("span","tune-discipline",tuneCategoryLabel(category)));
  card.append(title);
  const codeRow = node("div","tune-code-row");
  codeRow.append(node("code","",tune.code.match(/.{3}/g).join(" ")));
  const copy = node("button","copy-code","复制调教码");
  copy.type = "button";
  copy.addEventListener("click",() => copyText(tune.code,copy,"调教码"));
  codeRow.append(copy);
  card.append(codeRow);
  if (tune.tuner) card.append(node("p", "tune-meta", t("调教作者 ","Tuner ") + tune.tuner));

  const drive = t(drivetrainNames[tune.drive] || tune.drive,tune.drive);
  const notes = t(tune.details || tune.detailsEn,tune.detailsEn || localized(tune.details));
  const features = [localized(drive),localized(tireNames[tune.tire] || tune.tire),notes].filter(Boolean);
  if (features.length) card.append(node("p","tune-notes",features.join(" · ")));
  const community = category === "Unknown" ? verifiedTuneCommunityFeedback(tune) : null;
  const publisher = category === "Unknown" ? verifiedTunePublisher(tune) : null;
  if (showPopularity) {
    const popularity = hasTuneVotes(tune)
      ? localized(tune.voteSource) + " · " + tune.votes + localized(voteUnits[tune.metric] || voteUnits.votes)
      : t("热度未公开","Popularity unavailable");
    const evidence = tune.featured ? t("Forza 官方精选","Forza featured") :
      tune.mentions > 1 ? t(tune.mentions + " 份公开调教表收录","Listed in " + tune.mentions + " public tune sheets") :
        t(tune.evidenceZh || tune.evidenceEn,tune.evidenceEn || tune.evidenceZh);
    const communityLabel = community ? t(community.positiveReviews + " 位玩家实测好评",
      community.positiveReviews + " positive player reports") : "";
    const publisherLabel = publisher ? t("作者发布 · " + publisher.followers.toLocaleString("zh-CN") + " 位关注者",
      "Published by the tuner · " + publisher.followers.toLocaleString("en") + " followers") : "";
    card.append(node("p","tune-rank",[evidence,communityLabel,publisherLabel,popularity].filter(Boolean).join(" · ")));
  }

  const links = [...sourceItems];
  const sources = tune.sources.map(index => tuneData.sources[index]).filter(Boolean);
  if (community) sources.push({url:community.url,name:t("社群原帖与好评","Original community post and reviews")});
  if (publisher) sources.push({url:publisher.sourceUrl,name:t("作者原帖","Original publication")},
    {url:publisher.profileUrl,name:t("作者主页","Creator profile")});
  const seenUrls = new Set();
  for (const source of [...sources,...(tune.references || [])]) {
    if (seenUrls.has(source.url)) continue;
    seenUrls.add(source.url);
    links.push(link(source.url,source.name));
  }
  if (links.length) card.append(sourceDisclosure(links));
  return card;
}

function sourceDisclosure(items) {
  const details = node("details","source-links");
  details.append(node("summary","",t("资料来源","Sources")),...items);
  return details;
}

function tuneResults() {
  const tokens = searchTerms();
  const specificFilters = tuneClass.value || tuneDiscipline.value || tuneEvidence.value;
  const visible = [];
  for (const [key,car] of tuneRoster) {
    if (!matchesFacets(car,false)) continue;
    const carMatches = matchesText(car,tokens);
    const builds = displayedTunes.get(key) || [];
    const filtersMatch = tune => (!tuneClass.value || tune.class === tuneClass.value) &&
      (!tuneDiscipline.value || tuneCategory(tune.discipline) === tuneDiscipline.value) &&
      (tuneEvidence.value !== "votes" || hasTuneVotes(tune)) &&
      (tuneEvidence.value !== "featured" || tune.featured);
    const matched = builds.filter(tune => filtersMatch(tune) && (carMatches ||
      matchesText(car,tokens,[tune.code,tune.tuner,tune.details,tune.detailsEn,localized(tune.details),tune.discipline,tune.class,tune.pi,
        tune.class && tune.pi && tune.class + tune.pi,tuneCategoryLabel(tuneCategory(tune.discipline))].filter(Boolean).join(" "))));
    if (matched.length || (carMatches && !specificFilters)) {
      visible.push({car,builds:tunesWithClassPreview(matched),classes:tuneClassCoverage(builds)});
    }
  }
  visible.sort((a,b) => resultSort.value ? compareCars(a.car,b.car) :
    relevance(b.car) - relevance(a.car) ||
    Number(Boolean(b.builds.length)) - Number(Boolean(a.builds.length)) ||
    compareCars(a.car,b.car));
  const tableCount = visible.reduce((total,item) => total + item.builds.length,0);
  setLabel("#result-count",t(`找到 ${visible.length} 款车型 · ${tableCount} 条调教`,`${visible.length} cars · ${tableCount} tunes`));
  if (!specificFilters && !tokens.length) {
    const withTunes = visible.filter(item => item.builds.length).length;
    const withoutTunes = visible.length - withTunes;
    results.append(node("p","guide-context",t(
      withTunes + " 款车有可信来源的调教 · " + withoutTunes + " 款车暂未找到可信来源的调教",
      withTunes + " cars with sourced tunes · " + withoutTunes + " awaiting a reliably sourced tune")));
  }
  for (const {car,builds,classes} of visible.slice(0,tuneLimit)) {
    const section = node("section","tune-section");
    const heading = node("div","series-head");
    if (car.image) heading.append(carPicture(car));
    heading.append(carNameHeading(car,"h2",""),node("span","dates",builds.length ? t(builds.length + " 条调教",builds.length + " tunes") : ""));
    section.append(heading);
    if (builds.length) {
      section.append(node("p","guide-context",tuneCoverageLabel(classes)));
      const grid = node("div","cards tune-grid");
      const previewCount = tuneClassCoverage(builds).length;
      for (const tune of builds.slice(0,previewCount)) grid.append(tuneCard(tune));
      section.append(grid);
      if (builds.length > previewCount) {
        const allTunes = t("展开同级其他用途","Show other uses in these classes");
        const expand = node("button","tune-more",allTunes);
        expand.type = "button";
        expand.setAttribute("aria-expanded","false");
        expand.addEventListener("click",() => {
          const show = expand.getAttribute("aria-expanded") !== "true";
          if (show) for (const tune of builds.slice(previewCount)) grid.append(tuneCard(tune));
          else [...grid.children].slice(previewCount).forEach(card => card.remove());
          expand.setAttribute("aria-expanded",String(show));
          expand.textContent = show ? localized("收起调教") : allTunes;
        });
        section.append(expand);
      }
    } else {
      section.append(node("p","tune-empty",t("暂未找到有可信来源的公开调教。","No reliably sourced public tune found yet.")));
    }
    results.append(section);
  }
  if (visible.length > tuneLimit) {
    const more = node("button","tune-more","显示更多车型");
    more.type = "button";
    more.addEventListener("click",() => {
      const next = tuneLimit;
      tuneLimit += 12;
      render();
      results.querySelectorAll(".tune-section")[next]?.scrollIntoView({block:"start"});
      results.querySelector(".tune-show-more")?.focus({preventScroll:true});
    });
    more.classList.add("tune-show-more");
    results.append(more);
  }
  if (!visible.length) results.append(node("p","empty","没有符合筛选条件的调教。可切换等级、用途或搜索其他车型。"));
  const help = node("p","tune-footer","在游戏中切换到同款车，打开「升级与调教 → 查找调教设置 → 分享代码」，输入 9 位数字。");
  help.append(link("https://support.forza.net/hc/en-us/articles/54196710794771-Forza-Horizon-6-Creative-Hub-FAQ","Forza 创作中心说明"));
  results.append(help);
}

function guideKey(row) {
  return [row.series, row.season.toLowerCase(), normalize(row.kind), normalize(row.event), normalize(row.name)].join("-");
}

function guideHash(number, row) {
  const params = new URLSearchParams({guide:String(number || "all")});
  if (row) params.set("reward",guideKey(row));
  return "#" + params.toString();
}

function guideLink(label, number, row, className) {
  const anchor = node("a",className,label);
  anchor.href = guideHash(number,row);
  if (row) {
    anchor.setAttribute("aria-haspopup","dialog");
    anchor.addEventListener("click",event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openVehicle(data.cars[row.name],"guide",anchor,row);
    });
  }
  return anchor;
}

function readGuideRoute(scroll = false) {
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (!params.has("guide")) return false;
  const number = Number(params.get("guide"));
  guideSeries = data.series[number] ? number : 0;
  const row = guideLookup.get(params.get("reward"));
  guideDetail = row?.series === guideSeries ? row : null;
  series.value = guideSeries ? String(guideSeries) : "";
  season.value = guideType.value = query.value = makeFilter.value = "";
  setView("guide");
  if (scroll) {
    results.focus({preventScroll:true});
    results.scrollIntoView({block:"start"});
  }
  return true;
}

function openGuide(number) {
  const hash = guideHash(number);
  if (window.location.hash === hash) readGuideRoute(true);
  else window.location.hash = hash;
}

function unlockThreshold(row) {
  if (row.kind === "Permanent Mission") return row.points ? row.points + t(" 漂移日志分"," Drift Journal points") : localized("常驻任务");
  if (row.kind === "Playlist History") return row.points + t(" 累计积分"," lifetime points");
  return row.points ? row.points + t(" 分"," pts") : guideText("kinds",row.kind);
}

function guideState(row) {
  if (row.kind === "Permanent Mission") return {live:true,label:"常驻可做"};
  if (row.kind === "Community Gift") return {live:false,label:"领取资格以游戏消息为准"};
  const state = rewardState(row);
  return {live:state === "live",label:state === "live" ? (row.kind === "Playlist History" ? "仍可解锁" : "本期可获取") :
    state === "upcoming" ? "尚未开始" : "原活动已结束"};
}

function guideText(field, value) {
  const raw = value?.trim();
  if (!raw) return "";
  if (uiLanguage === "en") {
    return localized(field === "kinds" ? guideEventNames[raw] || raw : raw);
  }
  const translation = taskTextZh[field]?.[raw];
  if (typeof translation === "string" && translation) return translation;
  if (field === "kinds") return guideEventNames[raw] || "其他活动";
  if (/\p{Script=Han}/u.test(raw) || /^#[A-Za-z0-9_]+$/.test(raw)) return raw;
  const vehicle = carRoster.get(tuneCarKey(raw));
  if (vehicle) return displayCarName(vehicle);
  return {titles:"任务名称待核对",requirements:"任务条件请以游戏内活动卡为准。",
    courses:"中文路线待核对",instructions:"中文操作说明待核对"}[field] || raw;
}

function guideSteps(row) {
  const pointPath = t("获得黄色腕带后，进入「暂停 → 生涯 → 嘉年华游戏列表」。",
    "After earning the yellow wristband, open Pause → Campaign → Festival Playlist.");
  switch (row.kind) {
    case "Series Reward":
      return [pointPath,
        t(`打开 S${row.series} 的赛季总奖励，在夏、秋、冬、春的季节活动里累计 ${row.points} 分。单周拿到周奖励后，积分仍计入赛季总计。`,`Open the S${row.series} series rewards and earn ${row.points} points across summer, autumn, winter, and spring. Points still count toward the series total after claiming a weekly reward.`),
        "每周可从每周挑战、拍照、寻宝、特技和锦标赛累积分。打开任务清单查看当期要求。",
        "达到门槛后回到该赛季总积分奖励卡，确认领取和入库。"];
    case "Season Reward":
      return [pointPath,
        t(`切换到「S${row.series} · ${seasons[row.season]}」，在该周完成任务凑到 ${row.points} 分。`,`Switch to S${row.series} · ${localized(seasons[row.season])} and complete enough events that week to earn ${row.points} points.`),
        "先查看可以直接完成的拍照、寻宝和特技，再用锦标赛或其他活动补足。需要联网的项目会在任务卡标明。",
        "回到该周的积分奖励卡确认入库。"];
    case "Championship":
      return [pointPath,
        t(`找到「${guideText("titles",row.event)}」锦标赛，从任务卡前往第一站，选择符合组别和等级的车。`,`Find the ${row.event} championship. Open its tile, head to the first race, and choose a car that meets the category and class requirements.`),
        row.series >= 7 ? "单人可在设置中选择 Drivatar 难度。跑完整套赛事，并在最后的积分榜排名第一。" :
          "按该期任务卡要求设置难度。跑完整套赛事，并在最后的积分榜排名第一。",
        "等待整套锦标赛结算，然后查看车辆奖励。"];
    case "Horizon Life - The Trial":
      return [pointPath,
        t("获得金色腕带后，联机加入本期「终极考验」。","After earning the Horizon Legend wristband, join this week's Trial online."),
        "选满足任务卡组别和等级的车。比赛是 6 对 6，按队伍每轮总得分结算，三轮先赢两轮。",
        "队伍获胜并完成结算后查看奖励车。"];
    case "Playlist History":
      return [pointPath,
        t("在嘉年华游戏列表中打开历史记录，核对当前跨赛季累计积分。","Open History → Playlist History to check your career playlist points."),
        t(`在开放的嘉年华游戏列表中完成活动。累计达到 ${row.points} 分后打开对应里程碑确认领奖。`,`Complete events in any active Festival Playlist season. Once you have ${row.points} cumulative points, open the milestone to claim the reward.`)];
    case "Community Gift":
      return row.guide ? [] : ["打开「暂停 → 我的地平线 → 消息中心 → 礼物」。找到对应活动，按照原通知领取并查看奖励内容。"];
    case "Permanent Mission":
      return row.steps;
    default:
      if (row.guide) return [];
      if (row.kind.startsWith("Horizon Play")) return [pointPath,
        t(`打开联机活动，加入「${guideText("kinds",row.kind)}」队列，按任务卡条件完成。`,`Open Horizon Play, join the ${localized(guideEventNames[row.kind] || row.kind)} queue, and complete the event tile requirements.`),
        "完成活动结算后回到同一张任务卡确认车辆奖励。"];
      return [pointPath,t(`打开「${guideText("titles",row.event)}」活动卡并按条件完成，等待结算后查看奖励。`,`Open the ${row.event} tile, meet the requirements, and check the reward after results are counted.`)];
  }
}

function guideCrumbs(number, row) {
  const bar = node("nav","guide-crumbs");
  bar.setAttribute("aria-label",localized("获取攻略导航"));
  bar.append(guideLink("所有赛季"));
  if (number) {
    bar.append(node("span","","/"));
    const label = "S" + number + " · " + seriesName(data.series[number]);
    bar.append(row ? guideLink(label,number) : node("span","",label));
  }
  if (row) bar.append(node("span","","/"),node("span","",displayCarName(data.cars[row.name])));
  return bar;
}

function guideTasks(parent, number, window) {
  const archive = data.guideWeeks?.[number];
  if (!archive) return;
  const section = node("section","guide-section");
  section.append(node("h3","","当期任务清单"));
  const windows = window === "Series" ? Object.keys(seasons) : [window,"Series"];
  for (const key of windows) {
    const rows = archive[key];
    if (!rows?.length) continue;
    const details = node("details","guide-tasks");
    details.open = key === "Series";
    const heading = key === "Series" ? guideText("kinds","Monthly Rivals") : localized(seasons[key]);
    details.append(node("summary","",heading + " · " + rows.length + t(" 项"," events")));
    const tasks = node("ul","guide-task-list");
    for (const [kind,name,requirement,course] of rows) {
      const row = node("li");
      const kindLabel = guideText("kinds",kind);
      row.append(node("strong","",guideText("titles",name) || kindLabel)," ",node("span","task-kind",kindLabel));
      const monthlyCar = kind === "Monthly Rivals" && carRoster.get(tuneCarKey(requirement || ""));
      const cleanLap = taskTextZh.terms?.[`Set a clean Rivals time at ${name}`];
      const goal = monthlyCar ? t(cleanLap ? `驾驶指定的 ${displayCarName(monthlyCar)}，${cleanLap}。` :
        `使用指定车辆 ${displayCarName(monthlyCar)} 跑出一个有效圈。`,
        `Set a clean lap in the provided ${monthlyCar.name}.`) : guideText("requirements",requirement);
      if (goal) row.append(node("p","",goal));
      if (course && course !== name) row.append(node("p","",guideText("courses",course)));
      const advice = data.guideAdvice?.[number]?.[key]?.[name];
      if (advice) {
        const practical = node("details","guide-task-advice");
        practical.append(node("summary","",t("实战建议","How to complete it")),weekAdvicePanel(advice));
        row.append(practical);
      }
      tasks.append(row);
    }
    details.append(tasks);
    section.append(details);
  }
  if (section.children.length > 1) {
    const checked = data.guideWeekSources?.[number];
    const citations = windows.flatMap(key => checked?.[key] || []);
    guideSources(section,[["历周赛事卡与截图","https://forza.labsgg.com/series/details"],...citations]);
    parent.append(section);
  }
}

function guideSection(parent, title) {
  const section = node("section","guide-section");
  section.append(node("h3","",title));
  parent.append(section);
  return section;
}

function guideSources(parent, items) {
  const sources = node("p","guide-source-links");
  for (const [label,url] of items) sources.append(link(url,typeof label === "string" ? label : t(label.zh,label.en)));
  parent.append(sources);
}

function guidePointPlan(parent, row, expandMatching = true) {
  const plans = data.guidePlans?.[row.series];
  const targetWindow = row.season === "Series" ? (row.series === currentSeries && plans?.[currentSeason] ?
    currentSeason : Object.keys(plans || {}).at(-1)) : row.season;
  const plan = plans?.[targetWindow];
  if (!plan) return;
  const section = guideSection(parent,row.season === "Series" ?
    t(seasons[targetWindow] + "参考拿分路线",localized(seasons[targetWindow]) + " points route") : "参考拿分路线");
  if (row.season === "Series" && plan.seriesNote) section.append(node("p","",guideText("instructions",plan.seriesNote)));
  if (plan.note) section.append(node("p","guide-context",guideText("instructions",plan.note)));
  for (const [points,title,indices] of plan.plans) {
    const container = node("details","guide-plan");
    container.open = expandMatching && row.season !== "Series" && points === row.points && !title.includes("联机");
    container.append(node("summary","",title));
    const checklist = node("ol");
    for (const index of indices) {
      const [score,name,instruction,url] = plan.steps[index];
      const step = node("li");
      step.append(node("strong","",guideText("titles",name) + " · " + score + t(" 分"," pts")),
        node("div","",guideText("instructions",instruction)));
      if (url) step.append(link(url,"查看位置图"));
      checklist.append(step);
    }
    container.append(checklist);
    section.append(container);
  }
  guideSources(section, plan.links);
}

function guideAlternatives(parent, car, row) {
  const section = guideSection(parent,"其他获取方式");
  const alternatives = (car.routes || "").split(", ").filter(item => item && item !== "Seasonal");
  const sameCar = guideRecordList.filter(item => item !== row && item.name === row.name);
  if (alternatives.length) section.append(node("p","",t("官方车型表还列有 ","Also listed in the official roster: ") +
    alternatives.map(acquisitionChannel).join(t("、",", ")) + t("。",".")));
  if (row.guide?.auction) {
    section.append(node("p","",row.guide.auction));
    guideSources(section,[["Forza 拍卖场说明",auctionRulesUrl]]);
  }
  if (car.note) {
    section.append(node("p","",car.note));
    if (car.noteLink) guideSources(section,[["来源",car.noteLink]]);
  }
  if (sameCar.length) {
    const list = node("ul");
    for (const item of sameCar) {
      const entry = node("li");
      entry.append(guideLink(
        `S${item.series} ${localized(seasons[item.season])} · ${unlockThreshold(item)} · ${localized(guideState(item).label)}`,item.series,item));
      list.append(entry);
    }
    section.append(list);
  }
  if (!alternatives.length && !car.note && !sameCar.some(item => guideState(item).live)) {
    section.append(node("p","guide-context",t("若该活动已结束，可在「收集簿 → 探索日本 → 车辆收藏」选中车型，查看游戏当前列出的获取方式。",
      "If the event has ended, select the car in Collection Journal → Discover Japan → Car Collection to check its current acquisition routes.")));
  }
  guideSources(section,[["官方车型获取表","https://forza.net/fh6cars"]]);
}

function appendDetailSources(panel, extra = [], row = null) {
  const sources = new Map(extra.map(([label,url]) => [url,label]));
  for (const cluster of panel.querySelectorAll(".guide-source-links")) {
    for (const anchor of cluster.querySelectorAll("a")) sources.set(anchor.href,anchor.textContent);
    cluster.remove();
  }
  if (!sources.size && !row) return;
  const footer = node("details","guide-tasks vehicle-sources");
  footer.append(node("summary","",t("资料来源","Sources")));
  const links = node("p","source-links");
  for (const [url,label] of sources) links.append(link(url,label));
  if (row) links.append(link(guideHash(row.series,row),t("此攻略的独立链接","Direct link to this guide")));
  footer.append(links);
  panel.append(footer);
}

function buildGuideDetail(row, compact = false) {
  const car = carRoster.get(tuneCarKey(row.name)) || data.cars[row.name];
  const state = guideState(row);
  const page = node("article",compact ? "guide-detail vehicle-detail" : "guide-detail");
  if (!compact) page.append(guideCrumbs(row.series,row));
  const identity = node("div",compact ? "vehicle-guide-meta" : "guide-id");
  identity.append(node("span","card-tag",`S${row.series} · ${localized(seasons[row.season])} · ${guideText("kinds",row.kind)}`),
    node("span","guide-status " + (state.live ? "live" : ""),state.label));
  if (!compact) identity.insertBefore(carNameHeading(car,"h2",""),identity.lastElementChild);
  const time = row.kind === "Permanent Mission" ? t("常驻 · 自 S" + row.series + " 加入","Permanent since S" + row.series) :
    row.kind === "Playlist History" ? localized("跨赛季累计") : row.kind === "Community Gift" ? localized("查看原活动领取条件") : dateRange(row.series,row.season);
  identity.append(node("p","",time + " · " + unlockThreshold(row)));
  const stock = [car.make && t("车厂 " + (gameIdentity(car)?.makeZh || car.make),"Make " + car.make),
    car.class && t("原厂 ","Stock ") + car.class.replace(/^(\d+)\s+(\w+)$/,"$2 $1")].filter(Boolean);
  if (!compact && stock.length) identity.append(node("p","",stock.join(" · ")));
  if (!compact && !["Playlist History","Permanent Mission","Community Gift"].includes(row.kind)) {
    const end = calendar.get(row.series).get(row.season).end;
    const local = new Intl.DateTimeFormat(t("zh-CN","en-US"),{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false,
      timeZone:"America/Los_Angeles"}).format(end);
    identity.append(node("p","guide-context",t((state.live ? "本期截止 " : "活动截止 ") + local + "（洛杉矶时间）",
      (state.live ? "Ends " : "Ended ") + local + " (Los Angeles time)")));
  }
  if (compact) page.append(identity);
  else {
    const hero = node("div","guide-top");
    const actions = node("div","guide-actions");
    actions.append(auctionButton(car,row),tuningButton(car,row));
    identity.append(actions);
    hero.append(carPicture(car),identity);
    page.append(hero);
  }

  if (!compact && row.guide?.auction) guideAlternatives(page,car,row);
  const seasonalMethod = (car.routes || "").split(", ").includes("Seasonal") && isPlaylistReward(row);
  const how = guideSection(page, seasonalMethod ? t("嘉年华游戏列表获取方式","Festival Playlist acquisition") :
    state.live || row.kind === "Community Gift" ? "如何获得" : "原活动获取步骤");
  const steps = node("ol");
  for (const step of guideSteps(row).concat(row.guide?.steps || [])) steps.append(node("li","",step));
  if (steps.children.length) how.append(steps);
  const meta = node("dl","guide-meta");
  const activity = !["Series Reward","Season Reward","Playlist History","Community Gift"].includes(row.kind)
    ? guideText("titles",row.event) : "";
  const requirement = row.requirement && !["Community Gift","Playlist History"].includes(row.kind)
    ? guideText("requirements",row.requirement) : "";
  for (const [label,value] of [["活动名称",activity],["参加条件",requirement],["赛事路线",guideText("courses",row.route)]]) {
    if (value) meta.append(node("dt","",label),node("dd","",value));
  }
  if (meta.children.length) how.append(meta);
  if (row.detail) how.append(node("p","guide-context",row.detail));
  const urls = [["官方活动档案",guideArchive],["赛季公告",data.series[row.series].source]];
  if (row.kind === "Horizon Life - The Trial") urls.push(["终极考验资格","https://forza.net/news/forza-horizon-6-series-2"]);
  urls.push(...(row.guide?.links || row.links || []));
  guideSources(how,urls);

  if (row.kind === "Series Reward" || row.kind === "Season Reward") {
    guidePointPlan(page,row,!compact);
    guideTasks(page,row.series,row.season);
  }
  appendAcquisitionMethods(page,car,row);
  if (compact) {
    const alternatives = node("details","guide-tasks");
    alternatives.append(node("summary","",t("其他获取途径","Other acquisition routes")));
    guideAlternatives(alternatives,car,row);
    page.append(alternatives);
  } else if (!row.guide?.auction) guideAlternatives(page,car,row);
  appendDetailSources(page,[],compact ? row : null);
  return page;
}

function renderGuideDetail(row) {
  results.append(buildGuideDetail(row));
}

function scrollToWeekSection(target) {
  if (getComputedStyle(target).display === "contents") target = [...target.children].find(child => child.getClientRects().length) || target;
  const heading = target.querySelector("h3");
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
  }
  target.scrollIntoView({block:"start",behavior:"auto"});
}

let pendingWeekSection = null;

function openWeek(section) {
  pendingWeekSection = section || null;
  resetResultLimits();
  setView("week");
}

function captureScrollState() {
  const state = {y:window.scrollY,anchor:null};
  if (currentView === "week") {
    for (const section of results.querySelectorAll("[data-week-section],[data-week-item]")) {
      if (!section.getClientRects().length) continue;
      const top = section.getBoundingClientRect().top;
      if (top <= 150) state.anchor = {id:section.dataset.weekItem || section.dataset.weekSection,item:Boolean(section.dataset.weekItem),top};
    }
  }
  return state;
}

function restoreScrollState(state) {
  if (!state) return;
  const section = state.anchor && results.querySelector(state.anchor.item ? `[data-week-item="${state.anchor.id}"]` : `[data-week-section="${state.anchor.id}"]`);
  const top = section ? window.scrollY + section.getBoundingClientRect().top - state.anchor.top : state.y;
  window.scrollTo({top,behavior:"instant"});
}

function heroMetric(list, label, value, className = "") {
  const box = node("div","stage-metric" + (className ? " " + className : ""));
  const output = node("dd","",value);
  box.append(node("dt","",label),output);
  list.append(box);
  return output;
}
