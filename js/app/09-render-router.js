function render() {
  const isHome = currentView === "home";
  const isSeries = ["points", "events"].includes(currentView);
  const isTunes = currentView === "tunes";
  const isLiveries = currentView === "liveries";
  const isRankings = currentView === "rankings";
  const isGuide = currentView === "guide";
  const isRecommendations = currentView === "recommend";
  const isRoster = currentView === "cars";
  const isWeek = currentView === "week";
  const isAftermarket = currentView === "aftermarket";
  const catalogViews = ["cars","expired","rare","quality"];
  const isGuideList = isGuide && !guideDetail;
  const listViews = catalogViews.includes(currentView);
  $(".workspace-heading").hidden = isHome || isWeek || isAftermarket || isRankings;
  $(".result-line").hidden = isHome || isWeek || isAftermarket || isRankings;
  $(".toolbar").hidden = isHome || isWeek || isAftermarket || isRankings;
  showHomeMap(isHome);
  query.hidden = isHome || isWeek || isRankings || (isGuide && !isGuideList);
  $(".search-main").hidden = query.hidden;
  series.hidden = season.hidden = !(isSeries || isGuideList);
  route.hidden = !catalogViews.includes(currentView) || currentView === "expired";
  guideType.hidden = !isGuideList;
  makeFilter.hidden = Boolean(isGuide && !isGuideList);
  stockClass.hidden = isTunes || isLiveries || isRecommendations || isGuide;
  resultSort.hidden = !(listViews || isTunes || isRecommendations);
  carDisplay.hidden = !listViews;
  $("#stats").hidden = !(isGuideList && !guideSeries && !query.value.trim() && !guideType.value);
  results.classList.toggle("view-compact", listViews && carDisplay.value === "list" && !isRoster);
  for (const control of tuneControls) control.hidden = !isTunes;
  if (isRecommendations) {
    tuneClass.hidden = tuneDiscipline.hidden = false;
    if (["Race","Unknown"].includes(tuneDiscipline.value)) tuneDiscipline.value = "";
  }
  for (const option of tuneDiscipline.options) {
    option.hidden = isRecommendations && ["Race","Unknown"].includes(option.value);
  }
  query.placeholder = isLiveries ? t("搜索车型、涂装、作者或涂装码","Search cars, liveries, artists, or codes") :
    isRecommendations ? t("搜推荐车型、作者或分享码","Search cars, tuners, or share codes") :
    isTunes ? t("搜索车型、调教作者或 9 位调教码","Search cars, tuners, or 9-digit share codes") :
      t("搜索车型、车厂或年份","Search cars, manufacturers, or years");
  updateNavigation();
  updateFilterChips();
  stopHeroMotion?.();
  stopHeroMotion = null;
  stopHeroClock?.();
  stopHeroClock = null;
  results.replaceChildren();
  $("#description").hidden = isRoster || isAftermarket || Boolean(isGuide && guideDetail);
  if (isHome) {
    renderHome();
    const stage = $(".stage-hero");
    if (stage) stopHeroMotion = startHeroMotion(stage);
    return;
  }
  if (isWeek) {
    renderWeek();
    const section = pendingWeekSection && results.querySelector(`[data-week-section="${pendingWeekSection}"]`);
    pendingWeekSection = null;
    if (section) requestAnimationFrame(() => scrollToWeekSection(section));
    return;
  }
  if (isAftermarket) {
    renderAftermarket();
    return;
  }
  if (isRankings) {
    openRankingsView();
    return;
  }
  if (isRoster) {
    rosterResults();
    return;
  }
  if (isGuide) {
    $("#description").hidden = true;
    guideResults();
    return;
  }
  if (isLiveries) {
    $("#description").className = "desc";
    setLabel("#description",t("在游戏中换到同款车，在涂装搜索中输入 9 位共享代码。","Switch to the matching car and edition, then enter the 9-digit share code in the livery search."));
    renderLiveries();
    return;
  }
  if ((isTunes || isRecommendations) && !displayedTunes) {
    $("#description").hidden = true;
    $("#result-count").textContent = "";
    showPendingData(results,loadReviewedTunes(),render);
    return;
  }
  if (isTunes) {
    $("#description").hidden = true;
    tuneResults();
    return;
  }
  if (isRecommendations) {
    $("#description").className = "desc";
    setLabel("#description",t("参赛条件以游戏赛事卡为准。","Check the in-game event card for eligibility."));
    renderRecommendations();
    return;
  }
  $("#description").className = "desc";
  setLabel("#description",descriptions(currentView));
  const total = isSeries ? seriesResults() : carResults();
  setLabel("#result-count",t("找到 " + total + (isSeries ? " 条奖励记录" : " 款车型"),total + (isSeries ? " matching rewards" : " matching cars")));
  if (total === 0) results.append(node("p", "empty", "没有匹配的车型。可以换个关键词或清除筛选。"));
}

function setView(view) {
  currentView = view;
  const hashKeys = new URLSearchParams(window.location.hash.slice(1));
  if ((view !== "guide" && hashKeys.has("guide")) || (view !== "aftermarket" && hashKeys.has("aftermarket")) ||
      (view !== "liveries" && location.hash === "#liveries") ||
      (view !== "rankings" && location.hash === "#rankings")) {
    const currentUrl = new URL(window.location.href);
    currentUrl.hash = "";
    window.history.replaceState(null,"",currentUrl);
  }
  for (const button of tabs.children) button.setAttribute("aria-pressed", String(button.dataset.view === currentView));
  if (currentView === "expired") route.value = "";
  render();
}

function navArea(view) {
  if (["guide","points","events"].includes(view)) return "seasons";
  return ["home","week","tunes","recommend","aftermarket","liveries","rankings"].includes(view) ? view : "cars";
}

function updateNavigation() {
  const viewNames = {home:t("当周赛季攻略","Weekly season guide"),week:t("本周","This week"),cars:"车辆图鉴",points:"积分奖励",guide:"获取攻略",events:"活动与赠送",expired:"过期限定与促销",
    rare:"稀有获取",quality:"稀有品质",tunes:t("精选调教","Tune finder"),liveries:t("涂装","Liveries"),rankings:t("赛道榜","Track rankings"),recommend:"赛事推荐",aftermarket:t("改装车辆","Aftermarket Cars")};
  const area = navArea(currentView);
  for (const button of primaryNav.children) button.setAttribute("aria-pressed",String(button.dataset.area === area));
  for (const button of tabs.children) button.hidden = navArea(button.dataset.view) !== area;
  tabs.hidden = !["cars","seasons"].includes(area);
  setLabel("#view-title",viewNames[currentView]);
  const activeTab = tabs.querySelector('[aria-pressed="true"]:not([hidden])');
  if (activeTab && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = Math.max(0,activeTab.offsetLeft - 12);
}

function visibleFacets() {
  return [...document.querySelectorAll(".controls select")].filter(select => !select.hidden && select !== carDisplay);
}

function resetResultLimits() {
  liveryLimit = 9;
  tuneLimit = 12;
  carLimit = 24;
}

function clearSearchFilters() {
  query.value = "";
  for (const control of visibleFacets()) control.value = "";
  resetResultLimits();
  if (currentView === "guide" && guideSeries) openGuide(0);
  else render();
}

function updateFilterChips() {
  activeFilters.replaceChildren();
  const applied = visibleFacets().filter(select => select.value && select !== resultSort);
  resetSearch.hidden = !(query.value || applied.length || (!resultSort.hidden && resultSort.value));
  for (const select of applied) {
    const label = select.selectedOptions[0]?.textContent;
    if (!label) continue;
    const chip = node("button","filter-chip",label);
    chip.type = "button";
    chip.setAttribute("aria-label",t("移除筛选 " + label,"Remove filter " + label));
    chip.append(node("span","chip-x","×"));
    chip.addEventListener("click",() => {
      select.value = "";
      select.dispatchEvent(new Event("change"));
    });
    activeFilters.append(chip);
  }
}

const staticText = [];
const staticAria = [];
for (const root of document.querySelectorAll(".site-head,.toolbar,.foot")) {
  const walker = document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const entry = walker.currentNode;
    if (/\p{Script=Han}/u.test(entry.nodeValue)) staticText.push([entry,entry.nodeValue]);
  }
  for (const entry of [root,...root.querySelectorAll("[aria-label]")]) {
    if (entry.hasAttribute("aria-label")) staticAria.push([entry,entry.getAttribute("aria-label")]);
  }
}
const makesZh = new Map();
for (const car of carRoster.values()) {
  const actual = gameIdentity(car)?.makeZh;
  if (car.make && actual) makesZh.set(car.make,actual);
}

function applyLanguage() {
  document.documentElement.lang = t("zh-CN","en");
  updateDataFallbackNotice();
  document.title = t("地平线车辆图鉴 · FH6","Horizon 6 Car Atlas");
  for (const [entry,original] of staticText) entry.nodeValue = localized(original);
  for (const [entry,original] of staticAria) entry.setAttribute("aria-label",localized(original));
  setLabel("#site-title",t("地平线车辆图鉴","Horizon 6 Car Atlas"));
  setLabel("#sources-title",t("资料来源","Sources"));
  setLabel("#sources-notes",t("收录口径与其他来源","Coverage and other sources"));
  setLabel("#task-language-note",t("任务名、组别和路线优先采用游戏简中原文。找不到可核对原文时，按原条件与数值译写。",
    "Task, category and route names use the game’s Simplified Chinese strings where verified. Other text is translated from the recorded conditions and values."));
  refreshUpdateFooter();
  setLabel(".site-game",t("极限竞速：地平线 6","FORZA HORIZON 6"));
  setLabel('[data-area="home"]',t("首页","Home"));
  setLabel('[data-area="week"]',t("本周","This week"));
  setLabel('[data-area="seasons"]',t("历季攻略","Season guides"));
  setLabel('[data-area="aftermarket"]',t("改装车辆","Aftermarket Cars"));
  setLabel('[data-area="liveries"]',t("涂装","Liveries"));
  setLabel('[data-area="rankings"]',t("赛道榜","Track rankings"));
  labelHomeMap();
  setLabel(".skip-link",t("跳到主要内容","Skip to content"));
  setLabel("#vehicle-dialog-close",t("关闭","Close"));
  vehicleDialogNav.setAttribute("aria-label",t("车辆信息","Vehicle information"));
  setLabel('[data-vehicle-tab="guide"]',t("获取攻略","Acquisition"));
  setLabel('[data-vehicle-tab="tunes"]',t("调教","Tunes"));
  setLabel('[data-vehicle-tab="auction"]',t("拍卖筛选","Auction filters"));
  auctionRestriction.textContent = t("有拍卖限制","Auction restricted");
  makeFilter.setAttribute("aria-label",t("制造商","Manufacturer"));
  setLabel("#snapshot",lastCheck ? t("核对至 " + lastCheck,"Checked " + lastCheck) : "");
  setLabel("#cutoff-date",lastCheck || "");
  setLabel("#rarity-date",data.rarityAsOf || t("已收录","cataloged"));
  for (const option of series.options) {
    if (option.value && data.series[option.value]) option.textContent = "S" + option.value + " · " + seriesName(data.series[option.value]);
  }
  const selectedMake = makeFilter.value;
  const makeOptions = [...makeFilter.options].slice(1);
  for (const option of makeOptions) option.textContent = t(makesZh.get(option.value) || option.value,option.value);
  const hasHan = label => Number(/\p{Script=Han}/u.test(label));
  makeOptions.sort((a,b) => hasHan(a.textContent) - hasHan(b.textContent) ||
    a.textContent.localeCompare(b.textContent,t("zh-CN","en"),{numeric:true,sensitivity:"base"}));
  makeFilter.append(...makeOptions);
  makeFilter.value = selectedMake;
  if (vehicleDialog.open) renderVehicleDialog();
  for (const option of tuneDiscipline.options) {
    if (option.value) option.textContent = tuneCategoryLabel(option.value);
  }
  if (focusSeries) {
    const week = currentSeason ? localized(seasons[currentSeason]) : "";
    const subject = "S" + focusSeries + (week ? " " + week : "");
    setLabel("#current",t(subject + " · 查看奖励",subject + " rewards"));
    $("#current").hidden = false;
    season.querySelector('[value="Current"]').textContent = t("总奖励及" + week,"Series rewards and " + week);
  }
  const statLabels = [["赛季","Series"],["积分奖励位","Point rewards"],["获奖车型 · 去重","Distinct reward cars"],["稀有获取车型","Hard-to-find cars"]];
  $("#stats").querySelectorAll(".stat span").forEach((element,index) => { element.textContent = t(...statLabels[index]); });
}

for (const [number, entry] of Object.entries(data.series)) {
  const option = node("option", "", "S" + number + " · " + entry.name);
  option.value = number;
  series.append(option);
}
for (const cls of tuneClasses) {
  const option = node("option","",cls);
  option.value = cls;
  tuneClass.append(option);
  stockClass.append(option.cloneNode(true));
}
for (const [value,label] of Object.entries(tuneDisciplines)) {
  const option = node("option","",label);
  option.value = value;
  tuneDiscipline.append(option);
}
const makers = [...new Set([...carRoster.values()].map(car => car.make).filter(Boolean))].sort((a,b) => a.localeCompare(b,"en"));
for (const make of makers) {
  const option = node("option","",make);
  option.value = make;
  makeFilter.append(option);
}
for (const [count, label] of [[Object.keys(data.series).length, "赛季"], [pointRewards.length, "积分奖励位"],
    [new Set(data.rewards.map(row => row.name)).size, "获奖车型 · 去重"], [allCars.filter(car => car.hard).length, "稀有获取车型"]]) {
  const stat = node("div", "stat");
  stat.append(node("strong", "", count), node("span", "", label));
  $("#stats").append(stat);
}
siteLanguage.value = languageMode;
carDisplay.value = readPreference("fh6-display","list") === "grid" ? "grid" : "list";
siteLanguage.addEventListener("change", () => {
  const place = captureScrollState();
  languageMode = siteLanguage.value;
  savePreference("fh6-language",languageMode);
  uiLanguage = resolveLanguage(languageMode);
  applyLanguage();
  render();
  restoreScrollState(place);
});
window.addEventListener("languagechange", () => {
  if (languageMode !== "auto") return;
  const place = captureScrollState();
  uiLanguage = resolveLanguage(languageMode);
  applyLanguage();
  render();
  restoreScrollState(place);
});
primaryNav.addEventListener("click", event => {
  const button = event.target.closest("[data-area]");
  if (!button) return;
  resetResultLimits();
  if (button.dataset.area === "seasons") openGuide(0);
  else if (button.dataset.area === "home") {
    setView("home");
    window.scrollTo(0,0);
  } else if (button.dataset.area === "week") {
    openWeek(null);
    window.scrollTo(0,0);
  } else if (button.dataset.area === "liveries") {
    if (!readLiveryRoute(true)) window.location.hash = "liveries";
  } else if (button.dataset.area === "rankings") {
    if (!readRankingsRoute(true)) window.location.hash = "rankings";
  } else if (button.dataset.area === "aftermarket") openAftermarket();
  else setView(button.dataset.area);
});
resetSearch.addEventListener("click",clearSearchFilters);
carDisplay.addEventListener("change", () => {
  savePreference("fh6-display",carDisplay.value);
  render();
});
tabs.addEventListener("click", event => {
  const button = event.target.closest("[data-view]");
  if (!button) return;
  if (button.dataset.view === "guide") openGuide(0);
  else setView(button.dataset.view);
});
query.addEventListener("input", () => {
  resetResultLimits();
  render();
});
series.addEventListener("change", () => {
  if (currentView === "guide") openGuide(Number(series.value));
  else render();
});
for (const input of [season, route, guideType,stockClass,resultSort]) input.addEventListener("change", () => {
  carLimit = 24;
  tuneLimit = 12;
  render();
});
for (const input of tuneControls) input.addEventListener("change", () => {
  tuneLimit = 12;
  render();
});
makeFilter.addEventListener("change", () => {
  resetResultLimits();
  render();
});
vehicleDialogNav.addEventListener("click", event => {
  const tab = event.target.closest("[data-vehicle-tab]")?.dataset.vehicleTab;
  if (!vehicleContext || !tab || tab === vehicleContext.tab) return;
  vehicleContext.tab = tab;
  renderVehicleDialog();
  vehicleDialog.scrollTop = vehicleDialogContent.scrollTop = 0;
});
vehicleDialog.addEventListener("click", event => {
  if (event.target === vehicleDialog) vehicleDialog.close();
});
$(".skip-link").addEventListener("click", event => {
  event.preventDefault();
  results.focus({preventScroll:true});
  results.scrollIntoView({block:"start"});
});
vehicleDialog.addEventListener("close", () => {
  if (vehicleDialog.open) return;
  vehicleContext = null;
  vehicleDialogContent.replaceChildren();
  vehicleDialog.querySelector("[aria-live]").textContent = "";
});
$("#current").addEventListener("click", () => {
  query.value = "";
  makeFilter.value = stockClass.value = "";
  series.value = String(focusSeries);
  season.value = currentSeason ? "Current" : "";
  setView("points");
  $(".workspace-heading").scrollIntoView({block:"start"});
});
window.addEventListener("hashchange", () => {
  if (vehicleDialog.open) vehicleDialog.close();
  if (readGuideRoute(true) || readAftermarketRoute(true) || readLiveryRoute(true) || readRankingsRoute(true)) return;
  if (["guide","aftermarket","liveries","rankings"].includes(currentView)) setView("home");
});
document.addEventListener("keydown", event => {
  if (event.key !== "/" || event.altKey || event.ctrlKey || event.metaKey || query.hidden ||
      event.target.closest?.("input,textarea,select,[contenteditable]")) return;
  event.preventDefault();
  query.focus();
});
