// ---- This week page ----
// Reading order: season/rotation header -> reward cars (points rewards first, task rewards second) -> points routes + tasks -> series rewards.
// Anchors for the home CTAs and the jump chips: prizes, tasks (routes + task list), series, guides, sources.
// Task list and routes are viewed one group at a time; weekUi keeps the chosen group, route and open tasks across language changes.
// On phones only one of the four panels (rewards, routes, tasks, series rewards) is shown at a time, switched from a sticky bar.
const weekUi = {route:0,tab:null,open:new Set(),view:null,panel:"prizes"};
const weekPhone = matchMedia("(max-width: 600px)");
weekPhone.addEventListener("change",() => { if (currentView === "week") render(); });
const WEEK_BUCKETS = [["race","赛事","Races"],["daily","每日挑战","Daily"],["weekly","每周与特别","Weekly & special"],["stunt","测速与特技","Speed & stunts"],["rivals"]];

function weekBucketLabel([key,zh,en]) {
  return key === "rivals" ? guideText("kinds","Monthly Rivals") : t(zh,en);
}

function weekBucket(kind) {
  if (kind === "Monthly Rivals") return "rivals";
  if (kind === "Daily Challenge") return "daily";
  if (["Weekly Challenge","Photo Challenge","Treasure Hunt"].includes(kind)) return "weekly";
  if (kind.startsWith("PR Stunt")) return "stunt";
  return "race";
}

function weekTasks(number, season) {
  const archive = data.guideWeeks?.[number];
  if (!archive) return [];
  return [season,"Series"].flatMap(key => (archive[key] || []).map(([kind,name,requirement,course],index) =>
    ({key:key + ":" + index,kind,name,requirement,course,bucket:weekBucket(kind),advice:data.guideAdvice?.[number]?.[key]?.[name]})));
}

function weekTaskText(task) {
  const kindLabel = guideText("kinds",task.kind);
  const title = guideText("titles",task.name) || kindLabel;
  const monthlyCar = task.kind === "Monthly Rivals" && carRoster.get(tuneCarKey(task.requirement || ""));
  const cleanLap = taskTextZh.terms?.[`Set a clean Rivals time at ${task.name}`];
  const goal = monthlyCar ? t(cleanLap ? `驾驶指定的 ${displayCarName(monthlyCar)}，${cleanLap}。` : `使用指定车辆 ${displayCarName(monthlyCar)} 跑出一个有效圈。`,
    `Set a clean lap in the provided ${monthlyCar.name}.`) : guideText("requirements",task.requirement);
  const course = task.course && task.course !== task.name ? guideText("courses",task.course) : "";
  return {kindLabel,title,goal,course};
}

// "Honda & Acura · B class" style limits become separate chips; sentences stay sentences.
function weekRestriction(text) {
  const parts = text.split(/\s·\s|\s-\s/).map(part => part.trim()).filter(Boolean);
  return parts.length >= 2 && text.length < 90 ? parts : null;
}

const WEEK_PANEL_OF = {prizes:"prizes",routes:"routes",tasklist:"tasklist",series:"series"};

function weekSetPanel(key) {
  const view = weekUi.view;
  if (!view?.dashboard || !view.panels.includes(key)) return;
  weekUi.panel = key;
  view.dashboard.dataset.panel = key;
  for (const button of view.bar.children) button.setAttribute("aria-pressed",String(button.dataset.panel === key));
}

function weekPanelForSection(section) {
  const view = weekUi.view;
  if (!view) return null;
  const key = section === "tasks" ? (view.panels.includes("routes") ? "routes" : "tasklist") : WEEK_PANEL_OF[section];
  return key && view.panels.includes(key) ? key : null;
}

function weekGo(key, target) {
  weekSetPanel(key);
  weekScroll(target,target.querySelector("h3"));
}

function weekScroll(target, focusTarget) {
  target.scrollIntoView({block:"start",behavior:reducedMotion.matches ? "auto" : "smooth"});
  if (focusTarget) {
    focusTarget.tabIndex = focusTarget.tabIndex < 0 ? -1 : focusTarget.tabIndex;
    focusTarget.focus({preventScroll:true});
  }
}

function weekPlan(number) {
  const plan = data.guidePlans?.[number]?.[currentSeason];
  return plan?.plans?.length ? plan : null;
}

function weekRouteIndex(plan, row) {
  return plan ? plan.plans.findIndex(([points,title]) => points === row.points && !title.includes("联机")) : -1;
}

function weekShowRoute(index) {
  weekUi.route = index;
  weekSetPanel("routes");
  renderWeekRoute();
  const panel = weekUi.view?.routePanel;
  if (panel) weekScroll(panel,panel.querySelector("h3"));
}

function weekShowTask(key) {
  const task = weekUi.view?.tasks.find(item => item.key === key);
  if (!task) return;
  weekUi.tab = task.bucket;
  weekUi.open.add(key);
  weekSetPanel("tasklist");
  renderWeekTasks();
  const row = weekUi.view.list.querySelector(`[data-week-item="${key}"]`);
  if (row) weekScroll(row,row.querySelector("summary,.wk-task-head"));
}

function weekAdvicePanel(advice) {
  const panel = node("section","wk-advice");
  if (advice.date) panel.append(node("p","",t(`开放于 ${advice.date} · 14:30 UTC`,`Opens ${advice.date} at 14:30 UTC`)));
  if (advice.note?.zh || advice.note?.en) panel.append(node("p","",t(advice.note.zh,advice.note.en)));
  const builds = node("div","wk-advice-list");
  function addBuilds() {
    builds.replaceChildren();
    for (const pick of advice.builds || []) {
      const key = tuneCarKey(pick.car);
      const car = carRoster.get(key);
      const tune = tunedCars.get(key)?.find(build => build.code === pick.code);
      if (!car || !tune) continue;
      const item = node("section","wk-advice-build");
      item.append(carNameHeading(car,"h5",""));
      if (pick.note?.zh || pick.note?.en) item.append(node("p","",t(pick.note.zh,pick.note.en)));
      item.append(tuneCard(tune,false));
      builds.append(item);
    }
  }
  if (advice.builds?.length) {
    panel.append(builds);
    if (tuneData) addBuilds();
    else queueMicrotask(() => {
      if (!builds.isConnected) return;
      const details = builds.closest("details");
      const loadBuilds = () => {
        if (details && !details.open) return;
        details?.removeEventListener("toggle",loadBuilds);
        showPendingData(builds,loadBaseTunes(),addBuilds);
      };
      if (details && !details.open) details.addEventListener("toggle",loadBuilds);
      else loadBuilds();
    });
  }
  const citations = (advice.sources || []).map(source => link(source.url,
    typeof source.name === "object" ? t(source.name.zh,source.name.en) : source.name));
  if (citations.length) panel.append(sourceDisclosure(citations));
  return panel;
}

function weekTaskRow(task) {
  const text = weekTaskText(task);
  const reward = !task.requirement || task.bucket !== "race" ? null : weekUi.view.rewards.find(row => !row.points && row.event === task.name);
  const chips = ["race","stunt"].includes(task.bucket) ? weekRestriction(text.goal) : null;
  const steps = !chips && text.goal.includes(" → ") ? text.goal.split(" → ").map(step => step.trim()).filter(Boolean) : null;
  const long = !chips && !steps && text.goal.length > 80;
  const expandable = Boolean(text.course || steps || long || task.advice);
  // A short condition that cannot be split into chips (a sentence, say) stays visible even when the row expands to show its route.
  const inline = Boolean(text.goal) && !chips && !steps && !long;
  const item = node("li","wk-task is-" + task.bucket);
  item.dataset.weekItem = task.key;
  const wrap = node(expandable ? "details" : "div","wk-task-wrap");
  const head = node(expandable ? "summary" : "div","wk-task-head");
  const line = node("span","wk-task-line");
  line.append(node("strong","wk-task-title",text.title),node("span","task-kind",text.kindLabel));
  head.append(line);
  const sub = node("span","wk-task-sub");
  if (reward) sub.append(node("span","wk-chip is-reward",t("奖励车 · ","Reward · ") + displayCarName(data.cars[reward.name])));
  if (chips) for (const chip of chips) sub.append(node("span","wk-chip",chip));
  else if (inline) sub.append(node("span","wk-task-goal",text.goal));
  else if (steps) sub.append(node("span","wk-task-goal is-clamp",steps[0] + " …"));
  else if (long) sub.append(node("span","wk-task-goal is-clamp",text.goal));
  if (sub.children.length) head.append(sub);
  wrap.append(head);
  if (expandable) {
    const body = node("div","wk-task-body");
    if (steps) {
      const list = node("ol","wk-steps");
      for (const step of steps) list.append(node("li","",step));
      body.append(list);
    } else if (long) body.append(node("p","",text.goal));
    if (text.course) body.append(node("p","wk-course",t("路线：","Route: ") + text.course));
    if (task.advice) body.append(node("h4","",t("实战建议","How to complete it")),weekAdvicePanel(task.advice));
    wrap.append(body);
    wrap.open = weekUi.open.has(task.key);
    wrap.addEventListener("toggle",() => {
      if (wrap.open) weekUi.open.add(task.key);
      else weekUi.open.delete(task.key);
    });
  }
  item.append(wrap);
  return item;
}

function renderWeekTasks() {
  const view = weekUi.view;
  if (!view?.list) return;
  for (const [key,button] of view.tabButtons) button.setAttribute("aria-pressed",String(weekUi.tab === key));
  const rows = weekUi.tab === "all" ? view.tasks : view.tasks.filter(task => task.bucket === weekUi.tab);
  view.list.replaceChildren(...rows.map(weekTaskRow));
}

// The group buttons are created once and only their pressed state changes, so keyboard focus stays on the control being used.
function buildWeekTaskTabs() {
  const view = weekUi.view;
  const present = WEEK_BUCKETS.filter(([key]) => view.tasks.some(task => task.bucket === key));
  if (weekUi.tab !== "all" && !present.some(([key]) => key === weekUi.tab)) weekUi.tab = present[0]?.[0] || "all";
  const choices = [...present.map(entry => [entry[0],weekBucketLabel(entry),view.tasks.filter(task => task.bucket === entry[0]).length]),["all",t("全部","All"),view.tasks.length]];
  view.tabButtons = new Map();
  view.tabs.replaceChildren(...choices.map(([key,label,count]) => {
    const button = node("button","small-action wk-tab",label + " · " + count);
    button.type = "button";
    button.addEventListener("click",() => {
      weekUi.tab = key;
      renderWeekTasks();
    });
    view.tabButtons.set(key,button);
    return button;
  }));
}

function renderWeekRoute() {
  const view = weekUi.view;
  const plan = view?.plan;
  if (!plan) return;
  if (weekUi.route >= plan.plans.length || weekUi.route < 0) weekUi.route = 0;
  view.routeButtons.forEach((button,index) => button.setAttribute("aria-pressed",String(weekUi.route === index)));
  const steps = node("ol","wk-route-steps");
  for (const index of plan.plans[weekUi.route][2]) {
    const [score,name,instruction,url,eventName] = plan.steps[index];
    const item = node("li");
    const step = node("details","wk-step");
    step.open = !weekPhone.matches;
    const head = node("summary","wk-step-head");
    head.append(node("span","wk-score","+" + score),node("strong","",guideText("titles",name)));
    const body = node("div","wk-step-body");
    body.append(node("span","wk-step-text",guideText("instructions",instruction)));
    if (url) body.append(link(url,"查看位置图"));
    const task = eventName && view.tasks.find(task => task.name === eventName && task.advice);
    if (task) {
      const advice = node("button","small-action",t("查看任务攻略","See task guide"));
      advice.type = "button";
      advice.addEventListener("click",() => weekShowTask(task.key));
      body.append(advice);
    }
    step.append(head,body);
    item.append(step);
    steps.append(item);
  }
  view.routeSteps.replaceChildren(steps);
}

function buildWeekRouteTabs() {
  const view = weekUi.view;
  view.routeButtons = view.plan.plans.map(([,title],index) => {
    const button = node("button","small-action wk-tab",title);
    button.type = "button";
    button.addEventListener("click",() => {
      weekUi.route = index;
      renderWeekRoute();
    });
    return button;
  });
  view.routeTabs.replaceChildren(...view.routeButtons);
}

function weekCar(row) {
  return data.cars[row.name];
}

function weekPointCard(row, plan) {
  const car = weekCar(row);
  const card = node("article","wk-card is-points");
  card.append(carPicture(car,row));
  const body = node("div","wk-card-body");
  body.append(node("span","wk-ribbon",unlockThreshold(row)),carNameHeading(car,"h4",""));
  const state = guideState(row);
  body.append(node("p",state.live ? "wk-state" : "wk-state is-ended",state.label));
  const actions = node("div","wk-actions");
  actions.append(guideLink(t("获取攻略","Unlock guide"),row.series,row,"small-action guide-link vehicle-action"));
  const route = weekRouteIndex(plan,row);
  if (route >= 0 && row.season !== "Series") {
    const button = node("button","small-action",t("拿分路线 ↓","Points route ↓"));
    button.type = "button";
    button.addEventListener("click",() => weekShowRoute(route));
    actions.append(button);
  }
  body.append(actions);
  card.append(body);
  return card;
}

function weekTaskRewardCard(row, tasks) {
  const car = weekCar(row);
  const card = node("article","wk-card is-task");
  card.append(carPicture(car,row));
  const body = node("div","wk-card-body");
  body.append(node("span","wk-kind",guideText("kinds",row.kind)),carNameHeading(car,"h4",""));
  const requirementText = row.requirement ? guideText("requirements",row.requirement) : "";
  const requirement = requirementText ? weekRestriction(requirementText) : null;
  body.append(node("p","wk-event",guideText("titles",row.event)));
  if (requirement) {
    const chips = node("p","wk-chips");
    for (const part of requirement) chips.append(node("span","wk-chip",part));
    body.append(chips);
  } else if (requirementText) body.append(node("p","wk-event is-req",requirementText));
  const actions = node("div","wk-actions");
  actions.append(guideLink(t("获取攻略","Unlock guide"),row.series,row,"small-action guide-link vehicle-action"));
  const task = tasks.find(item => item.name === row.event && item.bucket === "race");
  if (task) {
    const button = node("button","small-action",t("查看任务 ↓","See the task ↓"));
    button.type = "button";
    button.addEventListener("click",() => weekShowTask(task.key));
    actions.append(button);
  }
  body.append(actions);
  card.append(body);
  return card;
}

function weekHeader(number, entry, weeklyRewards, tasks) {
  const head = node("header","wk-head");
  head.dataset.weekSection = "top";
  const main = node("div","wk-head-main");
  const period = node("div","stage-meta");
  const live = node("span","stage-live",t("进行中","Live"));
  period.append(node("span","stage-badge","S" + number + " · " + localized(seasons[currentSeason])),node("span","stage-date",dateRange(number,currentSeason)),live);
  const title = node("h2","",t("本周","This week") + " · " + seriesName(entry));
  title.id = "week-title";
  const stats = node("ul","wk-stats");
  const counts = [[weeklyRewards.filter(row => row.points).length,"积分奖","Point rewards"],[weeklyRewards.filter(row => !row.points).length,"任务奖","Task rewards"],
    [tasks.filter(task => task.bucket !== "rivals").length,"本周任务","Weekly tasks"],[tasks.filter(task => task.bucket === "rivals").length,null,null]];
  for (const [count,zh,en] of counts) {
    if (!count) continue;
    const item = node("li");
    item.append(node("strong","",String(count)),node("span","",zh ? t(zh,en) : guideText("kinds","Monthly Rivals")));
    stats.append(item);
  }
  main.append(period,title,stats);

  const side = node("div","wk-head-side");
  const end = calendar.get(number).get(currentSeason).end;
  const clock = node("div","wk-clock");
  const value = node("strong","wk-clock-value");
  clock.append(node("span","wk-clock-label",t("距本周轮换","Rotation in")),value);
  clock.title = t("本周结束于 ","Week ends ") + new Intl.DateTimeFormat(t("zh-CN","en-US"),{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}).format(end);
  const tick = () => {
    if (document.hidden) return;
    const left = Math.max(0,end - Date.now());
    if (!left) {
      live.hidden = true;
      value.textContent = t("已结束","Ended");
      return;
    }
    const days = Math.floor(left / 86400000);
    const hours = Math.floor(left % 86400000 / 3600000);
    const minutes = Math.floor(left % 3600000 / 60000);
    value.textContent = days ? t(days + " 天 " + hours + " 小时",days + "d " + hours + "h") : t(hours + " 小时 " + minutes + " 分",hours + "h " + minutes + "m");
  };
  tick();
  const timer = setInterval(tick,30000);
  document.addEventListener("visibilitychange",tick);
  stopHeroClock = () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange",tick);
  };
  const weeks = node("ol","wk-weeks");
  weeks.setAttribute("aria-label",t("本赛季四周","Weeks in this series"));
  for (const key of Object.keys(seasons).slice(1)) {
    if (!data.guideWeeks?.[number]?.[key] && !data.rewards.some(row => row.series === number && row.season === key)) continue;
    const state = windowState(number,key);
    const item = node("li","is-" + state);
    if (state === "live") item.setAttribute("aria-current","step");
    item.append(node("strong","",localized(seasons[key])),node("span","",dateRange(number,key)));
    weeks.append(item);
  }
  side.append(clock,weeks);
  head.append(main,side);
  return head;
}

function renderWeek() {
  const dashboard = node("div","weekly-dashboard week-page wk");
  results.append(dashboard);
  const number = currentSeason ? currentSeries : focusSeries;
  const archives = node("div","weekly-archive");
  archives.dataset.weekSection = "guides";
  archives.append(guideLink(t("历季攻略","All series guides"),0,null,"small-action guide-link"));

  if (!currentSeason) {
    if (focusSeries) archives.prepend(guideLink(t("最近收录的赛季","Latest listed series"),focusSeries,null,"small-action guide-link"));
    const message = node("section","weekly-banner");
    message.append(node("h2","weekly-banner-content",t("当周攻略待收录","This week's guide is pending")));
    dashboard.append(message,archives);
    return;
  }

  const entry = data.series[number];
  const weeklyRewards = data.rewards.filter(row => row.series === number && row.season === currentSeason);
  const tasks = weekTasks(number,currentSeason);
  const plan = weekPlan(number);
  weekUi.view = {tasks,plan,rewards:weeklyRewards};
  const head = weekHeader(number,entry,weeklyRewards,tasks);
  const chips = node("nav","week-chips");
  chips.setAttribute("aria-label",t("本周内容","On this page"));
  head.append(chips);
  const bar = node("nav","wk-tabbar");
  bar.setAttribute("aria-label",t("本周内容","On this page"));
  const panels = [];
  weekUi.view.dashboard = dashboard;
  weekUi.view.bar = bar;
  weekUi.view.panels = panels;
  // Desktop: jump chips in the header. Phone: the same entries switch the visible panel in a sticky bar.
  const addEntry = (key, label, target) => {
    panels.push(key);
    target.dataset.panelkey = key;
    const chip = node("button","small-action week-chip",label);
    chip.type = "button";
    chip.addEventListener("click",() => weekGo(key,target));
    chips.append(chip);
    const tab = node("button","small-action wk-bar-tab",label);
    tab.type = "button";
    tab.dataset.panel = key;
    tab.setAttribute("aria-pressed","false");
    tab.addEventListener("click",() => weekGo(key,target));
    bar.append(tab);
  };
  dashboard.append(head,bar);

  if (weeklyRewards.length) {
    const prizes = node("section","wk-prizes");
    prizes.dataset.weekSection = "prizes";
    prizes.append(node("h3","",t("本周奖励车","This week's reward cars")));
    const grid = node("div","wk-prize-grid");
    const pointRows = weeklyRewards.filter(row => row.points);
    const taskRows = weeklyRewards.filter(row => !row.points);
    if (pointRows.length) {
      const box = node("div","wk-group is-points");
      box.append(node("p","wk-group-head",t("积分奖励 · 拿分直接解锁","Point rewards · unlocked by points")));
      const cards = node("div","wk-cards");
      for (const row of pointRows) cards.append(weekPointCard(row,plan));
      box.append(cards);
      if (plan) {
        const shortcuts = node("div","wk-shortcuts");
        shortcuts.append(node("span","",t("拿分路线","Points routes")));
        plan.plans.forEach(([,title],index) => {
          const button = node("button","small-action",title);
          button.type = "button";
          button.addEventListener("click",() => weekShowRoute(index));
          shortcuts.append(button);
        });
        box.append(shortcuts);
      }
      grid.append(box);
    }
    if (taskRows.length) {
      const box = node("div","wk-group is-tasks");
      box.append(node("p","wk-group-head",t("任务奖励 · 完成赛事任务解锁","Task rewards · unlocked by finishing events")));
      const cards = node("div","wk-cards");
      for (const row of taskRows) cards.append(weekTaskRewardCard(row,tasks));
      box.append(cards);
      grid.append(box);
    }
    prizes.append(grid);
    dashboard.append(prizes);
    addEntry("prizes",t("奖励车","Reward cars"),prizes);
  } else {
    dashboard.append(node("p","empty",t("本周奖励车待收录。","This week's reward cars are pending.")));
  }

  if (plan || tasks.length) {
    const work = node("div","wk-work" + (plan && tasks.length ? "" : " is-single"));
    work.dataset.weekSection = "tasks";
    if (plan) {
      const panel = node("section","wk-panel wk-route");
      panel.dataset.weekSection = "routes";
      panel.append(node("h3","",t("参考拿分路线","Points routes")));
      if (plan.note) panel.append(node("p","wk-note",guideText("instructions",plan.note)));
      weekUi.view.routeTabs = node("div","wk-tabs");
      weekUi.view.routeTabs.setAttribute("role","group");
      weekUi.view.routeTabs.setAttribute("aria-label",t("拿分路线","Points routes"));
      weekUi.view.routeSteps = node("div","wk-route-body");
      weekUi.view.routePanel = panel;
      panel.append(weekUi.view.routeTabs,weekUi.view.routeSteps);
      work.append(panel);
      buildWeekRouteTabs();
      renderWeekRoute();
      addEntry("routes",t("拿分路线","Points routes"),panel);
    }
    if (tasks.length) {
      const panel = node("section","wk-panel wk-tasks");
      panel.dataset.weekSection = "tasklist";
      panel.append(node("h3","",t("当期任务清单","This week's tasks")));
      weekUi.view.tabs = node("div","wk-tabs");
      weekUi.view.tabs.setAttribute("role","group");
      weekUi.view.tabs.setAttribute("aria-label",t("任务类型","Task types"));
      weekUi.view.list = node("ul","wk-task-list");
      panel.append(weekUi.view.tabs,weekUi.view.list);
      work.append(panel);
      buildWeekTaskTabs();
      renderWeekTasks();
      addEntry("tasklist",t("任务清单","Tasks"),panel);
    }
    dashboard.append(work);
  }

  const seriesRewards = pointRewards.filter(row => row.series === number && row.kind === "Series Reward");
  if (seriesRewards.length) {
    const total = node("section","wk-series");
    total.dataset.weekSection = "series";
    total.append(node("h3","",t("赛季总积分奖励","Series point rewards")));
    const cards = node("div","wk-cards");
    for (const row of seriesRewards) cards.append(weekPointCard(row,null));
    total.append(cards);
    if (plan?.seriesNote) {
      // The thresholds come from the series reward rows (60 / 120 in some series, 80 / 160 in others).
      const goals = seriesRewards.map(row => row.points).filter(Boolean).sort((a,b) => a - b).join(" / ");
      const how = node("details","wk-how");
      how.append(node("summary","",goals ? t("怎么凑够 " + goals + " 分","How to reach " + goals + " points") : t("赛季积分说明","How series points work")),
        node("p","",guideText("instructions",plan.seriesNote)));
      total.append(how);
    }
    dashboard.append(total);
    addEntry("series",t("赛季总奖励","Series rewards"),total);
  }
  const wanted = weekPanelForSection(pendingWeekSection) || (panels.includes(weekUi.panel) ? weekUi.panel : panels[0]);
  if (wanted) weekSetPanel(wanted);
  archives.prepend(guideLink(t("本赛季完整攻略","Full series guide"),number,null,"small-action guide-link"));
  dashboard.append(archives);

  const sources = new Map();
  if (entry.source) sources.set(entry.source,localized("赛季公告"));
  if (entry.calendar) sources.set(entry.calendar,t("官方奖励日历","Official reward calendar"));
  for (const [label,url] of plan?.links || []) if (!sources.has(url)) sources.set(url,label);
  for (const [,name,,url] of plan?.steps || []) if (url && !sources.has(url)) sources.set(url,guideText("titles",name) + " · " + t("位置参考","Location guide"));
  if (tasks.length) {
    sources.set("https://forza.labsgg.com/series/details","历周赛事卡与截图");
    for (const key of [currentSeason,"Series"]) for (const [label,url] of data.guideWeekSources?.[number]?.[key] || []) if (!sources.has(url)) sources.set(url,label);
  }
  if (sources.size) {
    const disclosure = node("details","weekly-sources");
    disclosure.dataset.weekSection = "sources";
    disclosure.append(node("summary","",t("当周资料来源","Sources for this week")));
    guideSources(disclosure,[...sources].map(([url,label]) => [label,url]));
    dashboard.append(disclosure);
  }
}
