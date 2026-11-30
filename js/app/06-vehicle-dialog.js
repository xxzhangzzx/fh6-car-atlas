function guideResults() {
  if (guideDetail) {
    $("#result-count").textContent = "";
    renderGuideDetail(guideDetail);
    return;
  }
  const summary = $("#result-count");
  const showAll = !guideSeries && !query.value.trim() && !season.value && !guideType.value && !makeFilter.value;
  if (showAll) {
    const grid = node("div","guide-grid");
    for (const [number,entry] of Object.entries(data.series).reverse()) {
      const count = guideRecordList.filter(row => row.series === Number(number)).length;
      const card = node("article","guide-series-card");
      card.append(node("h2","","S" + number + " · " + seriesName(entry)),
        node("p","",dateRange(number,"Series") + " · " + count + t(" 条攻略"," guides")),
        guideLink(Number(number) === currentSeries ? "查看本赛季攻略" : "查看赛季攻略",number,null,"small-action guide-link"));
      grid.append(card);
    }
    summary.textContent = t(`${grid.children.length} 个赛季 · ${guideRecordList.length} 条车辆攻略`,
      `${grid.children.length} series · ${guideRecordList.length} unlock guides`);
    results.append(grid);
    return;
  }
  if (guideSeries) results.append(guideCrumbs(guideSeries));
  const filtered = guideRecordList.filter(row => {
    const car = data.cars[row.name];
    const points = row.kind === "Season Reward" || row.kind === "Series Reward";
    const special = ["Playlist History","Community Gift"].includes(row.kind);
    const permanent = row.kind === "Permanent Mission";
    const type = guideType.value;
    const limited = row.guideLimited ?? car.routes === "Seasonal";
    const valid = !type || (type === "limited" && limited && !special && !permanent) ||
      (type === "points" && points) || (type === "mission" && !points && !special && !permanent) ||
      (type === "history" && special) || (type === "permanent" && permanent);
    return valid && (!guideSeries || row.series === guideSeries) && (!season.value || row.season === season.value) &&
      matches(car,row);
  });
  summary.textContent = t("找到 " + filtered.length + " 条获取攻略",filtered.length + " unlock guides");
  for (const [number,entry] of Object.entries(data.series).reverse()) {
    const rows = filtered.filter(row => row.series === Number(number));
    if (!rows.length) continue;
    const section = node("section","series");
    const heading = node("div","series-head");
    heading.append(node("h2","","S" + number + " · " + seriesName(entry)),node("span","dates",dateRange(number,"Series")),
      link(entry.source,"赛季公告"));
    section.append(heading);
    for (const [window,label] of Object.entries(seasons)) {
      const seasonRows = rows.filter(row => row.season === window && row.kind !== "Permanent Mission");
      if (seasonRows.length) section.append(group(label,seasonRows,entry => entry,"guide",dateRange(number,window)));
    }
    const permanentRows = rows.filter(row => row.kind === "Permanent Mission");
    if (permanentRows.length) section.append(group("常驻任务",permanentRows,entry => entry,"guide"));
    results.append(section);
  }
  if (!filtered.length) results.append(node("p","empty","没有符合筛选条件的车辆攻略。"));
}

function auctionFields(car) {
  const match = /^(\d{4})\s+(.+)$/.exec(car.name);
  const year = match?.[1] || "";
  const fullModel = match?.[2] || car.name;
  const prefix = car.make ? car.make.toLowerCase() + " " : "";
  const model = prefix && fullModel.toLowerCase().startsWith(prefix) ? fullModel.slice(prefix.length) : fullModel;
  const game = gameIdentity(car);
  return {year, model:t(game?.modelZh,game?.modelEn) || model, make:t(game?.makeZh,game?.makeEn) || car.make,
    short:t(game?.shortZh,game?.shortEn) || ""};
}

function auctionRule(car) {
  const channels = (car.routes || "").split(", ");
  if ([car.gameSource,car.rarity].includes("Barn Find")) {
    return {blocked:true,label:"车房宝物 · 不可挂牌",note:"已发现的车房宝物无法通过拍卖场出售。到收藏日志查看对应宝物的解锁线索。"};
  }
  if (channels.includes("Treasure") || [car.gameSource,car.rarity].includes("Treasure Car")) {
    return {blocked:true,label:"寻宝车 · 不可挂牌",note:"寻宝车无法通过拍卖场出售。按该车的寻宝线索在地图上发现车辆。"};
  }
  if (car.promo || ["Preorder Bonus","Partnership DLC"].includes(car.pack)) {
    return {label:"特典车型 · 核对领取资格",note:"此版本受联名或预购资格限制。可先打开原活动说明核对自己的平台和资格。"};
  }
  if (channels.includes("Autoshow DLC") || car.pack) {
    const pack = localized(routes[car.pack] || car.pack || "对应 DLC");
    return {label:"DLC · 需要相应内容",note:t("竞拍前需要拥有 " + pack + "。","You must own " + pack + " to bid.")};
  }
  if (channels.includes("Loyalty")) {
    return {label:"忠诚奖励副本有转卖限制",note:"以忠诚奖励取得的车辆副本无法挂牌。这款车另有常规获取渠道，实际可竞拍车源以搜索结果为准。"};
  }
  return null;
}

function auctionAliases(car) {
  const version = car.name.replace(/Forza Edition/gi,"FE").replace(/Welcome Pack/gi,"WP");
  return [version,brandAliases[car.make],car.searchAliases,...auctionCommonAliases.filter(([pattern]) => pattern.test(car.name)).map(([,alias]) => alias)]
    .filter(Boolean).join(" ");
}

function auctionCard(car, rule) {
  const {year,model,make,short} = auctionFields(car);
  const card = node("article","card auction-card");
  card.append(carPicture(car));
  const body = node("div","body");
  if (rule) body.append(node("span","auction-tag restricted",rule.label));
  else if (car.routes === "Seasonal") body.append(node("span","auction-tag","赛季获取"));
  const fields = node("dl","guide-meta");
  const stock = car.class?.replace(/^(\d+)\s+(\w+)$/,"$2 $1");
  for (const [label,value] of [[t("车厂","Make"),make],[t("型号","Model"),model],[t("游戏简称","In-game short name"),short && short !== model ? short : ""],["核对年份",year],["原厂 PI",stock]]) {
    if (value) fields.append(node("dt","",label),node("dd","",value));
  }
  body.append(fields);
  if (rule) body.append(node("p","auction-conditions",rule.note));
  const actions = node("div","guide-actions");
  if (!rule?.blocked && make) {
    const copy = node("button","small-action","复制筛选项");
    copy.type = "button";
    const filter = [t("车厂 ","Make ") + make,t("型号 ","Model ") + model,year && t("核对年份 ","Year ") + year,
      localized("等级、最高竞价与买断价先设不限")]
      .filter(Boolean).join("\n");
    copy.addEventListener("click",() => copyText(filter,copy,"拍卖场筛选项"));
    actions.append(copy);
  }
  if (actions.children.length) body.append(actions);
  card.append(body);
  return card;
}

function buildVehicleAuction(car) {
  const panel = node("section","vehicle-detail");
  const instructions = node("section","auction-instructions");
  instructions.setAttribute("aria-label",localized("游戏内操作"));
  instructions.append(node("p","",t("玩家房屋或嘉年华站点 → 购买与出售 → 拍卖场 → 搜索拍卖。先选车厂，再选型号。",
    "Player House or Festival Site → Buy & Sell → Auction House → Search Auctions. Select the make, then the model.")),
    node("p","",t("第一次搜索时，把等级和价格限制设为不限。实时挂单在游戏内查看。",
      "Start with no class or price limits. See live listings in the game.")),
    node("p","",t("使用车展兑换券取得的车辆副本无法挂牌。","Copies obtained with Autoshow Car Vouchers cannot be listed.")));
  const sources = [
    ["Forza 拍卖场规则",auctionRulesUrl],
    ["兑换券车辆限制","https://support.forza.net/hc/en-us/articles/52294844458003-Forza-Horizon-6-Autoshow-Car-Voucher-FAQ"],
    ["第三方历史成交参考","https://forza.labsgg.com/auction-house"]
  ];
  if (car.promo && car.noteLink) sources.push(["原活动说明",car.noteLink]);
  panel.append(auctionCard(car,auctionRule(car)),instructions);
  appendDetailSources(panel,sources);
  return panel;
}

function isPlaylistReward(row) {
  return row && !["Permanent Mission","Community Gift"].includes(row.kind);
}

function appendAcquisitionMethods(panel, car, reward = null) {
  const acquisition = data.acquisitionGuides?.[car.name];
  const channels = (car.routes || "").split(", ");
  const methods = acquisition?.methods || [];
  for (const method of methods) {
    const section = guideSection(panel,t(method.heading.zh,method.heading.en));
    section.append(node("p","",t(method.path.zh,method.path.en)));
    if (method.milestone) section.append(node("p","card-tag",t(method.milestone.zh,method.milestone.en)));
    const list = node("ol");
    for (const step of method.steps) list.append(node("li","",t(step.zh,step.en)));
    if (list.children.length) section.append(list);
    guideSources(section,method.sources);
  }
  if (!methods.length && channels.includes("Collection Journal")) {
    const section = guideSection(panel,t("收集簿","Collection Journal"));
    section.append(node("p","",t("打开「暂停 → 收集簿 → 探索日本 → 车辆收藏」，选中这款车后点「购买」查看游戏内列出的获取方式。暂未核实具体奖励章节或门槛。",
      "Open Pause → Collection Journal → Discover Japan → Car Collection. Select the car and choose Purchase to see its routes. The exact reward chapter or threshold is still unverified.")));
  }
  if (acquisition?.yearNote) panel.append(node("p","guide-context",t(acquisition.yearNote.zh,acquisition.yearNote.en)));
  if (channels.includes("Seasonal")) {
    const records = (carGuides.get(tuneCarKey(car.name)) || []).filter(item => item !== reward && isPlaylistReward(item));
    if (isPlaylistReward(reward) && !records.length) return;
    const section = guideSection(panel,t("嘉年华游戏列表","Festival Playlist"));
    if (records.length) {
      const list = node("ul");
      for (const item of records) {
        const entry = node("li");
        const event = item.points ? unlockThreshold(item) : guideText("titles",item.event);
        const period = item.kind === "Playlist History" ? t("跨赛季累计","Cumulative across series") : dateRange(item.series,item.season);
        const label = ["S" + item.series,localized(seasons[item.season]),event,period,localized(guideState(item).label)].filter(Boolean).join(" · ");
        entry.append(guideLink(label,item.series,item));
        list.append(entry);
      }
      section.append(list);
    } else {
      section.append(node("p","",t("官方车型表列有赛季渠道。已核对的活动档案没有这辆车的奖励期次、任务或积分门槛。若日后返场，可在游戏内查看当期奖励卡。",
        "The official roster lists a seasonal route. The checked playlist archive has no reward series, event, or points threshold for this car. Check the in-game reward tiles if it returns.")));
    }
    guideSources(section,[["官方活动档案",guideArchive]]);
  }
}

function buildVehicleOverview(car) {
  const panel = node("section","vehicle-detail");
  const fields = node("dl","guide-meta");
  const stock = car.class?.replace(/^(\d+)\s+(\w+)$/,"$2 $1") || car.gameClass;
  for (const [label,value] of [[t("获取途径","Acquisition"),routeLabel(car)],["原厂 PI",stock]]) {
    if (value) fields.append(node("dt","",label),node("dd","",value));
  }
  if (fields.children.length) panel.append(fields);
  else panel.append(node("p","guide-context",t("暂无收录的获取途径。","No acquisition route has been recorded.")));
  if (car.note) panel.append(node("p","guide-context",car.note));
  appendAcquisitionMethods(panel,car);
  const sources = [["官方车型获取表","https://forza.net/fh6cars"]];
  if (car.noteLink) sources.push(["来源",car.noteLink]);
  appendDetailSources(panel,sources);
  return panel;
}

function buildVehicleTunes(car) {
  const panel = node("section","vehicle-detail");
  if (!displayedTunes) {
    showPendingData(panel,loadReviewedTunes(),() => {
      if (vehicleDialog.open && vehicleContext?.tab === "tunes") renderVehicleDialog();
    });
    return panel;
  }
  const tunes = tunesWithClassPreview(displayedTunes.get(tuneCarKey(car.name)) || []);
  const sources = [["Forza 创作中心说明","https://support.forza.net/hc/en-us/articles/54196710794771-Forza-Horizon-6-Creative-Hub-FAQ"]];
  if (tunes.length) {
    const grid = node("div","cards tune-grid");
    const more = node("button","small-action tune-more",t("再显示 6 条调教","Show 6 more tunes"));
    more.type = "button";
    let shown = 0;
    function appendTunes(count) {
      const preview = tunes.slice(shown,shown + count);
      for (const tune of preview) grid.append(tuneCard(tune));
      shown += preview.length;
      more.hidden = shown === tunes.length;
    }
    appendTunes(tuneClassCoverage(tunes).length);
    more.addEventListener("click",() => {
      const first = shown;
      appendTunes(6);
      grid.children[first]?.querySelector("button")?.focus();
    });
    panel.append(node("p","guide-context",t(`${tunes.length} 条调教`,`${tunes.length} tunes`) + " · " + tuneCoverageLabel(tuneClassCoverage(tunes))),grid,more);
  } else {
    panel.append(node("p","guide-context",t("暂未找到有可信来源的公开调教。","No reliably sourced public tune found yet.")));
    sources.push(["网上继续查",tuneSearchLink(car.name)]);
  }
  appendDetailSources(panel,sources);
  return panel;
}

function renderVehicleDialog() {
  const {car,row,tab} = vehicleContext;
  setLabel("#vehicle-dialog-title",displayCarName(car));
  for (const button of vehicleDialogNav.children) button.setAttribute("aria-pressed",String(button.dataset.vehicleTab === tab));
  const content = tab === "auction" ? buildVehicleAuction(car) : tab === "tunes" ? buildVehicleTunes(car) :
    row ? buildGuideDetail(row,true) : buildVehicleOverview(car);
  vehicleDialogContent.replaceChildren(content);
  vehicleDialog.querySelector("[aria-live]").textContent = "";
}

function openVehicle(car, tab, trigger, row) {
  const key = tuneCarKey(car.name);
  const guides = carGuides.get(key) || [];
  vehicleContext = {car:carRoster.get(key) || car,row:row || guides.find(item => guideState(item).live) || guides.at(-1),tab};
  renderVehicleDialog();
  if (vehicleDialog.open) {
    vehicleDialog.scrollTop = vehicleDialogContent.scrollTop = 0;
    vehicleDialogNav.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  } else {
    trigger.focus({preventScroll:true});
    vehicleDialog.showModal();
  }
}
