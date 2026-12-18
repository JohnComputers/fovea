import { expect, test, type Page } from "@playwright/test";
import { PASSAGES } from "../src/features/speedtest/passages";
import { mockBookApis } from "./mocks";

test.beforeEach(({ context }) => mockBookApis(context));

const QUESTIONS = PASSAGES.flatMap((passage) => passage.questions);

/** Answers the questions on screen, getting the first `wrong` of them wrong, then submits. */
async function answer(page: Page, wrong = 0): Promise<void> {
  const fieldsets = page.locator("fieldset");
  await expect(fieldsets.first()).toBeVisible();
  for (const [index, fieldset] of (await fieldsets.all()).entries()) {
    const shown = (await fieldset.textContent()) ?? "";
    // Prompts such as "What is the passage mainly about?" recur across passages, so the options must match too.
    const question = QUESTIONS.find((q) => shown.includes(q.prompt) && q.options.every((option) => shown.includes(option)));
    if (!question) throw new Error(`Unknown question: ${shown}`);
    const choice = index < wrong ? (question.answer + 1) % 4 : question.answer;
    await fieldset.getByText(question.options[choice], { exact: true }).click();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
}

/** Runs the countdown and the one-word-at-a-time passage on the fake clock until the questions appear. */
async function readPassage(page: Page): Promise<void> {
  const submit = page.getByRole("button", { name: "Submit answers" });
  for (let tick = 0; tick < 90 && !(await submit.isVisible()); tick++) await page.clock.runFor(2_000);
  await expect(submit).toBeVisible();
}

test("the speed test adapts to comprehension and recommends a speed", async ({ page }) => {
  test.setTimeout(180_000);
  await page.clock.install();
  await page.goto("speed-test/");
  await page.getByRole("button", { name: "Start the test" }).click();

  // Warm-up: one minute of normal reading measures the everyday speed.
  await page.getByRole("button", { name: "Start reading" }).click();
  await page.clock.fastForward(60_000);
  await page.getByRole("button", { name: "I've finished reading" }).click();
  await answer(page);
  await page.getByRole("button", { name: "Continue" }).click();

  // Pass three rounds, fail the fourth (3 of 5 correct), then pass again.
  const speeds: number[] = [];
  const wrongByRound = [0, 0, 0, 2, 0];
  for (let round = 0; round < 8; round++) {
    const label = page.getByText(/^Round \d+ · \d+ WPM$/);
    await expect(label).toBeVisible();
    speeds.push(Number(/(\d+) WPM$/.exec((await label.textContent()) ?? "")?.[1]));
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await readPassage(page);
    await answer(page, wrongByRound[round] ?? 0);
    await expect(page.getByText(/\d of \d correct · (passed|not passed)/)).toBeVisible();
    const next = page.getByRole("button", { name: /^(Continue|See my result)$/ });
    const isLast = (await next.textContent()) === "See my result";
    await next.click();
    if (isLast) break;
  }

  // Up 100 after each pass; after the miss at 500, it tries halfway between the best pass and the miss.
  expect(speeds).toEqual([200, 300, 400, 500, 450]);
  await expect(page.getByText("Comprehension accuracy")).toBeVisible();
  await expect(page.getByText("92%")).toBeVisible(); // 23 of 25 answers right
  await page.getByRole("button", { name: "Use 450 WPM for all my books" }).click();
  await expect(page.getByText(/^Applied to \d+ books?$/)).toBeVisible();

  await page.goto("stats/");
  await expect(page.getByText("Highest tested speed").locator("..")).toContainText("450 WPM");
});
