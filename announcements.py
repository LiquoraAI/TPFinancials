"""Publish the last two calendar months of TP disclosures."""
import time
import subprocess
import requests
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

from report_fetcher.config import COMPANIES

LIST = "https://np-anotice-stock.eastmoney.com/api/security/ann"
PDF = "https://pdf.dfcfw.com/pdf/H2_{}_1.pdf"
OUTPUT = Path("state/announcements.json")


def cutoff(day):
    previous = day.replace(day=1) - timedelta(days=1)
    month = previous.replace(day=1) - timedelta(days=1)
    return month.replace(day=min(day.day, month.day))


def listings(code, page):
    for attempt in range(3):
        try:
            res = requests.get(LIST, params=dict(sr=-1, page_size=50, page_index=page,
                               ann_type="A", stock_list=code), timeout=(8, 25))
            res.raise_for_status()
            data = res.json()["data"]
            if not data.get("list") or data["page_index"] != page:
                raise ValueError(f"Invalid disclosure history for {code}")
            return data
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            if attempt == 2:
                raise
            time.sleep(3 ** attempt)


def read_pdf(aid):
    try:
        with requests.get(PDF.format(aid), stream=True, timeout=(8, 20)) as response:
            response.raise_for_status()
            raw = bytearray()
            for chunk in response.iter_content(65536):
                raw.extend(chunk)
                if len(raw) > 20_000_000:
                    return ""
        if raw.startswith(b"%PDF"):
            result = subprocess.run(["pdftotext", "-l", "2", "-", "-"], input=raw,
                                    capture_output=True, check=True, timeout=12)
            return result.stdout.decode("utf-8", errors="replace")
    except (OSError, subprocess.SubprocessError) as exc:
        print(f"{aid}: PDF unavailable ({type(exc).__name__})")
    return ""


def summarize(title, body):
    compact = re.sub(r"\s+", "", body[:3500])
    if "保荐代表人" in title:
        change = re.search(r"本次变更后[^。]{5,80}。", compact)
        if change:
            return change.group()
    if "回购" in title and "进展" in title:
        progress = re.search(r"截至.{4,16}?月\d+日[，,][^。]{0,72}?回购[^。]{0,45}。", compact)
        if progress:
            return progress.group()
    if "政府补助" in title:
        amount = re.search(r"获得补助金额[：:]([\d,.]+万元|[\d,.]+元)", compact)
        if amount:
            return f"公司获得政府补助{amount.group(1)}。"
    # Use complete disclosure sentences only. Avoid legal boilerplate and tables.
    for paragraph in re.split(r"\n\s*\n|[：:]\s*\n", body[:3500]):
        line = re.sub(r"\s+", "", paragraph)
        for sentence in line.split("。")[:-1]:
            sentence = re.sub(r"^(?:特别提示|重要内容提示)?[：:●•]*(?:\d+[、.])?", "", sentence)
            sentence = re.sub(r"^一、本次投资概述（[一1]）基本概况", "", sentence)
            if not 12 <= len(sentence) <= 100 or re.search("保证|虚假|误导|敬请|详见|特此|证券代码", sentence):
                continue
            topics = re.findall("回购|增持|减持|补助|注销|辞职|质押|担保|分红|投资|诉讼|解禁|减值|限售", title)
            if topics and not any(t in sentence.replace("辞去", "辞职") for t in topics):
                continue
            if re.search(r"\d|辞去", sentence) and re.search("注销|增持|减持|回购|签署|收到|拟向|审议通过|派发|预计|解除限售|质押|实现|中标|召开|完成|接替|辞去", sentence):
                return sentence + "。"
    if title.startswith("关于") and title.endswith("的公告"):
        return "公司披露了" + title[2:-3] + "的相关情况。"
    return "公司披露《" + title + "》。"


def collect(name, code, since, cache):
    page = 1
    while True:
        data = listings(code, page)
        for item in data["list"]:
            stamp = datetime.strptime(item["display_time"][:19], "%Y-%m-%d %H:%M:%S")
            if stamp.date() < since:
                continue
            aid = item["art_code"]
            if not re.fullmatch(r"AN[0-9]+", aid) or not any(c["stock_code"] == code for c in item["codes"]):
                raise ValueError("Unexpected announcement identity")
            title = re.split("[:：]", item["title"], 1)[-1].strip()
            old = cache.get((code, aid))
            if old and old["title"] == title and not old["summary"].startswith(("公司披露《", "公司披露了")):
                summary = old["summary"]
            else:
                summary = summarize(title, read_pdf(aid))
            yield dict(name=name, code=code, id=aid, title=title, summary=summary,
                       time=stamp.strftime("%Y-%m-%d %H:%M"))
        if page * 50 >= int(data["total_hits"]) or all(a["display_time"][:10] < since.isoformat() for a in data["list"]):
            break
        page += 1


def main():
    now = datetime.now(timezone(timedelta(hours=8)))
    since = cutoff(now.date())
    OUTPUT.parent.mkdir(exist_ok=True)
    source = OUTPUT if OUTPUT.exists() else Path("dashboard/announcements.json")
    old = json.loads(source.read_text())["items"] if source.exists() else []
    cache = {(a["code"], a["id"]): a for a in old}
    rows = {}
    for name, code in COMPANIES:
        for a in collect(name, code, since, cache):
            rows[code, a["id"]] = a
    for key, row in cache.items():
        if row["time"][:10] >= since.isoformat() and key not in rows:
            raise ValueError(f"Missing previous disclosure {key}")
    items = sorted(rows.values(), key=lambda a: a["time"], reverse=True)
    snapshot = dict(updated=now.strftime("%Y-%m-%d %H:%M"), items=items)
    tmp = OUTPUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(snapshot, ensure_ascii=False), encoding="utf-8")
    tmp.replace(OUTPUT)
    print(f"Checked {len(COMPANIES)} companies, published {len(items)} announcements")


if __name__ == "__main__":
    main()
