# Liquora AI · TP Financials

[在线财报对比](https://go.liquora.ai/tp/) · 五家 A 股电商代运营公司，支持单季度、累计、历年同期、公司筛选、公告原文和 CSV。

直接打开 dashboard/index.html。更新数据需 Python 3 和 requests，在仓库根目录运行 `python3 refresh.py`。旧版 Flask、PDF 解析器和模拟数据仅供历史参考，生产页面不依赖它们。

## 数据
公司来自 report_fetcher/config.py。东方财富数据中心提供主要指标、现金流量表、资产负债表和利润表，公告接口以证券代码和报告期匹配 PDF。2021 年为同比基期，页面从 2022 年起显示。同比用差额除以上年同期绝对值，单季流量用年内累计差分，费用率及利润率按对应期间重新计算。指标含公司其他业务。数据源可能追溯调整，2026 年 12 月初次核对发现的差异已链接到次年报告。

## 生产
/opt/tp 下保留 dashboard、report_fetcher/config.py 和 refresh.py。创建 www-data 可写的 state 目录，首次复制 dashboard/data.js 到 state/data.js。将 deploy 下的 service、timer 安装至 /etc/systemd/system，执行 systemctl daemon-reload、systemctl start tp-refresh.service，检查日志后执行 systemctl enable --now tp-refresh.timer。每年北京时间 5 月 2 日（上年年报和当年一季报）、9 月 2 日（半年报）、11 月 2 日（三季报）09:00 各检查一次。数据完整性校验通过才原子替换快照。失败检查 journalctl -u tp-refresh.service，需要补录迟发报告或重试时执行 systemctl start tp-refresh.service。

备份现有站点配置，在 go.liquora.ai 的 HTTPS server 内 include deploy/tp.conf 的绝对路径。nginx -t 成功后平滑重载。回退时取消 include 并校验重载，停用 tp-refresh.timer。

手动刷新通过同源 POST /tp/refresh 触发，公开访问，全站一小时最多一次抓取尝试，间隔内返回 429 和 Retry-After。定时任务与手动刷新共用 flock 文件锁。手动任务失败时保留现有快照。将 manual.py 放到 /opt/tp，安装 deploy/tp-manual.socket 和 deploy/tp-manual@.service 至 /etc/systemd/system，执行 systemctl daemon-reload 和 systemctl enable --now tp-manual.socket。仅在有请求时启动处理进程。
