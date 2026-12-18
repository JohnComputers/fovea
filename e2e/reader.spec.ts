import { expect, test, type Page } from "@playwright/test";
import { mockBookApis } from "./mocks";

test.beforeEach(({ context }) => mockBookApis(context));

/** The "N of M words read" line, shown while the reader is paused. */
async function wordsRead(page: Page): Promise<number> {
  const line = page.getByText(/ of [\d,]+ words read$/);
  await expect(line).toBeVisible();
  const text = (await line.textContent()) ?? "";
  return Number(text.slice(0, text.indexOf(" of ")).replace(/,/g, ""));
}

test("the reader keeps to the set speed, follows a speed change at once and resumes where it stopped", async ({ page }) => {
  await page.clock.install();
  await page.goto("library/");
  // The free sample book is added on the first visit.
  await page.getByRole("link", { name: /Alice's Adventures in Wonderland/ }).click();
  await page.getByRole("link", { name: "Start speed reading" }).click();
  await expect(page.getByText("Tap the word or press Play to start")).toBeVisible();
  await expect(page.getByText("300 WPM")).toBeVisible();
  expect(await wordsRead(page)).toBe(0);

  // From here on, time only moves when the test moves it.
  await page.clock.pauseAt(Date.now() + 5_000);

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.clock.runFor(60_000);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const afterOneMinute = await wordsRead(page);
  // A minute at 300 WPM shows at most 300 words; pauses at punctuation and paragraphs make it fewer.
  expect(afterOneMinute).toBeGreaterThan(300 * 0.45);
  expect(afterOneMinute).toBeLessThanOrEqual(300);

  await page.getByRole("button", { name: "Play", exact: true }).click();
  for (let step = 0; step < 24; step++) await page.keyboard.press("ArrowUp"); // +25 WPM each, while playing
  await expect(page.getByText("900 WPM")).toBeVisible();
  await page.clock.runFor(30_000);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const afterSpeedUp = await wordsRead(page);
  // More than 30 seconds at the old 300 WPM could show, and no more than 900 WPM allows.
  expect(afterSpeedUp - afterOneMinute).toBeGreaterThan(150);
  expect(afterSpeedUp - afterOneMinute).toBeLessThanOrEqual(450);

  await page.clock.resume();
  await page.reload();
  expect(await wordsRead(page)).toBe(afterSpeedUp);
  await expect(page.getByText("900 WPM")).toBeVisible();
});
