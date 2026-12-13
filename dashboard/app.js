const $ = (id) => document.getElementById(id);
const rows = snapshot.rows,
  names = [...new Set(rows.map((r) => r.name))];
const colors = ["#5947df", "#0ca68c", "#3987e6", "#f39742", "#df5d89"];
const color = (n) => colors[names.indexOf(n)];
const periods = [...new Set(rows.map((r) => r.p))]
  .filter((p) => p >= "20221")
  .sort()
  .reverse();
const find = (n, p) => rows.find((r) => r.name === n && +r.p === +p);
let selected = new Set(names),
  single = false,
  metric = 0,
  sort = 0,
  dir = -1;
const labels = [
  "营业收入",
  "营收同比",
  "归母净利润",
  "归母净利同比",
  "毛利率",
  "归母净利率",
  "经营现金流净额",
  "扣非归母净利润",
  "销售费用率",
  "管理费用率",
  "资产负债率",
  "总资产",
  "所有者权益",
  "存货",
  "应收账款",
  "加权 ROE",
  "总资产周转率",
];
const unit = (i) =>
  [1, 3, 4, 5, 8, 9, 10, 15].includes(i) ? "%" : i === 16 ? "次" : "亿元";
const fmt = (v, i) =>
  Number.isFinite(v) ? v.toFixed(2) + (unit(i) === "%" ? "%" : "") : "—";
const periodName = (p) =>
  p.slice(0, 4) +
  " " +
  (single ? "Q" + p[4] : ["", "一季报", "半年报", "三季报", "年报"][p[4]]);
function values(n, p) {
  const r = find(n, p) || {};
  function flow(k, t = +p) {
    const a = find(n, t)?.[k],
      b = single && t % 10 !== 1 ? find(n, t - 1)?.[k] : 0;
    return a == null || b == null ? NaN : a - b;
  }
  function growth(k) {
    const b = flow(k, p - 10);
    return b ? ((flow(k) - b) / Math.abs(b)) * 100 : NaN;
  }
  const rev = flow("TOTALOPERATEREVE"),
    profit = flow("PARENTNETPROFIT");
  return [
    rev / 1e8,
    growth("TOTALOPERATEREVE"),
    profit / 1e8,
    growth("PARENTNETPROFIT"),
    (flow("MLR") / rev) * 100,
    (profit / rev) * 100,
    flow("NETCASH_OPERATE") / 1e8,
    flow("KCFJCXSYJLR") / 1e8,
    (flow("SALE_EXPENSE") / rev) * 100,
    (flow("MANAGE_EXPENSE") / rev) * 100,
    r.ZCFZL,
    ...["TOTAL_ASSETS", "TOTAL_EQUITY", "INVENTORY", "ACCOUNTS_RECE"].map(
      (k) => (r[k] ?? NaN) / 1e8,
    ),
    r.ROEJQ,
    r.TOAZZL,
  ];
}
function setup() {
  const p = $("period").value;
  $("period").innerHTML = periods
    .map((t) => `<option value="${t}">${periodName(t)}</option>`)
    .join("");
  if (p) $("period").value = p;
  if (single && metric >= 15) metric = sort = 0;
  if (single && sort >= 15) sort = metric;
  $("metric").innerHTML = labels
    .slice(0, single ? 15 : 17)
    .map((l, i) => `<option value="${i}">${l} · ${unit(i)}</option>`)
    .join("");
  $("metric").value = metric;
  $("cum").className = single ? "" : "on";
  $("single").className = single ? "on" : "";
  render();
}
const dot = (n) => `<i style="background:${color(n)}"></i>`;
const pdf = (r) => "https://pdf.dfcfw.com/pdf/H2_" + r.doc + "_1.pdf";
const adjusted = (r) =>
  ["00301020242", "00301020243", "00301020224", "30111020224"].includes(
    r.code + r.p,
  );
// Shared monotone cubic for equally spaced periods. Break at missing data.
function curve(points) {
  const delta = (i) => points[i + 1]?.[1] - points[i]?.[1];
  function tangent(i) {
    const a = delta(i - 1),
      b = delta(i);
    if (!Number.isFinite(a)) return b;
    if (!Number.isFinite(b)) return a;
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  }
  return points
    .map((point, i) => {
      if (!point) return "";
      const prev = points[i - 1];
      if (!prev) return "M" + point;
      const dx = (point[0] - prev[0]) / 3;
      return `C${prev[0] + dx},${prev[1] + tangent(i - 1) / 3} ${point[0] - dx},${point[1] - tangent(i) / 3} ${point}`;
    })
    .join(" ");
}

function render() {
  const p = $("period").value,
    active = names.filter((n) => selected.has(n));
  $("update").textContent = "数据更新  " + snapshot.updated;
  $("caption").textContent =
    active.length +
    " 家上市公司   ·   " +
    p.slice(0, 4) +
    " 年 " +
    (single ? (p[4] - 1) * 3 + 1 : 1) +
    "–" +
    p[4] * 3 +
    " 月   ·   合并报表";
  $("legend").innerHTML =
    names
      .map(
        (n) =>
          `<button class="${selected.has(n) ? "" : "off"}" aria-pressed="${selected.has(n)}">${dot(n)}${n}</button>`,
      )
      .join("") + "<button>全选</button>";
  $("legend")
    .querySelectorAll("button")
    .forEach(
      (b, i) =>
        (b.onclick = () => {
          const n = names[i];
          if (!n) selected = new Set(names);
          else if (!selected.has(n)) selected.add(n);
          else if (selected.size > 1) selected.delete(n);
          render();
        }),
    );
  const available = active.filter((n) => find(n, p));
  if (available.length < active.length)
    $("caption").textContent += " · 已披露 " + available.length + " 家";
  const data = available.map((n) => ({ n, v: values(n, p), r: find(n, p) }));
  function change(v, b, points = false) {
    if (!Number.isFinite(v) || !Number.isFinite(b) || (!points && !b))
      return "—";
    const delta = points ? v - b : ((v - b) / Math.abs(b)) * 100;
    return `<b class="${delta > 0 ? "up" : delta < 0 ? "down" : ""}">${delta > 0 ? "+" : ""}${delta.toFixed(2)}${points ? "" : "%"}</b>`;
  }
  const total = (t, i) => {
    const items = available.map((n) => values(n, t));
    const sum = (j) => items.reduce((a, r) => a + r[j], 0);
    return items.length ? (i === 5 ? (100 * sum(2)) / sum(0) : sum(i)) : NaN;
  };
  function spark(i) {
    const points = periods
      .filter((t) => t <= p && (single || t[4] === p[4]))
      .slice(0, single ? 8 : 5)
      .reverse()
      .map((t) => total(t, i));
    if (points.length < 2 || !points.every(Number.isFinite)) return "";
    const low = Math.min(...points),
      span = Math.max(...points) - low || 1;
    const path = points.map((v, k) => [
      3 + (k * 94) / (points.length - 1),
      35 - (29 * (v - low)) / span,
    ]);
    const c =
      metric === i
        ? "#fff"
        : { 0: colors[0], 2: colors[1], 5: colors[2], 6: colors[3] }[i];
    const d = curve(path);
    return `<svg viewBox="0 0 100 44" aria-hidden="true"><defs><linearGradient id="s${i}" x2="0" y2="1"><stop stop-color="${c}" stop-opacity=".26"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><path d="${d}V44H3Z" fill="url(#s${i})"/><path d="${d}" stroke="${c}" stroke-width="2.3" stroke-linejoin="round" fill="none"/><circle cx="97" cy="${path.at(-1)[1]}" r="2.8" fill="${c}"/></svg>`;
  }
  $("summary").innerHTML = [0, 2, 5, 6]
    .map((i) => {
      const v = total(p, i);
      const title = i === 5 ? "整体归母净利率" : labels[i] + "合计";
      return `<button data-i="${i}" class="${metric === i ? "chosen" : ""}" title="查看${labels[i]}对比">${title}<strong>${fmt(v, i)}${i === 5 ? "" : "<em>亿</em>"}</strong><small>同比 ${change(v, total(p - 10, i), i === 5)}${i === 5 && Number.isFinite(total(p - 10, i)) ? " 个百分点" : ""}</small>${spark(i)}</button>`;
    })
    .join("");
  $("summary")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          metric = sort = +b.dataset.i;
          dir = -1;
          setup();
        }),
    );
  $("rank").textContent = labels[metric] + "排名";
  const nums = data.map((d) => d.v[metric]).filter(Number.isFinite);
  if (!data.length) $("caption").textContent += " · 请切换公司或报告期";
  const min = Math.min(0, ...nums),
    max = Math.max(0, ...nums),
    scale = 100 / (max - min || 1);
  const compare = (i, d) => (a, b) =>
    !Number.isFinite(a.v[i])
      ? 1
      : !Number.isFinite(b.v[i])
        ? -1
        : d * (a.v[i] - b.v[i]);
  $("bars").innerHTML =
    data
      .sort(compare(metric, -1))
      .map(({ n, v }, index) => {
        const x = v[metric] || 0;
        return `<div class="bar"><small>0${index + 1}</small><span>${n}</span><div class="track"><div style="left:${(Math.min(0, x) - min) * scale}%;width:${Math.abs(x) * scale}%;background:${color(n)}"></div></div><b>${fmt(v[metric], metric)}</b><div>${change(v[metric], values(n, p - 10)[metric], unit(metric) === "%")}</div></div>`;
      })
      .join("") || "<p>所选公司暂无本期数据</p>";
  if (data.length)
    $("bars").insertAdjacentHTML(
      "afterbegin",
      `<div class="bar"><span>公司</span><div>本期</div><div>${unit(metric) === "%" ? "同比变化¹" : "同比"}</div></div>`,
    );
  const cols = labels.slice(0, single ? 15 : 17);
  data.sort(compare(sort, dir));
  $("grid").innerHTML =
    "<thead><tr><th>公司 / 财报</th>" +
    cols
      .map(
        (l, i) =>
          `<th class="${metric === i ? "active" : ""}">${l}${i === sort ? (dir === 1 ? " ↑" : " ↓") : ""}</th>`,
      )
      .join("") +
    "</tr></thead><tbody>" +
    data
      .map(
        ({ n, v, r }) =>
          `<tr><td>${dot(n)}<b>${n}</b> <a target="_blank" rel="noopener" href="${pdf(r)}">原文 ↗</a>${adjusted(r) ? ' <a target="_blank" rel="noopener" href="' + pdf(find(n, +p + 10)) + '">调整后 ↗</a>' : ""}<br><small>${r.code} · ${r.date}</small></td>` +
          cols
            .map(
              (_, i) =>
                `<td class="${[1, 3].includes(i) ? (v[i] > 0 ? "up" : v[i] < 0 ? "down" : "") : i === metric ? "active" : ""}">${fmt(v[i], i)}</td>`,
            )
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody>";
  $("grid")
    .querySelectorAll("th")
    .forEach((h, i) => {
      if (i)
        h.onclick = () => {
          dir = sort === i - 1 ? -dir : -1;
          sort = i - 1;
          render();
        };
    });
  $("download").onclick = () => {
    const csv = [
      [
        "公司",
        "代码",
        "报告期",
        "口径",
        ...cols.map((c, i) => c + "(" + unit(i) + ")"),
        "原文",
        "调整参考",
      ],
      ...data.map(({ n, r, v }) => [
        n,
        r.code,
        periodName(p),
        single ? "单季度" : "累计",
        ...cols.map((_, i) => (Number.isFinite(v[i]) ? v[i].toFixed(6) : "")),
        pdf(r),
        adjusted(r) ? pdf(find(n, +p + 10)) : "",
      ]),
    ]
      .map((a) => a.join(","))
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
    );
    a.download = "TP-" + periodName(p) + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  chart(active, p);
}
function chart(active, p) {
  const dates = periods
    .filter((t) => t <= p && (single || t[4] === p[4]))
    .slice(0, single ? 8 : 5)
    .reverse();
  const plot = $("plot"),
    w = plot.clientWidth,
    h = 234;
  const series = active.map((n) => dates.map((t) => values(n, t)[metric]));
  const nums = series.flat().filter(Number.isFinite);
  let hi = Math.max(0, ...nums),
    lo = Math.min(0, ...nums);
  if (hi === lo) hi++;
  const step = 10 ** Math.floor(Math.log10((hi - lo) / 4));
  const tick = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20]
    .map((k) => k * step)
    .find((t) => Math.floor(lo / t) * t + 4 * t >= hi);
  lo = Math.floor(lo / tick) * tick;
  hi = lo + 4 * tick;
  const x = (i) =>
    dates.length === 1 ? w / 2 : 53 + ((w - 78) * i) / (dates.length - 1);
  const y = (v) => 14 + ((hi - v) / (hi - lo)) * 186;
  $("trend").textContent =
    labels[metric] + (single ? " · 逐季走势" : " · 历年同期");
  $("unit").textContent =
    unit(metric) === "%" ? "¹ 变化单位为百分点" : "单位 · " + unit(metric);
  let svg = `<svg width="100%" height="${h}" font-size="11" fill="#657990">`;
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4;
    svg += `<path d="M49 ${y(v)}H${w - 10}" stroke="#e2e9f1" stroke-dasharray="4 3"/><text x="44" text-anchor="end" y="${y(v) + 4}">${v.toFixed(hi - lo < 4 ? 2 : 1)}</text>`;
  }
  dates.forEach((t, i) => {
    if (!single || w > 450 || i % 2 === 1 || dates.length === 1)
      svg += `<text x="${x(i)}" y="224" text-anchor="middle">${single ? periodName(t).slice(2) : t.slice(0, 4)}</text>`;
  });
  series.forEach((vs, j) => {
    const c = color(active[j]);
    const line = curve(
      vs.map((v, i) => (Number.isFinite(v) ? [x(i), y(v)] : null)),
    );
    svg += `<path d="${line}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linecap="round"/>`;
    vs.forEach((v, i) => {
      if (!Number.isFinite(v)) return;
      svg += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${c}" stroke="white"/>`;
    });
  });
  plot.innerHTML = svg + '</svg><div id="tip" hidden></div>';
  plot.onpointermove = plot.onpointerdown = (e) => {
    let i = 0;
    const px = e.clientX - plot.getBoundingClientRect().left;
    dates.forEach((_, j) => {
      if (Math.abs(px - x(j)) < Math.abs(px - x(i))) i = j;
    });
    const t = $("tip");
    t.hidden = false;
    t.style.left = px > w / 2 ? "4px" : "auto";
    t.style.right = px > w / 2 ? "auto" : "4px";
    t.innerHTML =
      periodName(dates[i]) +
      active
        .map((n, j) => "<br>" + dot(n) + n + "　" + fmt(series[j][i], metric))
        .join("");
  };
  plot.onpointerleave = () => ($("tip").hidden = true);
}
$("period").onchange = render;
$("metric").onchange = (e) => {
  metric = sort = +e.target.value;
  dir = -1;
  render();
};
$("single").onclick = () => {
  single = true;
  setup();
};
$("cum").onclick = () => {
  single = false;
  setup();
};
window.onresize = render;
setup();

$("refresh").onclick = async () => {
  const button = $("refresh"),
    notice = $("notice");
  button.disabled = true;
  button.querySelector("b").textContent = "刷新中";
  notice.textContent = "正在核对最新财报，通常需要约一分钟。";
  try {
    const result = await fetch("refresh", {
      method: "POST",
      headers: { "X-TP-Refresh": "1" },
    });
    if (result.status === 409) {
      notice.textContent = "已有刷新任务在运行，请稍后再试。";
      return;
    }
    if (!result.ok && result.status !== 429) throw Error();
    const res = await fetch("data.js", { cache: "no-store" });
    if (!res.ok) throw Error();
    const fresh = JSON.parse(
      (await res.text()).replace(/^const snapshot=/, ""),
    );
    const changed = JSON.stringify(fresh.rows) !== JSON.stringify(rows);
    const latest = $("period").value === periods[0];
    Object.assign(snapshot, fresh);
    rows.splice(0, rows.length, ...fresh.rows);
    periods.splice(
      0,
      periods.length,
      ...[...new Set(rows.map((r) => r.p))]
        .filter((p) => p >= "20221")
        .sort()
        .reverse(),
    );
    if (latest) $("period").value = "";
    setup();
    notice.textContent =
      result.status === 429
        ? "已载入站内快照。全站每小时可抓取一次，约 " +
          Math.ceil(Number(result.headers.get("Retry-After") || 3600) / 60) +
          " 分钟后可重新抓取。"
        : changed
          ? "刷新完成，已载入最新财报。"
          : "刷新完成，财报数据没有变化。";
  } catch {
    notice.textContent = "暂时无法完成刷新，已保留当前数据。请稍后再试。";
  } finally {
    button.disabled = false;
    button.querySelector("b").textContent = "手动刷新";
  }
};
