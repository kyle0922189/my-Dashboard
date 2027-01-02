const Parser = require('rss-parser');
const fs = require('fs');
const path = require('path');

const feeds = [
  { category: '港聞',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_clocal.xml' },
  { category: '財經',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_cfinance.xml' },
  { category: '國際',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_cinternational.xml' },
  { category: '政府公報', url: 'https://www.info.gov.hk/gia/rss/general_zh.xml' }
];

const parser = new Parser({
  timeout: 15000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; NewsFetcher/1.0)'
  }
});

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

async function fetchMarketNews() {
  const url = 'https://news.futunn.com/hk/main';
  try {
    console.log(`Fetching Market News: ${url}`);
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-HK,zh;q=0.9,en;q=0.8'
      }
    });
    if (!resp.ok) {
      console.error(`Market News HTTP ${resp.status}`);
      return [];
    }
    const html = await resp.text();
    const items = [];
    const seen = new Set();
    const re = /<a[^>]+href="([^"]*\/(?:post|news|article)\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      let link = m[1];
      let title = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (!title || title.length < 6) continue;
      if (seen.has(title)) continue;
      if (link.indexOf('http') !== 0) {
        link = 'https://news.futunn.com' + (link.charAt(0) === '/' ? '' : '/') + link;
      }
      seen.add(title);
      items.push({ title: title, link: link });
      if (items.length >= 10) break;
    }
    console.log(`  → kept ${items.length} market news items`);
    return items;
  } catch (err) {
    console.error('  → Market News failed:', err.message);
    return [];
  }
}

async function main() {
  const allItems = [];
  const seenTitles = new Set();

  for (const feed of feeds) {
    try {
      console.log(`Fetching ${feed.category}: ${feed.url}`);
      const parsed = await parser.parseURL(feed.url);
      const items = parsed.items || [];

      let kept = 0;
      for (const item of items) {
        if (kept >= 4) break;
        const title = (item.title || '').trim();
        const link = (item.link || '').trim();
        if (!title || !link) continue;
        if (seenTitles.has(title)) continue;

        const rawDesc = item.contentSnippet || item.content || item.summary || item.description || '';
        const summary = cleanSummary(rawDesc);

        seenTitles.add(title);
        allItems.push({
          category: feed.category,
          title: title,
          link: link,
          summary: summary
        });
        kept++;
      }
      console.log(`  → ${items.length} items, kept ${kept}`);
    } catch (err) {
      console.error(`  → Failed for ${feed.category}: ${err.message}`);
    }
  }

  const outDir = path.join(__dirname, '..', 'docs');
  fs.mkdirSync(outDir, { recursive: true });

  const newsPath = path.join(outDir, 'news.json');
  const newsOutput = {
    updatedAt: new Date().toISOString(),
    items: allItems
  };
  fs.writeFileSync(newsPath, JSON.stringify(newsOutput, null, 2));
  console.log(`Wrote ${allItems.length} items to ${newsPath}`);

  const marketItems = await fetchMarketNews();
  const marketPath = path.join(outDir, 'market-news.json');
  const marketOutput = {
    updatedAt: new Date().toISOString(),
    items: marketItems
  };
  fs.writeFileSync(marketPath, JSON.stringify(marketOutput, null, 2));
  console.log(`Wrote ${marketItems.length} market news to ${marketPath}`);
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Fatal:', err);
    process.exit(1);
  });
