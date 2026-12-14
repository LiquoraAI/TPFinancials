(async () => {
  const status = document.getElementById("noticeStatus");
  const list = document.getElementById("noticeList");
  const toggle = document.getElementById("noticeToggle");
  const company = document.getElementById("noticeCompany");
  if (location.protocol === "file:") {
    status.textContent = "请在在线看板查看最新公告。";
    return;
  }
  try {
    const response = await fetch("announcements.json", { cache: "no-cache" });
    if (!response.ok) throw Error(response.status);
    const { items, updated } = await response.json();
    const names = new Map(items.map((a) => [a.code, a.name]));
    for (const [code, name] of names) company.add(new Option(name, code));
    company.hidden = names.size < 2;
    let expanded = false;
    function render() {
      const rows = items.filter((a) => !company.value || a.code === company.value);
      status.textContent = `近两个月 · ${rows.length ? rows.length + " 条" : "暂无公告"} · 每晚 22:00 检查 · 上次检查 ${updated}（北京时间）`;
      list.replaceChildren();
      for (const row of rows.slice(0, expanded ? rows.length : 5)) {
        const li = document.createElement("li");
        const time = document.createElement("time");
        time.dateTime = row.time.replace(" ", "T") + "+08:00";
        time.textContent = row.time.slice(5);
        const name = document.createElement("strong");
        name.textContent = row.name;
        const summary = document.createElement("span");
        summary.textContent = row.summary;
        const link = document.createElement("a");
        link.textContent = "原文 ↗";
        link.title = row.title;
        link.setAttribute("aria-label", row.name + " " + row.title + "（PDF 原文）");
        link.href = "https://pdf.dfcfw.com/pdf/H2_" + encodeURIComponent(row.id) + "_1.pdf";
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        li.append(time, name, summary, link);
        list.append(li);
      }
      toggle.hidden = rows.length <= 5;
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.textContent = expanded ? "收起公告" : `查看全部 ${rows.length} 条公告`;
    }
    company.onchange = () => { expanded = false; render(); };
    toggle.onclick = () => {
      expanded = !expanded;
      render();
      if (!expanded) document.getElementById("notices").scrollIntoView();
    };
    render();
  } catch {
    status.textContent = "公告暂时无法加载，请稍后重试。";
  }
})();
