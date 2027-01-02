'use strict';

const Parser = require('rss-parser');
const fs     = require('fs');
const path   = require('path');

const UA      = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const OUT_DIR = path.join(__dirname, '..', 'docs');

const FEEDS = [
  { category: '港聞',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_clocal.xml' },
  { category: '財經',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_cfinance.xml' },
  { category: '國際',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_cinternational.xml' },
  { category: '政府公報', url: 'https://www.info.gov.hk/gia/rss/general_zh.xml' }
];

const MARKETS = [
  { symbol: '^HSI',      name: '恒生指數' },
  { symbol: '^HSCE',     name: '國企指數' },
  { symbol: '^GSPC',     name: '標普500' },
  { symbol: '^IXIC',     name: '納斯達克' },
  { symbol: '^DJI',      name: '道瓊斯' },
  { symbol: '000001.SS', name: '上證指數' }
];

// USDHKD removed — only these four remain
const FX = [
  { symbol: 'HKD=X',    name: 'USD / HKD' },
  { symbol: 'JPYHKD=X', name: 'JPY / HKD' },
  { symbol: 'CNYHKD=X', name: 'CNY / HKD' },
  { symbol: 'EURHKD=X', name: 'EUR / HKD' }
];

const parser = new Parser({
  timeout: 15000,
  headers: { 'User-Agent': UA }
});

/* ---------------- helpers ---------------- */

function cleanSummary(raw) {
  if (!raw) return '';
  let s = String(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > 180) s = s.substring(0, 180) + '…';
  return s;
}

function readJsonIfExists(file) {
  try {
    return JSON.parse(fs.readFileSync(path.join(OUT_DIR, file), 'utf8'));
  } catch (e) {
    return null;
  }
}

function writeJson(file, obj) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const p = path.join(OUT_DIR, file);
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
  console.log('  Wrote ' + p);
}

function writeOrKeep(file, items) {
  const prev = readJsonIfExists(file);
  if (items.length > 0 || !prev) {
    writeJson(file, { updatedAt: new Date().toISOString(), items: items });
    console.log('  → ' + file + ': ' + items.length + ' items');
  } else {
    console.warn('  → ' + file + ': 0 items fetched, keeping previous file');
  }
}

/* ---------------- RTHK / 政府公報 ---------------- */

async function fetchRssNews() {
  const all  = [];
  const seen = new Set();

  for (const feed of FEEDS) {
    try {
      console.log('Fetching ' + feed.category + ': ' + feed.url);
      const parsed = await parser.parseURL(feed.url);
      const items  = (parsed && parsed.items) || [];
      let kept = 0;

      for (const item of items) {
        if (kept >= 4) break;
        const title = (item.title || '').trim();
        const link  = (item.link  || '').trim();
        if (!title || !link) continue;
        if (seen.has(title)) continue;

        const rawDesc = item.contentSnippet || item.content || item.summary || item.description || '';
        seen.add(title);
        all.push({
          category: feed.category,
          title:    title,
          link:     link,
          summary:  cleanSummary(rawDesc)
        });
        kept++;
      }
      console.log('  → ' + items.length + ' items, kept ' + kept);
    } catch (e) {
      console.error('  → Failed for ' + feed.category + ': ' + e.message);
    }
  }
  return all;
}

/* ---------------- futunn Market News ---------------- */
/**
 * 富途要闻 — 直接调内部 JSON API，不再解析 CSR 的 HTML。
 * 端点来自 RSSHub lib/routes/futunn/main.ts：
 *   https://news.futunn.com/news-site-api/main/get-market-list?size=N
 * 返回 data.list[]，每项含 title / url / source / timestamp / abstract
 */
async function fetchMarketNews() {
  const apiUrl = 'https://news.futunn.com/news-site-api/main/get-market-list?size=20';

  try {
    console.log('Fetching Market News API: ' + apiUrl);

    const resp = await fetch(apiUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
                      'AppleWebKit/537.36 (KHTML, like Gecko) ' +
                      'Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-HK,zh;q=0.9',
        'Referer': 'https://news.futunn.com/main'
      }
    });

    if (!resp.ok) {
      console.error('  → API HTTP ' + resp.status);
      return [];
    }

    const json = await resp.json();

    // 富途的响应外层是 { code, data: { list: [...] } }
    const list = json && json.data && json.data.list;
    if (!Array.isArray(list) || !list.length) {
      console.warn('  → API returned no items');
      return [];
    }

    const items = [];
    const seen  = new Set();

    for (const it of list) {
      const title = (it.title || '').trim();
      if (!title || title.length < 4) continue;
      if (seen.has(title)) continue;

      // url 可能是相对路径，补全为绝对地址
      let link = (it.url || '').trim();
      if (link && link.indexOf('http') !== 0) {
        link = 'https://news.futunn.com' +
               (link.charAt(0) === '/' ? '' : '/') + link;
      }
      if (!link) continue;

      seen.add(title);
      items.push({ title: title, link: link });

      if (items.length >= 10) break;
    }

    console.log('  → kept ' + items.length + ' market news items');
    return items;

  } catch (e) {
    console.error('  → Market News failed: ' + e.message);
    return [];
  }
}


/* ---------------- Yahoo Finance quotes ---------------- */

async function fetchQuote(symbol) {
  const url = 'https://query1.finance.yahoo.com/v8/finance/chart/' +
              encodeURIComponent(symbol) + '?interval=1d&range=5d';
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept': 'application/json' }
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);

  const json = await res.json();
  const r = json && json.chart && json.chart.result && json.chart.result[0];
  if (!r) throw new Error('no result');

  const meta  = r.meta || {};
  const price = meta.regularMarketPrice;
  const prev  = (meta.chartPreviousClose != null)
    ? meta.chartPreviousClose
    : (meta.previousClose != null ? meta.previousClose : meta.regularMarketPreviousClose);

  if (typeof price !== 'number') throw new Error('no price');

  const change    = (typeof prev === 'number') ? price - prev : 0;
  const changePct = (typeof prev === 'number' && prev !== 0) ? (change / prev) * 100 : 0;

  return {
    symbol:    symbol,
    price:     price,
    prev:      (typeof prev === 'number') ? prev : price,
    change:    change,
    changePct: changePct,
    currency:  meta.currency || ''
  };
}

async function fetchQuotes(list) {
  const out = [];
  for (const { symbol, name } of list) {
    try {
      const q = await fetchQuote(symbol);
      q.name = name || q.symbol;
      out.push(q);
      console.log('  ' + symbol + ' = ' + q.price + ' (' + q.changePct.toFixed(2) + '%)');
    } catch (e) {
      console.error('  quote ' + symbol + ' failed: ' + e.message);
    }
  }
  return out;
}

/* ---------------- main ---------------- */

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log('=== 新聞 (RSS) ===');
  writeOrKeep('news.json', await fetchRssNews());

  console.log('=== Market News (futunn) ===');
  writeOrKeep('market-news.json', await fetchMarketNews());

  console.log('=== Markets (Yahoo) ===');
  writeOrKeep('markets.json', await fetchQuotes(MARKETS));

  console.log('=== 匯率快訊 (Yahoo) ===');
  writeOrKeep('fx.json', await fetchQuotes(FX));

  console.log('Done.');
}

main()
  .then(function () { process.exit(0); })
  .catch(function (err) {
    console.error('Fatal:', err);
    process.exit(1);
  });
