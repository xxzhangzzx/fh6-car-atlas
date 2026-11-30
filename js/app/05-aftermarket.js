// ---- Aftermarket Cars view: #aftermarket (all sites) and #aftermarket=<point id> (opens one site). ----
// Sites come from MAP_CONFIG.points. Records come from catalog-data.aftermarketInventory:
//   {checked, sources:[{url,label:[zh,en]}], sites:{[pointId]:{vehicles:[{name,bay,pi,price,modified}], bays?:[{label,vehicles}], sources?}}}
// Photos come from catalog-data.aftermarketCarPhotos[vehicle.name] = {url,source,credit,width,height,kind:"aftermarket"|"stock",bay?}.
// Without a photo the stock image of the same model (carRoster) is shown and labelled as a stock reference; without that, a placeholder.
// Layout: a compact scrolling site list on the left; on the right the selected car in a large viewer (opens full-screen), then the site's cars in pages.
const aftermarketUi = {query:"",site:null,bay:0,sort:"",modified:false,sel:null,ctx:null,dialog:null};
const aftermarketPhone = matchMedia("(max-width: 599px)");

function aftermarketPoints() {
  return MAP_CONFIG.points.filter(point => point.layer === "Aftermarket Cars");
}

function aftermarketInventory() {
  const inventory = data.aftermarketInventory;
  return inventory && typeof inventory === "object" ? inventory : null;
}

function aftermarketText(value) {
  return Array.isArray(value) ? t(value[0],value[1] ?? value[0]) : typeof value === "string" ? value : "";
}

function aftermarketBays(point) {
  const entry = aftermarketInventory()?.sites?.[point.id];
  if (!entry || typeof entry !== "object") return [];
  const bays = Array.isArray(entry.bays) && entry.bays.length ? entry.bays : [entry];
  return bays.map(bay => ({
    label:bay.label || bay.name || "",
    vehicles:Array.isArray(bay.vehicles) ? bay.vehicles.filter(vehicle => vehicle && typeof vehicle.name === "string" && vehicle.name.trim()) : []
  })).filter(bay => bay.vehicles.length);
}

// `index` is the record's stable position inside its site, used to keep the selected car across filters, pages and language changes.
// Records of the same car in the same bay that differ only in price share one card listing each recorded price
// (record.count keeps how many records it stands for; the data keeps them all).
function aftermarketRecords(point) {
  const records = [];
  const byCar = new Map();
  aftermarketBays(point).forEach((bay,bayIndex) => bay.vehicles.forEach(vehicle => {
    const key = JSON.stringify([bayIndex,vehicle.bay ?? "",vehicle.name,vehicle.pi ?? "",vehicle.modified === true]);
    const same = byCar.get(key);
    if (same && typeof vehicle.price === "number" && same.prices.length && !same.prices.includes(vehicle.price)) {
      same.prices.push(vehicle.price);
      same.prices.sort((a,b) => a - b);
      same.count += 1;
      return;
    }
    const record = {vehicle,bay:bayIndex,count:1,prices:typeof vehicle.price === "number" ? [vehicle.price] : []};
    if (!same) byCar.set(key,record);
    records.push(record);
  }));
  records.forEach((record,index) => { record.index = index; });
  return records;
}

function aftermarketRecordCount(records) {
  return records.reduce((sum,record) => sum + (record.count || 1),0);
}

// Price for sorting: lowest recorded price going up, highest going down; no recorded price sorts last either way.
function aftermarketSortPrice(record, high) {
  if (record.prices.length) return high ? record.prices[record.prices.length - 1] : record.prices[0];
  return typeof record.vehicle.price === "number" ? record.vehicle.price : null;
}

function aftermarketByPrice(high) {
  return (a,b) => {
    const x = aftermarketSortPrice(a,high), y = aftermarketSortPrice(b,high);
    if (x == null || y == null) return (x == null) - (y == null);
    return high ? y - x : x - y;
  };
}

function aftermarketCar(vehicle) {
  return carRoster.get(tuneCarKey(vehicle.name));
}

function aftermarketCarName(vehicle) {
  const car = aftermarketCar(vehicle);
  return car ? displayCarName(car) : vehicle.name;
}

function aftermarketSpot(point) {
  return MAP_CONFIG.spots.find(spot => spot.pointId === point.id);
}

function aftermarketSiteName(point) {
  const spot = aftermarketSpot(point);
  return spot ? t(...spot.place) : t(...point.name);
}

function aftermarketPI(vehicle) {
  return Number(String(vehicle.pi ?? "").match(/(\d+)\s*$/)?.[1]) || 0;
}

function aftermarketPlaceMatches(point, terms) {
  const spot = aftermarketSpot(point);
  const place = normalize([...point.name,...(spot ? [...spot.place,...spot.direction] : [])].join(" "));
  return terms.every(term => place.includes(term));
}

// Matches the car in Chinese or English whatever the page language is (roster aliases, game names, plain name).
function aftermarketRecordMatches(record, terms) {
  const car = aftermarketCar(record.vehicle);
  return car ? matchesText(car,terms,record.vehicle.name) : terms.every(term => normalize(record.vehicle.name).includes(term));
}

function aftermarketVisibleSites() {
  const terms = searchTerms(aftermarketUi.query);
  return aftermarketPoints().map(point => {
    const records = aftermarketRecords(point);
    const placeHit = !terms.length || aftermarketPlaceMatches(point,terms);
    const hits = aftermarketRecordCount(terms.length ? records.filter(record => aftermarketRecordMatches(record,terms)) : records);
    return {point,records,placeHit,hits};
  }).filter(site => !terms.length || site.placeHit || site.hits);
}

function aftermarketGroups(sites) {
  const order = [["featured","推荐","Featured",site => Boolean(aftermarketSpot(site.point))],
    ["limited","限时","Limited",site => Boolean(site.point.endsAt)],
    ["multi","多车位","Multiple bays",site => site.point.slots > 1],
    ["other","其他地点","Other sites",() => true]];
  const taken = new Set();
  return order.map(([key,zh,en,test]) => {
    const items = sites.filter(site => !taken.has(site) && test(site));
    items.forEach(site => taken.add(site));
    return {key,label:t(zh,en),sites:items};
  }).filter(group => group.sites.length);
}

function aftermarketPhoto(vehicle) {
  const raw = data.aftermarketCarPhotos?.[vehicle.name];
  if (!raw || typeof raw.url !== "string") return null;
  let url;
  try { url = new URL(raw.url); } catch { return null; }
  if (url.protocol !== "https:") return null;
  return {url:url.href,kind:raw.kind === "stock" ? "stock" : "aftermarket",bay:raw.bay || "",width:Number(raw.width) || 0,height:Number(raw.height) || 0};
}

function aftermarketStock(vehicle) {
  const image = aftermarketCar(vehicle)?.image;
  try { return image && new URL(image).protocol === "https:" ? new URL(image).href : ""; } catch { return ""; }
}

// Puts the best available image of a vehicle into `box` (photo first, then the stock image of the same model, then a placeholder).
// label: "short" | "long" adds a type tag inside the box; onKind(kind, photoInfo) reports which image ended up shown.
function aftermarketFill(box, vehicle, {label = "",onKind} = {}) {
  const name = aftermarketCarName(vehicle);
  const photo = aftermarketPhoto(vehicle);
  const stock = aftermarketStock(vehicle);
  const mark = kind => {
    box.classList.remove("is-aftermarket","is-stock","is-empty");
    box.classList.add("is-" + kind);
  };
  const empty = () => {
    mark("empty");
    box.replaceChildren(node("span","am-photo-empty",t("暂无照片","No photo yet")));
    onKind?.("empty",null);
  };
  const show = (src, kind, info) => {
    mark(kind);
    const image = document.createElement("img");
    image.loading = "lazy";
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.alt = name;
    if (info?.width && info?.height) {
      image.width = info.width;
      image.height = info.height;
    }
    image.addEventListener("error",() => {
      if (kind !== "stock" && stock && stock !== src) show(stock,"stock",null);
      else empty();
    },{once:true});
    image.src = src;
    const parts = [image];
    if (label) {
      const long = kind === "stock" ? t("素车参考图","Stock reference") : t("出售现场实机图","In-game sale photo");
      const short = kind === "stock" ? t("素车图","Stock") : t("实机图","In-game");
      const tag = node("span","am-photo-tag",label === "long" ? long : short);
      if (kind !== "stock" && info?.bay) tag.title = t("拍摄于 " + info.bay + " 车位，同款车在其他地点的配置可能不同","Taken at bay " + info.bay + "; the same model may be set up differently elsewhere");
      parts.push(tag);
    }
    box.replaceChildren(...parts);
    onKind?.(kind,info);
  };
  if (photo) show(photo.url,photo.kind,photo);
  else if (stock) show(stock,"stock",null);
  else empty();
}

function aftermarketChips(record, multiBay) {
  const {vehicle} = record;
  const meta = node("span","am-car-meta");
  if (vehicle.pi != null && vehicle.pi !== "") meta.append(node("span","am-chip is-pi",typeof vehicle.pi === "number" ? "PI " + vehicle.pi : String(vehicle.pi)));
  const credits = value => value.toLocaleString("en-US") + " CR";
  if (record.prices?.length > 1) {
    // Only the exact prices seen; a range would suggest any price in between can appear.
    meta.append(node("span","am-chip is-prices",t("已记录售价：" + record.prices.map(credits).join("、"),"Recorded prices: " + record.prices.map(credits).join(", "))));
  } else if (vehicle.price != null && vehicle.price !== "") {
    meta.append(node("span","am-chip",typeof vehicle.price === "number" ? credits(vehicle.price) : String(vehicle.price)));
  } else {
    meta.append(node("span","am-chip is-pending",t("价格待核实","Price to be confirmed")));
  }
  if (vehicle.modified === true) meta.append(node("span","am-chip is-modified",t("改装版","Modified")));
  if (multiBay && vehicle.bay) meta.append(node("span","am-chip is-bay",vehicle.bay));
  return meta;
}

function aftermarketCarCard(record, multiBay, selected) {
  const {vehicle} = record;
  const name = aftermarketCarName(vehicle);
  const card = node("button","am-car-card" + (selected ? " is-selected" : ""));
  card.type = "button";
  card.dataset.index = String(record.index);
  card.title = name;
  if (selected) card.setAttribute("aria-current","true");
  const photo = node("span","am-photo");
  aftermarketFill(photo,vehicle,{label:"short"});
  const body = node("span","am-car-body");
  body.append(node("span","am-car-name",name),aftermarketChips(record,multiBay));
  card.append(photo,body);
  card.addEventListener("click",() => aftermarketSelect(record.index,aftermarketPhone.matches));
  return card;
}

function aftermarketPageSize() {
  return aftermarketPhone.matches ? 6 : 12;
}

function aftermarketCurrent() {
  const ctx = aftermarketUi.ctx;
  if (!ctx) return null;
  const pos = ctx.rows.findIndex(record => record.index === aftermarketUi.sel);
  return pos < 0 ? null : {record:ctx.rows[pos],pos,ctx};
}

function aftermarketViewerBar(current) {
  const {record,pos,ctx} = current;
  const bar = node("div","am-viewer-bar");
  const info = node("div","am-viewer-info");
  const title = node("h3","am-viewer-name",aftermarketCarName(record.vehicle));
  info.append(title,aftermarketChips(record,ctx.multiBay));
  const nav = node("div","am-viewer-nav");
  const prev = node("button","small-action am-step","‹");
  const next = node("button","small-action am-step","›");
  prev.type = next.type = "button";
  prev.disabled = pos === 0;
  next.disabled = pos === ctx.rows.length - 1;
  prev.setAttribute("aria-label",t("上一辆","Previous car"));
  next.setAttribute("aria-label",t("下一辆","Next car"));
  prev.addEventListener("click",() => aftermarketStep(-1));
  next.addEventListener("click",() => aftermarketStep(1));
  nav.append(prev,node("span","am-step-count",(pos + 1) + " / " + ctx.rows.length),next);
  bar.append(info,nav);
  return bar;
}

// The large image: full photo, never cropped, in a fixed-ratio frame. Opens the full-screen viewer.
function aftermarketViewer(current) {
  const {record} = current;
  const wrap = node("section","am-viewer");
  wrap.setAttribute("aria-label",t("车型大图","Large car photo"));
  const stage = node("div","am-stage-wrap");
  const frame = node("figure","am-photo am-stage");
  const note = node("p","am-viewer-note");
  note.hidden = true;
  aftermarketFill(frame,record.vehicle,{label:"long",onKind:(kind,info) => {
    note.hidden = !(kind === "aftermarket" && info?.bay && record.vehicle.bay && info.bay !== record.vehicle.bay);
    if (!note.hidden) note.textContent = t("这张实机图拍摄于 " + info.bay + " 车位，配置可能和这一行不同。","This photo was taken at bay " + info.bay + "; its setup may differ from this row.");
  }});
  frame.addEventListener("click",() => aftermarketOpenLightbox());
  const zoom = node("button","small-action am-zoom",t("放大 ⤢","Enlarge ⤢"));
  zoom.type = "button";
  zoom.setAttribute("aria-label",t("全屏查看 " + aftermarketCarName(record.vehicle),"View " + aftermarketCarName(record.vehicle) + " full screen"));
  zoom.addEventListener("click",() => aftermarketOpenLightbox());
  stage.append(frame,zoom);
  wrap.append(stage,aftermarketViewerBar(current),note);
  return wrap;
}

function aftermarketLightbox() {
  if (aftermarketUi.dialog) return aftermarketUi.dialog;
  const dialog = node("dialog","am-lightbox");
  dialog.setAttribute("aria-labelledby","am-lb-name");
  const bar = node("div","am-lb-bar");
  const tag = node("span","am-lb-tag");
  const name = node("strong","am-lb-name");
  name.id = "am-lb-name";
  const close = node("button","small-action am-lb-close","×");
  close.type = "button";
  bar.append(tag,name,close);
  const scroll = node("div","am-lb-scroll");
  const photo = node("figure","am-lb-photo");
  scroll.append(photo);
  const foot = node("div","am-lb-foot");
  const prev = node("button","small-action am-step","‹");
  const next = node("button","small-action am-step","›");
  const count = node("span","am-step-count");
  const size = node("button","small-action am-lb-size");
  for (const button of [prev,next,size]) button.type = "button";
  foot.append(prev,count,next,size);
  dialog.append(bar,scroll,foot);
  dialog.refs = {tag,name,close,scroll,photo,prev,next,count,size};
  close.addEventListener("click",() => dialog.close());
  prev.addEventListener("click",() => aftermarketStep(-1));
  next.addEventListener("click",() => aftermarketStep(1));
  size.addEventListener("click",() => {
    const actual = photo.classList.toggle("is-actual");
    size.textContent = actual ? t("适应屏幕","Fit to screen") : t("实际大小","Actual size");
  });
  dialog.addEventListener("click",event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("keydown",event => {
    if (event.key === "ArrowLeft") aftermarketStep(-1);
    else if (event.key === "ArrowRight") aftermarketStep(1);
  });
  dialog.addEventListener("close",() => {
    // Back to the list at the car that was last shown.
    // Browsers return focus to the opener after this event, so the card is focused one tick later.
    setTimeout(() => {
      const card = aftermarketUi.panel?.querySelector(".am-car-card[aria-current]");
      if (!card || aftermarketUi.dialog?.open) return;
      card.scrollIntoView({block:"nearest"});
      card.focus({preventScroll:true});
    },0);
  });
  window.addEventListener("hashchange",() => { if (dialog.open) dialog.close(); });
  document.body.append(dialog);
  aftermarketUi.dialog = dialog;
  return dialog;
}

function aftermarketRenderLightbox() {
  const dialog = aftermarketUi.dialog;
  const current = aftermarketCurrent();
  if (!dialog?.open || !current) return;
  const {record,pos,ctx} = current;
  const refs = dialog.refs;
  const name = aftermarketCarName(record.vehicle);
  refs.name.textContent = name;
  refs.photo.className = "am-lb-photo" + (refs.photo.classList.contains("is-actual") ? " is-actual" : "");
  aftermarketFill(refs.photo,record.vehicle,{onKind:(kind,info) => {
    refs.tag.textContent = kind === "stock" ? t("素车参考图","Stock reference") : kind === "empty" ? t("暂无照片","No photo") : t("出售现场实机图","In-game sale photo");
    refs.tag.title = kind === "aftermarket" && info?.bay ? t("拍摄于 " + info.bay + " 车位，同款车在其他地点的配置可能不同","Taken at bay " + info.bay + "; the same model may be set up differently elsewhere") : "";
  }});
  refs.prev.disabled = pos === 0;
  refs.next.disabled = pos === ctx.rows.length - 1;
  refs.prev.setAttribute("aria-label",t("上一辆","Previous car"));
  refs.next.setAttribute("aria-label",t("下一辆","Next car"));
  refs.close.setAttribute("aria-label",t("关闭大图","Close photo"));
  refs.count.textContent = (pos + 1) + " / " + ctx.rows.length + " · " + aftermarketSiteName(ctx.point);
  refs.size.textContent = refs.photo.classList.contains("is-actual") ? t("适应屏幕","Fit to screen") : t("实际大小","Actual size");
  refs.scroll.scrollTo(0,0);
}

function aftermarketOpenLightbox() {
  if (!aftermarketCurrent()) return;
  const dialog = aftermarketLightbox();
  if (!dialog.open) {
    dialog.refs.photo.classList.remove("is-actual");
    dialog.showModal();
  }
  aftermarketRenderLightbox();
}

function aftermarketStep(delta) {
  const current = aftermarketCurrent();
  if (!current) return;
  const next = current.ctx.rows[current.pos + delta];
  if (!next) return;
  // Keyboard users stepping in the page viewer keep their place: the viewer is rebuilt, so focus moves to the matching new button.
  const inViewer = !aftermarketUi.dialog?.open && document.activeElement?.closest?.(".am-viewer");
  aftermarketSelect(next.index,false,true);
  if (!inViewer) return;
  const [prev,following] = aftermarketUi.panel.querySelectorAll(".am-viewer .am-step");
  const wanted = delta < 0 ? prev : following;
  const other = delta < 0 ? following : prev;
  (wanted && !wanted.disabled ? wanted : other && !other.disabled ? other : aftermarketUi.panel.querySelector(".am-viewer .am-zoom"))?.focus({preventScroll:true});
}

// Selecting a car keeps the viewer on it. If it is on this page only the highlight and viewer change (focus stays put); otherwise the page turns.
function aftermarketSelect(index, openViewer, keepFocus) {
  const ctx = aftermarketUi.ctx;
  aftermarketUi.sel = index;
  const pos = ctx.rows.findIndex(record => record.index === index);
  if (pos < 0) return;
  if (Math.floor(pos / ctx.size) === ctx.page) {
    for (const card of aftermarketUi.panel.querySelectorAll(".am-car-card")) {
      const on = card.dataset.index === String(index);
      card.classList.toggle("is-selected",on);
      if (on) card.setAttribute("aria-current","true");
      else card.removeAttribute("aria-current");
    }
    const current = aftermarketCurrent();
    aftermarketUi.panel.querySelector(".am-viewer")?.replaceWith(aftermarketViewer(current));
  } else {
    renderAftermarketPanel();
  }
  aftermarketRenderLightbox();
  if (openViewer) aftermarketOpenLightbox();
  else if (!aftermarketUi.dialog?.open && !keepFocus) {
    const top = aftermarketUi.panel.querySelector(".am-viewer")?.getBoundingClientRect().top ?? 0;
    if (top < 70) window.scrollBy({top:top - 90,behavior:"auto"});
  }
}

function aftermarketPager(ctx) {
  const total = ctx.rows.length;
  const pages = Math.ceil(total / ctx.size);
  if (pages <= 1) return null;
  const page = ctx.page;
  const nav = node("nav","am-pager");
  nav.setAttribute("aria-label",t("车型分页","Car pages"));
  const label = node("p","am-pager-label",t("第 " + (page + 1) + " / " + pages + " 页 · " + (page * ctx.size + 1) + "–" + Math.min(total,(page + 1) * ctx.size) + " / " + total,
    "Page " + (page + 1) + " of " + pages + " · " + (page * ctx.size + 1) + "–" + Math.min(total,(page + 1) * ctx.size) + " of " + total));
  label.setAttribute("aria-live","polite");
  label.tabIndex = -1;
  const row = node("div","am-pager-row");
  for (const [action,text,zh,en,target,disabled] of [["first","«","第一页","First page",0,page === 0],["prev","‹","上一页","Previous page",page - 1,page === 0],
    ["next","›","下一页","Next page",page + 1,page === pages - 1],["last","»","最后一页","Last page",pages - 1,page === pages - 1]]) {
    const button = node("button","small-action",text);
    button.type = "button";
    button.dataset.pager = action;
    button.disabled = disabled;
    button.setAttribute("aria-label",t(zh,en));
    button.addEventListener("click",() => {
      // The viewer follows: turning the page selects the first car of the new page.
      aftermarketUi.sel = ctx.rows[target * ctx.size].index;
      renderAftermarketPanel(action);
      aftermarketRenderLightbox();
    });
    row.append(button);
  }
  nav.append(label,row);
  return nav;
}

function aftermarketSetSite(id) {
  if (aftermarketUi.site !== id) {
    aftermarketUi.site = id;
    aftermarketUi.bay = 0;
    aftermarketUi.sel = null;
    aftermarketUi.modified = false;
  }
  if (currentView === "aftermarket") {
    const url = new URL(window.location.href);
    url.hash = "aftermarket=" + encodeURIComponent(id);
    window.history.replaceState(null,"",url);
  }
  renderAftermarketSwitcher();
  renderAftermarketPanel();
  const top = aftermarketUi.panel.getBoundingClientRect().top;
  if (top < 80 || top > innerHeight * .7) window.scrollBy({top:top - 90,behavior:reducedMotion.matches ? "auto" : "smooth"});
}

function renderAftermarketSwitcher() {
  const sites = aftermarketVisibleSites();
  const terms = searchTerms(aftermarketUi.query);
  if (sites.length && !sites.some(site => site.point.id === aftermarketUi.site)) {
    aftermarketUi.site = sites[0].point.id;
    aftermarketUi.bay = 0;
    aftermarketUi.sel = null;
    aftermarketUi.modified = false;
  }
  const groups = aftermarketGroups(sites);
  const ordered = groups.flatMap(group => group.sites);
  const count = site => terms.length && !site.placeHit ? site.hits : aftermarketRecordCount(site.records);
  aftermarketUi.count.textContent = t("地点 " + sites.length + " / " + aftermarketPoints().length + (terms.length ? " · 匹配车型 " + sites.reduce((sum,site) => sum + (site.placeHit ? 0 : site.hits),0) : ""),
    "Sites " + sites.length + " of " + aftermarketPoints().length + (terms.length ? " · matching cars " + sites.reduce((sum,site) => sum + (site.placeHit ? 0 : site.hits),0) : ""));

  aftermarketUi.select.replaceChildren(...groups.map(group => {
    const optgroup = node("optgroup");
    optgroup.label = group.label;
    optgroup.append(...group.sites.map(site => {
      const option = node("option","",aftermarketSiteName(site.point) + " · " + count(site));
      option.value = site.point.id;
      return option;
    }));
    return optgroup;
  }));
  aftermarketUi.select.value = aftermarketUi.site || "";
  aftermarketUi.select.disabled = !sites.length;

  const index = ordered.findIndex(site => site.point.id === aftermarketUi.site);
  aftermarketUi.prev.disabled = index <= 0;
  aftermarketUi.next.disabled = index < 0 || index >= ordered.length - 1;
  aftermarketUi.prev.onclick = () => aftermarketSetSite(ordered[index - 1].point.id);
  aftermarketUi.next.onclick = () => aftermarketSetSite(ordered[index + 1].point.id);

  aftermarketUi.sites.replaceChildren(...groups.flatMap(group => {
    const heading = node("li","am-group",group.label + " · " + group.sites.length);
    heading.setAttribute("role","presentation");
    return [heading,...group.sites.map(site => {
      const item = node("li");
      const button = node("button","am-site-item");
      button.type = "button";
      button.dataset.pointId = site.point.id;
      if (site.point.id === aftermarketUi.site) button.setAttribute("aria-current","true");
      button.append(node("span","am-site-name",aftermarketSiteName(site.point)),node("span","am-site-count",String(count(site))));
      button.addEventListener("click",() => aftermarketSetSite(site.point.id));
      item.append(button);
      return item;
    })];
  }));
  const current = aftermarketUi.sites.querySelector('[aria-current="true"]');
  if (current) {
    const list = aftermarketUi.sites;
    list.scrollTop = Math.max(0,current.offsetTop - list.clientHeight / 2 + current.offsetHeight / 2);
  }
}

function renderAftermarketPanel(focusAction) {
  const panel = aftermarketUi.panel;
  const terms = searchTerms(aftermarketUi.query);
  const site = aftermarketVisibleSites().find(item => item.point.id === aftermarketUi.site);
  if (!site) {
    aftermarketUi.ctx = null;
    panel.replaceChildren(node("p","am-none",t("没有匹配的地点或车型。可以换个关键词。","No site or car matches. Try another keyword.")));
    return;
  }
  const {point} = site;
  const bays = aftermarketBays(point);
  const multiBay = bays.length > 1;
  let rows = terms.length && !site.placeHit ? site.records.filter(record => aftermarketRecordMatches(record,terms)) : site.records;
  const baseRows = rows;
  if (multiBay && aftermarketUi.bay) rows = rows.filter(record => record.bay === aftermarketUi.bay - 1);
  if (aftermarketUi.modified) rows = rows.filter(record => record.vehicle.modified === true);
  if (aftermarketUi.sort === "pi") rows = rows.slice().sort((a,b) => aftermarketPI(b.vehicle) - aftermarketPI(a.vehicle));
  else if (aftermarketUi.sort === "price-high") rows = rows.slice().sort(aftermarketByPrice(true));
  else if (aftermarketUi.sort === "price-low") rows = rows.slice().sort(aftermarketByPrice(false));
  const size = aftermarketPageSize();
  // The selected car stays selected while it is still in the filtered list; otherwise the first car is selected. The page follows the selection.
  let pos = rows.findIndex(record => record.index === aftermarketUi.sel);
  if (pos < 0) pos = 0;
  aftermarketUi.sel = rows[pos]?.index ?? null;
  const page = Math.floor(pos / size);
  const ctx = {point,rows,size,page,multiBay};
  aftermarketUi.ctx = ctx;

  const head = node("header","am-panel-head");
  const top = node("div","am-top");
  const title = node("h3","",aftermarketSiteName(point));
  title.tabIndex = -1;
  const locate = node("button","small-action am-locate",t("在地图上定位","Locate on map"));
  locate.type = "button";
  locate.setAttribute("aria-label",t("在首页地图上定位：","Show on the home map: ") + title.textContent);
  locate.addEventListener("click",() => locateOnHomeMap(point.id));
  top.append(title,locate);
  const slots = point.slots || 1;
  const badges = node("p","am-badges");
  if (aftermarketSpot(point)) badges.append(node("span","am-badge is-featured",t("推荐","Featured")));
  if (point.endsAt) badges.append(node("span","am-badge is-temp",t("限时点","Limited")));
  const recordCount = aftermarketRecordCount(site.records);
  badges.append(node("span","am-badge",t(recordCount + " 条记录 · " + slots + " 个车位",recordCount + " records · " + slots + (slots > 1 ? " bays" : " bay"))));
  head.append(top,badges);
  if (point.endsAt) {
    const passed = Date.parse(point.endsAt) <= Date.now();
    head.append(node("p","am-line",t("第 7 赛季限时车位，来自实机观测，预计 2026-12-03 14:30 UTC 前后结束" + (passed ? "（已过这个时间，可能已移除）" : "") + "，开放状态以游戏为准。",
      "Series 7 limited bay seen in game, expected to end around 2026-12-03 14:30 UTC" + (passed ? " (that time has passed, so it may be gone)" : "") + ". Whether it is open is for the game to say.")));
  }
  const spot = aftermarketSpot(point);
  if (spot) {
    const car = carRoster.get(tuneCarKey(spot.car));
    head.append(node("p","am-line",t("曾出现的特别版：","Forza Edition seen here: ") + (car ? displayCarName(car) : spot.car) + " · " + spot.pi));
  }

  const tools = node("div","am-tools");
  if (multiBay) {
    const tabs = node("div","am-bays");
    tabs.setAttribute("role","group");
    tabs.setAttribute("aria-label",t("车位","Bays"));
    const choices = [[0,t("全部车位","All bays"),baseRows.length],...bays.map((bay,index) => [index + 1,aftermarketText(bay.label) || t("车位 " + (index + 1),"Bay " + (index + 1)),
      baseRows.filter(record => record.bay === index).length])];
    for (const [value,label,total] of choices) {
      const button = node("button","small-action am-bay-tab",label + " · " + total);
      button.type = "button";
      button.setAttribute("aria-pressed",String(aftermarketUi.bay === value));
      button.addEventListener("click",() => {
        aftermarketUi.bay = value;
        renderAftermarketPanel();
        aftermarketRenderLightbox();
      });
      tabs.append(button);
    }
    tools.append(tabs);
  }
  const modifiedCount = baseRows.filter(record => record.vehicle.modified === true).length;
  if (baseRows.length > 4) {
    const only = node("button","small-action am-toggle",t("只看改装版 · " + modifiedCount,"Modified only · " + modifiedCount));
    only.type = "button";
    only.setAttribute("aria-pressed",String(aftermarketUi.modified));
    only.addEventListener("click",() => {
      aftermarketUi.modified = !aftermarketUi.modified;
      renderAftermarketPanel();
      aftermarketRenderLightbox();
    });
    const sort = node("select");
    sort.setAttribute("aria-label",t("排序","Sort"));
    for (const [value,zh,en] of [["","默认顺序","Default order"],["pi","PI 从高到低","PI high to low"],["price-high","价格从高到低","Price high to low"],["price-low","价格从低到高","Price low to high"]]) {
      const option = node("option","",t(zh,en));
      option.value = value;
      sort.append(option);
    }
    sort.value = aftermarketUi.sort;
    sort.addEventListener("change",() => {
      aftermarketUi.sort = sort.value;
      renderAftermarketPanel();
      aftermarketRenderLightbox();
    });
    if (modifiedCount > 0 && modifiedCount < baseRows.length) tools.append(only);
    tools.append(sort);
  }

  const parts = [head];
  if (tools.children.length) parts.push(tools);
  if (rows.length) {
    parts.push(aftermarketViewer({record:rows[pos],pos,ctx}));
    const cards = node("div","am-cards");
    cards.append(...rows.slice(page * size,(page + 1) * size).map(record => aftermarketCarCard(record,multiBay,record.index === aftermarketUi.sel)));
    parts.push(cards);
  } else {
    parts.push(node("p","am-none",t("这个筛选下没有车型。","No cars under this filter.")));
  }
  const pager = aftermarketPager(ctx);
  if (pager) parts.push(pager);
  panel.replaceChildren(...parts);
  if (focusAction) {
    const target = panel.querySelector('[data-pager="' + focusAction + '"]:not(:disabled)') || panel.querySelector(".am-pager-label");
    target?.focus({preventScroll:true});
  }
}

function renderAftermarket() {
  const points = aftermarketPoints();
  const inventory = aftermarketInventory();
  const slots = points.reduce((sum,point) => sum + (point.slots || 1),0);
  const temporary = points.filter(point => point.endsAt).length;
  const records = points.reduce((sum,point) => sum + aftermarketRecordCount(aftermarketRecords(point)),0);
  if (aftermarketUi.dialog?.open) aftermarketUi.dialog.close();
  const page = node("section","am-page");
  const head = node("header","am-head");
  const title = node("h2","",t("改装车辆","Aftermarket Cars"));
  title.id = "am-title";
  const home = node("button","small-action am-home",t("← 回到首页地图","← Back to the home map"));
  home.type = "button";
  home.addEventListener("click",() => locateOnHomeMap(null));
  const titleRow = node("div","am-title-row");
  titleRow.append(title,home);
  head.append(titleRow,
    node("p","am-meta",t(points.length + " 处地点 · " + slots + " 个车位（含 " + temporary + " 个第 7 赛季限时车位）" + (records ? " · " + records + " 条轮换记录" : "") + (inventory?.checked ? " · 核对于 " + inventory.checked : ""),
      points.length + " sites · " + slots + " bays (including " + temporary + " limited Series 7 bay)" + (records ? " · " + records + " rotation records" : "") + (inventory?.checked ? " · checked " + inventory.checked : ""))),
    node("p","am-note",t("轮换记录，实际库存以游戏为准。「实机图」的拍摄地和配置不一定是这一行。",
      "Rotation records only; actual stock is whatever the game shows. An in-game photo may come from another site or setup.")));
  if (!inventory) {
    head.append(node("p","am-note is-pending",t("车型记录正在整理，补入后会显示在各个地点下。","Car records are being compiled and will appear under each site.")));
  }

  const controls = node("div","am-controls");
  const search = node("input");
  search.type = "search";
  search.autocomplete = "off";
  search.value = aftermarketUi.query;
  search.placeholder = t("搜索地点或车型（中文或英文）","Search a place or car (Chinese or English)");
  search.setAttribute("aria-label",t("搜索改装车辆点位或车型","Search sites or cars"));
  search.addEventListener("input",() => {
    aftermarketUi.query = search.value;
    renderAftermarketSwitcher();
    renderAftermarketPanel();
  });
  aftermarketUi.count = node("p","am-count");
  aftermarketUi.count.setAttribute("aria-live","polite");
  const stepper = node("div","am-stepper");
  aftermarketUi.prev = node("button","small-action","‹");
  aftermarketUi.next = node("button","small-action","›");
  for (const [button,zh,en] of [[aftermarketUi.prev,"上一个地点","Previous site"],[aftermarketUi.next,"下一个地点","Next site"]]) {
    button.type = "button";
    button.setAttribute("aria-label",t(zh,en));
  }
  aftermarketUi.select = node("select");
  aftermarketUi.select.setAttribute("aria-label",t("切换地点","Choose a site"));
  aftermarketUi.select.addEventListener("change",() => aftermarketSetSite(aftermarketUi.select.value));
  stepper.append(aftermarketUi.prev,aftermarketUi.select,aftermarketUi.next);
  controls.append(search,stepper,aftermarketUi.count);

  const body = node("div","am-body");
  const sideBox = node("nav","am-side");
  sideBox.setAttribute("aria-label",t("改装车辆地点","Aftermarket Cars sites"));
  aftermarketUi.sites = node("ul","am-site-list");
  sideBox.append(aftermarketUi.sites);
  aftermarketUi.panel = node("section","am-panel");
  body.append(sideBox,aftermarketUi.panel);

  const sources = node("details","am-sources");
  sources.append(node("summary","",t("资料与图片出处","Data and photo credits")));
  const entries = Array.isArray(inventory?.sources) && inventory.sources.length ?
    inventory.sources.filter(source => source && /^https:\/\//.test(source.url || "")).map(source => [source.url,aftermarketText(source.label) || source.url]) :
    [[MAP_CONFIG.sources.screenshots,t("实机坐标：截图对齐官方底图（note.com）","In-game coordinates: screenshots aligned to the official map (note.com)")],
      [MAP_CONFIG.sources.stock,t("改装车辆车位与库存观测（note.com）","Seller bays and stock observations (note.com)")],
      [MAP_CONFIG.sources.crossCheck,t("改装车辆点位交叉核对（note.com）","Seller cross-check (note.com)")]];
  const sourceList = node("ul","am-source-list");
  for (const [url,label] of entries) {
    const item = node("li");
    item.append(link(url,label));
    sourceList.append(item);
  }
  sources.append(sourceList);
  const photoEntries = Object.entries(data.aftermarketCarPhotos || {}).filter(([name]) => records && aftermarketPhoto({name}));
  if (photoEntries.length) {
    sources.append(node("p","am-note",t("照片出处（" + photoEntries.length + "）：","Photo credits (" + photoEntries.length + "):")));
    const credits = node("ul","am-credit-list");
    for (const [name,raw] of photoEntries) {
      const item = node("li");
      const kind = raw.kind === "stock" ? t("素车参考图","stock") : t("实机图","in-game");
      item.append(aftermarketCarName({name}) + " · " + kind + " · ");
      const credit = aftermarketText(raw.credit) || t("出处","Source");
      if (typeof raw.source === "string" && /^https:\/\//.test(raw.source)) item.append(link(raw.source,credit));
      else item.append(credit);
      credits.append(item);
    }
    sources.append(credits);
  }
  sources.append(node("p","am-note",t("没有实机图的车型显示本站图鉴里的素车参考图。地点坐标由实机截图对齐到官方底图。",
    "Cars without an in-game photo show the stock reference image from this atlas. Locations were aligned to the official map from in-game screenshots.")));

  page.append(head,controls,body,sources);
  results.append(page);
  if (!aftermarketUi.site) aftermarketUi.site = aftermarketVisibleSites()[0]?.point.id || null;
  renderAftermarketSwitcher();
  renderAftermarketPanel();
  if (aftermarketUi.arrived) {
    aftermarketUi.arrived = false;
    requestAnimationFrame(() => {
      aftermarketUi.panel.scrollIntoView({block:"start"});
      window.scrollBy(0,-90);
      aftermarketUi.panel.querySelector("h3")?.focus({preventScroll:true});
    });
  }
}

function readAftermarketRoute(scroll = false) {
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (!params.has("aftermarket")) return false;
  const id = params.get("aftermarket");
  if (id && aftermarketPoints().some(point => point.id === id)) {
    if (aftermarketUi.site !== id) {
      aftermarketUi.bay = 0;
      aftermarketUi.sel = null;
      aftermarketUi.modified = false;
    }
    aftermarketUi.site = id;
    aftermarketUi.query = "";
    aftermarketUi.arrived = true;
  }
  setView("aftermarket");
  if (scroll && !(id && aftermarketUi.site === id)) window.scrollTo(0,0);
  return true;
}

function openAftermarket(pointId) {
  const hash = "#aftermarket" + (pointId ? "=" + encodeURIComponent(pointId) : "");
  if (window.location.hash === hash) readAftermarketRoute(true);
  else window.location.hash = hash;
}

// Leaves the aftermarket route by pushing a hash-less entry, so the browser's Back button returns to the aftermarket view.
function locateOnHomeMap(pointId) {
  const point = pointId && MAP_CONFIG.points.find(item => item.id === pointId);
  const url = new URL(window.location.href);
  url.hash = "";
  window.history.pushState(null,"",url);
  setView("home");
  if (point) mapShowPoint(point);
  else $("#home-map").scrollIntoView({block:"start"});
}
