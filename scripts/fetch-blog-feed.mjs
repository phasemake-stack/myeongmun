import fs from "node:fs/promises";
import path from "node:path";

const BLOG_ID = "myeongmun_gagusa";
const RSS_URL = `https://rss.blog.naver.com/${BLOG_ID}.xml?rss=1.0`;
const MAX_ITEMS = 12;

function decodeCdata(text = "") {
  return text
    .replace(/^<!\[CDATA\[/, "")
    .replace(/\]\]>$/, "")
    .trim();
}

function decodeEntities(text = "") {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractTag(block, tagNames) {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
    const match = block.match(regex);
    if (match?.[1]) {
      return decodeEntities(decodeCdata(match[1])).trim();
    }
  }
  return "";
}

function stripHtml(html = "") {
  return decodeEntities(html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function extractFirstImage(html = "") {
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (!match?.[1]) return "";
  const url = decodeEntities(match[1]).trim();
  return /^https?:\/\//i.test(url) ? url : "";
}

function parseRdfItems(xmlText) {
  const itemMatches = [...xmlText.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)];
  return itemMatches.slice(0, MAX_ITEMS).map((match) => {
    const block = match[1] || "";
    const title = extractTag(block, ["title"]) || "제목 없음";
    const link = extractTag(block, ["link"]) || `https://blog.naver.com/${BLOG_ID}`;
    const pubDate = extractTag(block, ["dc:date", "date", "pubDate"]);
    const description = extractTag(block, ["description"]);
    const category = extractTag(block, ["category"]) || "네이버 블로그";

    return {
      title,
      link,
      pubDate,
      excerpt: stripHtml(description).slice(0, 120),
      thumbnail: extractFirstImage(description),
      category
    };
  });
}

async function main() {
  const res = await fetch(RSS_URL, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; MyeongmunFeedBot/1.0)",
      Accept: "application/xml, text/xml, */*"
    }
  });

  if (!res.ok) {
    throw new Error(`RSS fetch failed: ${res.status} ${res.statusText}`);
  }

  const xmlText = await res.text();
  const items = parseRdfItems(xmlText);

  const payload = {
    blogId: BLOG_ID,
    source: RSS_URL,
    updatedAt: new Date().toISOString(),
    items
  };

  const outPath = path.resolve("blog-feed.json");
  await fs.writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`Saved ${items.length} items to blog-feed.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});