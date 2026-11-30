let liveryPacks = FH6Data.peek("liveries");
let liveryLimit = 9;

function readLiveryRoute(scroll = false) {
  if (location.hash !== "#liveries") return false;
  setView("liveries");
  if (scroll) window.scrollTo(0,0);
  return true;
}

let rankingsData;
function readRankingsRoute(scroll = false) {
  if (location.hash !== "#rankings") return false;
  setView("rankings");
  if (scroll) window.scrollTo(0,0);
  return true;
}

function openRankingsView() {
  rankingsData ??= FH6Data.peek("rankings");
  if (!rankingsData) {
    showDataLoading("rankings");
    return;
  }
  renderTrackRankings(results, rankingsData, {
    t,
    carName: name => displayCarName(carRoster.get(tuneCarKey(name)) || {name}),
    carImage: name => carRoster.get(tuneCarKey(name))?.image || "",
    copy: (code,button) => copyText(code,button,t("调教码","Tune code"))
  });
}

function liveryCard(car, designs) {
  const card = node("article","livery-card");
  const cover = link(designs[0].source,"","livery-cover");
  const previewLabel = t("打开来源视频","Open source video");
  const placeholder = node("span","",t("暂无已核实的实机图","No verified preview yet"));
  const sourceBadge = node("small","",previewLabel + " ↗");
  cover.append(placeholder,sourceBadge);
  const body = node("div","livery-body");
  body.append(carNameHeading(car,"h3"));
  let select;
  if (designs.length > 1) {
    select = node("select","livery-picker");
    select.setAttribute("aria-label",t("选择涂装","Choose a livery") + " · " + displayCarName(car));
    for (const design of designs) select.add(new Option(t(...design.name),design.code));
    body.append(select);
  } else {
    body.append(node("p","livery-name",t(...designs[0].name)));
  }
  const credits = node("div","livery-credits");
  const codeRow = node("div","tune-code-row");
  const code = node("code");
  const copy = node("button","copy-code");
  copy.type = "button";
  codeRow.append(code,copy);
  body.append(credits,codeRow);
  card.append(cover,body);
  let selected;
  function showDesign(design) {
    selected = design;
    const preview = design.preview;
    const designName = displayCarName(car) + " · " + t(...design.name);
    cover.href = preview?.at != null ? design.source.split("?")[0] + "?t=" + preview.at : design.source;
    cover.setAttribute("aria-label",previewLabel + " · " + designName + " · " + design.code);
    cover.querySelector("img")?.remove();
    placeholder.hidden = false;
    placeholder.textContent = design.previewIssue === "conflictingCodes"
      ? t("原片字幕与作者公布的涂装码不一致，图片待核实","Preview pending: the video and the author's post list different codes")
      : t("暂无已核实的实机图","No verified preview yet");
    if (preview?.src) {
      const picture = node("img");
      picture.alt = designName;
      picture.loading = "lazy";
      picture.decoding = "async";
      picture.referrerPolicy = "no-referrer";
      picture.dataset.code = design.code;
      placeholder.hidden = true;
      picture.addEventListener("error", () => {
        if (selected !== design || !picture.parentNode) return;
        if (preview.full && picture.src !== preview.full) {
          picture.src = preview.full;
          return;
        }
        picture.remove();
        placeholder.textContent = t("实机图暂时无法加载","Preview temporarily unavailable");
        placeholder.hidden = false;
      });
      cover.insertBefore(picture,sourceBadge);
      picture.src = preview.src;
    }
    credits.replaceChildren();
    const artistText = t("涂装师","Painter") + " · " + (design.artist || t("原帖未注明","Uncredited"));
    credits.append(design.artist === design.publisher ? link(design.profile,artistText) : node("span","",artistText));
    if (design.recommender) credits.append(link(design.original,t("推荐","Featured by") + " · " + design.recommender));
    if (design.artist !== design.publisher) credits.append(link(design.profile,t("发布","Posted by") + " · " + design.publisher));
    code.textContent = design.code.match(/.{3}/g).join(" ");
    copy.textContent = t("复制涂装码","Copy livery code");
    copy.setAttribute("aria-label",copy.textContent + " · " + code.textContent);
  }
  select?.addEventListener("change",() => showDesign(designs[select.selectedIndex]));
  copy.addEventListener("click",() => copyText(selected.code,copy,t("涂装码","Livery code")));
  showDesign(designs[0]);
  return card;
}

function renderLiveries() {
  liveryPacks ??= FH6Data.peek("liveries");
  if (!liveryPacks) {
    showDataLoading("liveries");
    return;
  }
  const groups = new Map();
  const terms = searchTerms();
  let count = 0;
  for (const pack of liveryPacks) {
    const car = carRoster.get(tuneCarKey(pack.car));
    if (!car || !matchesFacets(car,false)) continue;
    for (const design of pack.designs) {
      const extra = [...design.name,pack.artist,pack.recommender,pack.publisher,design.code].filter(Boolean).join(" ");
      if (!matchesText(car,terms,extra)) continue;
      if (!groups.has(car)) groups.set(car,[]);
      groups.get(car).push({...pack,...design});
      count++;
    }
  }
  const cars = groups.size;
  setLabel("#result-count",t(cars + " 款车型 · " + count + " 套涂装",
    cars + (cars === 1 ? " car" : " cars") + " · " + count + (count === 1 ? " livery" : " liveries")));
  if (!cars) {
    results.append(node("p","empty",t("没有符合条件的涂装。可以更换关键词或清除筛选。","No matching liveries. Try another search or clear the filters.")));
    return;
  }
  const gallery = node("div","livery-grid");
  for (const [car,designs] of [...groups].slice(0,liveryLimit)) gallery.append(liveryCard(car,designs));
  results.append(gallery);
  if (cars > liveryLimit) {
    const more = node("button","tune-more livery-more",t("显示更多车型","Show more cars"));
    more.type = "button";
    more.addEventListener("click",() => {
      const firstNew = liveryLimit;
      liveryLimit += 9;
      render();
      results.querySelectorAll(".livery-cover")[firstNew]?.focus({preventScroll:true});
    });
    results.append(more);
  }
}
