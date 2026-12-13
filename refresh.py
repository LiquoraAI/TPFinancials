"""Build the static dashboard snapshot. Run from repository root."""
import datetime, json, pathlib, re, math
import requests, time
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from report_fetcher.config import COMPANIES

s = requests.Session()
s.mount('https://', HTTPAdapter(max_retries=Retry(total=3, backoff_factor=1, status_forcelist=[429,502,503,504])))
tables = {
    'RPT_F10_FINANCE_MAINFINADATA': 'TOTALOPERATEREVE PARENTNETPROFIT KCFJCXSYJLR MLR ROEJQ ZCFZL TOAZZL',
    'RPT_DMSK_FN_CASHFLOW': 'NETCASH_OPERATE',
    'RPT_DMSK_FN_BALANCE': 'TOTAL_ASSETS TOTAL_EQUITY INVENTORY ACCOUNTS_RECE',
    'RPT_DMSK_FN_INCOME': 'SALE_EXPENSE MANAGE_EXPENSE'
}
def get_json(url, params):
    for attempt in range(3):
        try:
            response = s.get(url, params=params, timeout=(8, 35))
            response.raise_for_status()
            return response.json()
        except (requests.ConnectionError, requests.Timeout, requests.exceptions.ChunkedEncodingError, ValueError):
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def fetch(name, code):
    rows = {}
    for table, fields in tables.items():
        for page in range(1, 11):
            res = get_json('https://datacenter-web.eastmoney.com/api/data/v1/get', params=dict(
                reportName=table, columns='REPORT_DATE,NOTICE_DATE,' + fields.replace(' ', ','), filter=f'(SECURITY_CODE="{code}")',
                pageNumber=page,pageSize=32, sortColumns='REPORT_DATE', sortTypes=-1))
            if not res.get("result"): raise ValueError((table,res.get("message")))
            for r in res['result']['data']:
                date = r['REPORT_DATE']
                if date < '2021': continue
                key = date[:4]+str(int(date[5:7])//3)
                item = rows.setdefault(key, dict(name=name,code=code,p=key,date=r['NOTICE_DATE'][:10]))
                item.update({f:r[f] for f in fields.split()})
            if page>=res['result']['pages'] or date<'2021': break
    for page in range(1,11):
        docs = get_json('https://np-anotice-stock.eastmoney.com/api/security/ann', params=dict(
            sr=-1,page_size=100,page_index=page,ann_type='A',stock_list=code,f_node=1))['data']['list']
        for doc in docs:
            m = re.search(r'(20\d\d)年?第?(一季度|半年度|三季度|年度)报告(?:[（(].*版[）)])?$',doc['title'])
            if m:
                key=m[1]+str(['','一季度','半年度','三季度','年度'].index(m[2]))
                if key in rows: rows[key].setdefault('doc',doc['art_code'])
        if len(docs)<100 or docs[-1]['display_time']<'2021': break
    rows = [r for r in rows.values() if 'TOTALOPERATEREVE' in r]
    print(name, len(rows), rows[0]['p'], flush=True)
    for r in rows:
        if r['p'] < '20221': continue
        if not re.fullmatch('AN[0-9]+', r.get('doc','')):
            raise ValueError(f"Missing filing for {name} {r['p']}")
        datetime.date.fromisoformat(r['date'])
        for fields in tables.values():
            for field in fields.split():
                if not math.isfinite(r.get(field) or 0) or r.get(field) is None:
                    raise ValueError(f"Missing {field} for {name} {r['p']}")
        if r['TOTALOPERATEREVE'] <= 0:
            raise ValueError('Invalid revenue')
        if r['p'][-1]!='1' and not any(int(x['p'])==int(r['p'])-1 for x in rows):
            raise ValueError('Missing prior period')
    return rows

if __name__ == '__main__':
    data = [r for company in COMPANIES for r in fetch(*company)]
    path = pathlib.Path('dashboard/data.js')
    if pathlib.Path('state').is_dir(): path = pathlib.Path('state/data.js')
    if path.exists():
        old = json.loads(path.read_text().split('=',1)[1])
        if {(r['code'],r['p']) for r in old['rows'] if r['p'] >= '20221'} - {(r['code'],r['p']) for r in data}:
            raise ValueError('Historical coverage regressed')
    if len(data)<100: raise ValueError('Incomplete snapshot')
    tmp = path.with_suffix('.tmp')
    tmp.write_text('const snapshot='+json.dumps(dict(updated=str(datetime.date.today()),rows=data),ensure_ascii=False,indent=1))
    tmp.replace(path)
