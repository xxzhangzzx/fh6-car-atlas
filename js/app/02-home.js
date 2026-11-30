// ---- Home hero art ----
// Season key art (no text) shown at its own proportions. Files come in three sizes on the official CDN: medium_ (750 px), large_ (1000 px) and the original.
// Phones and data-saver use medium/large; wide screens paint large first and swap to the original once it has loaded.
// Another season only needs entry.hero (any size of its image) or entry.keyArt in the series data; if nothing loads the dark gradient stays.
const HERO_CDN = "https://cdn.forza.net/strapi-uploads/assets/";
const HERO_ART = {7:{key:"FH_6_S07_Key_Art_3840x2160_Textless_306c2ddba0.jpg",focus:"60% 56%",mobileFocus:"63% 55%"}};

function heroSizes(url) {
  const slash = url.lastIndexOf("/") + 1;
  const dir = url.slice(0,slash);
  const base = url.slice(slash).replace(/^(?:thumbnail|small|medium|large)_/,"");
  return {medium:dir + "medium_" + base,large:dir + "large_" + base,full:dir + base};
}

function heroArtSets(entry, number) {
  const sets = [];
  const keyArt = entry.keyArt || (HERO_ART[number]?.key ? HERO_CDN + HERO_ART[number].key : "");
  for (const source of [keyArt,entry.hero]) {
    if (typeof source === "string" && /^https:\/\/.+\.(?:jpe?g|webp|png)$/i.test(source)) sets.push(heroSizes(source));
  }
  return sets;
}

function mountHeroArt(stage, media, entry, number, extraUrl) {
  const art = HERO_ART[number];
  if (art?.focus) stage.style.setProperty("--art-pos",art.focus);
  if (art?.mobileFocus) stage.style.setProperty("--art-pos-mobile",art.mobileFocus);
  const sets = heroArtSets(entry,number);
  const small = Math.min(innerWidth,1000) * (window.devicePixelRatio || 1) <= 820;
  const saver = Boolean(navigator.connection?.saveData);
  const wide = innerWidth >= 900 && !small && !saver;
  const chain = [];
  for (const set of sets) chain.push(...(small ? [set.medium,set.large] : [set.large,set.medium]));
  if (entry.hero) chain.push(entry.hero);
  if (extraUrl) chain.push(extraUrl);
  const urls = [...new Set(chain.filter(Boolean))];
  if (!urls.length) return;
  const image = node("img","stage-art");
  image.alt = "";
  image.decoding = "async";
  image.fetchPriority = "high";
  image.referrerPolicy = "no-referrer";
  let index = 0;
  const next = () => {
    if (index >= urls.length) {
      image.remove();
      return;
    }
    image.src = urls[index++];
  };
  image.addEventListener("error",next);
  image.addEventListener("load",() => {
    if (!wide || !sets[0] || image.dataset.upgraded || image.currentSrc === sets[0].full) return;
    image.dataset.upgraded = "1";
    const full = new Image();
    full.referrerPolicy = "no-referrer";
    full.onload = () => { if (image.isConnected) image.src = full.src; };
    full.src = sets[0].full;
  },{once:true});
  next();
  media.append(image);
}

// Hero reward list: what a reward asks for, in one short line.
function heroRewardCondition(row) {
  if (row.points) return t(`本周积分达到 ${row.points} 分`,`Reach ${row.points} points this week`);
  return [guideText("titles",row.event),row.requirement ? guideText("requirements",row.requirement) : ""].filter(Boolean).join(" · ");
}

function renderHome() {
  const number = currentSeason ? currentSeries : focusSeries;
  const entry = number && data.series[number];
  if (!entry) return;
  const live = Boolean(currentSeason);
  const weeklyRewards = live ? data.rewards.filter(row => row.series === number && row.season === currentSeason) : [];
  const date = live ? dateRange(number,currentSeason) : dateRange(number,"Series");
  const seasonLabel = live ? localized(seasons[currentSeason]) : t("最近收录","Latest listed");
  const artUrl = entry.hero || data.cars[weeklyRewards[0]?.name]?.image;

  const stage = node("section","stage-hero");
  stage.setAttribute("aria-labelledby","weekly-title");
  stage.dataset.motion = "static";
  stage.dataset.series = "S" + number;
  const media = node("div","stage-media");
  media.setAttribute("aria-hidden","true");
  mountHeroArt(stage,media,entry,number,artUrl);
  const shade = node("div","stage-shade");
  shade.setAttribute("aria-hidden","true");

  const copy = node("div","stage-copy");
  copy.append(node("p","stage-kicker",t("嘉年华游戏列表","Festival Playlist")));
  const meta = node("div","stage-meta");
  const status = node("span","stage-live" + (live ? "" : " is-idle"),live ? t("进行中","Live") : t("等待新一周","Awaiting next week"));
  meta.append(node("span","stage-badge","S" + number + " · " + seasonLabel),node("span","stage-date",date),status);
  const heading = node("h2","",seriesName(entry));
  heading.id = "weekly-title";
  const actions = node("nav","stage-actions");
  actions.setAttribute("aria-label",t("本周入口","This week shortcuts"));
  const entries = [[t("本周奖励车","This week's reward cars"),"prizes",true],[t("任务与拿分","Tasks & routes"),"tasks",false],
    [t("赛季总积分奖励","Series point rewards"),"series",false]];
  for (const [label,section,primary] of entries) {
    const button = node("button","stage-cta" + (primary ? " is-primary" : ""),label);
    button.type = "button";
    button.addEventListener("click",() => openWeek(section));
    actions.append(button);
  }
  const mapLink = node("a","stage-link",t("查看互动地图","Explore the map"));
  mapLink.href = "#home-map";
  mapLink.addEventListener("click",event => {
    event.preventDefault();
    $("#home-map").scrollIntoView({block:"start",behavior:reducedMotion.matches ? "auto" : "smooth"});
    $("#map-title")?.focus({preventScroll:true});
  });
  actions.append(mapLink);
  copy.append(meta,heading,actions);

  const side = node("div","stage-board");
  const telemetry = node("dl","stage-telemetry" + (live ? " is-live" : ""));
  telemetry.setAttribute("aria-label",t("本周概览","This week at a glance"));
  if (live) {
    const weekEnd = calendar.get(number).get(currentSeason).end;
    const clock = heroMetric(telemetry,t("距本周结束","Week ends in"),"","stage-clock");
    clock.parentElement.title = t("本周结束于 ","Week ends ") + new Intl.DateTimeFormat(t("zh-CN","en-US"),
      {month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}).format(weekEnd);
    heroMetric(telemetry,t("奖励车","Reward cars"),String(weeklyRewards.length));
    const weekEvents = data.guideWeeks?.[number]?.[currentSeason]?.length;
    if (weekEvents) heroMetric(telemetry,t("本周赛事","Weekly events"),String(weekEvents));
    const tick = () => {
      if (document.hidden) return;
      const left = Math.max(0,weekEnd - Date.now());
      if (!left) {
        status.hidden = true;
        clock.textContent = t("已结束","Ended");
        return;
      }
      const days = Math.floor(left / 86400000);
      const hours = Math.floor(left % 86400000 / 3600000);
      const minutes = Math.floor(left % 3600000 / 60000);
      const hourText = t(hours + " 小时",hours + "h");
      const parts = days ? [t(days + " 天",days + "d"),hourText] : [hourText,t(minutes + " 分",minutes + "m")];
      clock.replaceChildren(node("span","",parts[0])," ",node("span","",parts[1]));
    };
    tick();
    const clockTimer = setInterval(tick,30000);
    document.addEventListener("visibilitychange",tick);
    stopHeroClock = () => {
      clearInterval(clockTimer);
      document.removeEventListener("visibilitychange",tick);
    };
  } else {
    heroMetric(telemetry,t("赛季","Series"),"S" + number);
    heroMetric(telemetry,t("奖励位","Point rewards"),String(pointRewards.filter(row => row.series === number).length));
  }
  side.append(telemetry);

  let deck = null;
  if (weeklyRewards.length) {
    // Points rewards first, then task rewards. Every card is one link to that car's unlock guide.
    const rows = [...weeklyRewards].sort((a,b) => Boolean(b.points) - Boolean(a.points) || (a.points || 0) - (b.points || 0));
    const limit = 3;
    const list = node("ul","stage-rewards");
    list.id = "stage-rewards";
    list.setAttribute("aria-label",t("本周奖励车","This week's reward cars"));
    rows.forEach((row,index) => {
      const extra = index >= limit ? " is-extra" : "";
      const car = data.cars[row.name];
      const item = node("li",extra.trim());
      const anchor = guideLink("",row.series,row,"stage-reward" + (row.points ? " is-points" : ""));
      const frame = node("span","stage-reward-img");
      if (car?.image) {
        const image = node("img");
        image.alt = "";
        image.loading = "lazy";
        image.decoding = "async";
        image.referrerPolicy = "no-referrer";
        image.src = car.image;
        image.addEventListener("error",() => image.remove(),{once:true});
        frame.append(image);
      }
      const text = node("span","stage-reward-text");
      text.append(node("span","stage-reward-tag",row.points ? unlockThreshold(row) : localized(eventNames[row.kind] || row.kind)),
        node("strong","stage-reward-name",displayCarName(car)),node("span","stage-reward-cond",heroRewardCondition(row)));
      anchor.append(frame,text);
      item.append(anchor);
      list.append(item);
    });
    deck = node("section","stage-deck");
    deck.setAttribute("aria-labelledby","stage-deck-title");
    const deckHead = node("div","stage-deck-head");
    const deckTitle = node("h3","",t("本周奖励车 · " + rows.length,"This week's reward cars · " + rows.length));
    deckTitle.id = "stage-deck-title";
    const legend = node("p","stage-legend");
    if (rows.some(row => row.points)) legend.append(node("span","is-points",t("积分奖励 · 拿分解锁","Point rewards · unlocked by points")));
    if (rows.some(row => !row.points)) legend.append(node("span","is-tasks",t("任务奖励 · 完成赛事解锁","Task rewards · unlocked by events")));
    deckHead.append(deckTitle,legend);
    deck.append(deckHead,list);
    if (rows.length > limit) {
      // Phones start with three rewards and a button for the rest; wider screens show all of them.
      const more = node("button","stage-more");
      more.type = "button";
      more.setAttribute("aria-expanded","false");
      more.setAttribute("aria-controls","stage-rewards");
      const label = () => list.classList.contains("is-open") ? t("收起","Show fewer") : t(`显示其余 ${rows.length - limit} 辆`,`Show ${rows.length - limit} more`);
      more.textContent = label();
      more.addEventListener("click",() => {
        const open = list.classList.toggle("is-open");
        more.setAttribute("aria-expanded",String(open));
        more.textContent = label();
      });
      deck.append(more);
    }
  }
  stage.append(media,shade,copy,side);
  if (entry.source && /^https:\/\//.test(entry.source)) {
    const credit = link(entry.source,t("画面：Forza Horizon 6 官方 ↗","Art: official Forza Horizon 6 ↗"),"stage-credit");
    stage.append(credit);
  }
  results.append(stage);
  if (deck) results.append(deck);
}
