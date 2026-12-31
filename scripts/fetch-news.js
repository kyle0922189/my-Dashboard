const Parser = require('rss-parser');
const fs = require('fs');
const path = require('path');

const feeds = [
  { category: '港聞',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_clocal.xml' },
  { category: '財經',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_cfinance.xml' },
  { category: '國際',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_cinternational.xml' },
  { category: '財經地產', type: 'hk01api', url: 'https://web-data.api.hk01.com/v2/feed/category/0?bucketId=00000' } 

];

const parser = new Parser({
  timeout: 15000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/rss+xml, application/xml, text/xml, */*',
    'Accept-Language': 'zh-HK,zh;q=0.9,en;q=0.8',
    'Referer': 'https://www.hket.com/'
  }
});

async function main() {
  const allItems = [];
  const seenTitles = new Set();

  for (const feed of feeds) {
    try {
      console.log(`Fetching ${feed.category}: ${feed.url}`);
      const parsed = await parser.parseURL(feed.url);
      const items = parsed.items || [];

      for (const item of items.slice(0, 5)) { // 每個分類最多取 5 條
        const title = (item.title || '').trim();
        const link = (item.link || '').trim();
        if (!title || !link) continue;
        if (seenTitles.has(title)) continue; // 簡單去重

        seenTitles.add(title);
        allItems.push({
          category: feed.category,
          title: title,
          link: link
        });
      }
      console.log(`  → ${items.length} items, kept ${Math.min(items.length, 5)}`);
    } catch (err) {
      console.error(`  → Failed for ${feed.category}: ${err.message}`);
    }
  }

  // 輸出到 docs/news.json（與 GitHub Pages 的發布目錄保持一致）
  const outDir = path.join(__dirname, '..', 'docs');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'news.json');

  const output = {
    updatedAt: new Date().toISOString(),
    items: allItems
  };

  fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
  console.log(`Wrote ${allItems.length} items to ${outPath}`);
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
