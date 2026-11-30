function showDataLoading(name) {
  showPendingData(results,FH6Data.load(name),render);
}

function showPendingData(container, promise, onLoaded) {
  const box = node("p","data-loading",t("正在载入数据…","Loading data…"));
  box.setAttribute("role","status");
  container.append(box);
  promise.then(() => {
    if (box.isConnected) onLoaded();
  }).catch(() => {
    box.textContent = t("数据没有载入，请检查网络后刷新页面。","The data did not load. Check the connection and reload the page.");
  });
}

function updateDataFallbackNotice() {
  if (!FH6Data.fallbacks.length) return;
  let notice = document.querySelector(".data-fallback");
  if (!notice) {
    notice = node("p","data-fallback");
    notice.setAttribute("role","status");
    $("main.shell")?.prepend(notice);
  }
  notice.textContent = t("部分数据没有通过校验，暂时显示上次有效版本。","Some data failed its check, so the last good version is shown.");
}
document.addEventListener("fh6-data-fallback",updateDataFallbackNotice);
