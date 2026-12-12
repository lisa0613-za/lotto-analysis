import { mkdir, writeFile } from "node:fs/promises";

const API_URL = "https://api.taiwanlottery.com/TLCAPIWeB/Lottery/Lotto649Result";
const START_MONTH = "2007-01";
const PAGE_SIZE = 1000;

async function fetchPage(pageNum, endMonth) {
  const url = new URL(API_URL);
  url.search = new URLSearchParams({
    month: START_MONTH,
    endMonth,
    pageNum: String(pageNum),
    pageSize: String(PAGE_SIZE)
  }).toString();
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      Referer: "https://www.taiwanlottery.com/lotto/history/history_result/",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36"
    }
  });
  if (!response.ok) throw new Error(`官方資料服務回應 HTTP ${response.status}`);
  const data = await response.json();
  if (data.rtCode !== 0 || !data.content) {
    throw new Error(`官方資料服務回傳錯誤：${data.rtMsg || "未知錯誤"}`);
  }
  return data.content;
}

function currentMonth() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

function validateDraw(draw) {
  if (!draw || !Number.isSafeInteger(Number(draw.period)) ||
      !Array.isArray(draw.drawNumberSize) || draw.drawNumberSize.length !== 7 ||
      draw.drawNumberSize.some((number) => !Number.isInteger(number) || number < 1 || number > 49) ||
      new Set(draw.drawNumberSize).size !== 7 ||
      !/^\d{4}-\d{2}-\d{2}/.test(String(draw.lotteryDate || ""))) {
    throw new Error(`官方資料格式不符：期號 ${draw?.period || "未知"}`);
  }
}

const endMonth = currentMonth();
const firstPage = await fetchPage(1, endMonth);
const total = Number(firstPage.totalSize);
if (!Number.isInteger(total) || total < 1 || !Array.isArray(firstPage.lotto649Res)) {
  throw new Error("官方資料沒有回傳可用的歷史開獎資料");
}

const pageCount = Math.ceil(total / PAGE_SIZE);
const pages = await Promise.all(
  Array.from({ length: pageCount - 1 }, (_, index) => fetchPage(index + 2, endMonth))
);
const draws = firstPage.lotto649Res.slice();
pages.forEach((page) => {
  if (!Array.isArray(page.lotto649Res)) throw new Error("官方歷史資料頁面不完整");
  draws.push(...page.lotto649Res);
});
if (draws.length !== total) throw new Error(`資料期數不完整：${draws.length}/${total}`);
draws.forEach(validateDraw);
draws.sort((a, b) => String(b.lotteryDate).localeCompare(String(a.lotteryDate)));

const output = {
  updatedAt: new Date().toISOString(),
  source: "https://api.taiwanlottery.com/TLCAPIWeB/Lottery/Lotto649Result",
  latestIssue: String(draws[0].period),
  latestDate: String(draws[0].lotteryDate).slice(0, 10),
  drawCount: draws.length,
  draws
};

await mkdir("data", { recursive: true });
await writeFile("data/latest.json", JSON.stringify(output), "utf8");
console.log(`Updated ${draws.length} official draws through ${output.latestIssue}`);
