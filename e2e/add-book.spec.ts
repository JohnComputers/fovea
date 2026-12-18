import { expect, test } from "@playwright/test";
import { PRIDE, mockBookApis } from "./mocks";

test.beforeEach(({ context }) => mockBookApis(context));

test("an ISBN is checked before the lookup, and unknown books get other ways in", async ({ page }) => {
  await page.goto("add/?method=isbn");
  const isbn = page.getByLabel("ISBN");
  const lookUp = page.getByRole("button", { name: "Look up" });

  await isbn.fill("12345");
  await lookUp.click();
  await expect(page.getByText("That isn't a valid ISBN")).toBeVisible();

  await isbn.fill("978-0-306-40615-7"); // a valid ISBN the mocked catalogues don't know
  await lookUp.click();
  await expect(page.getByText("This ISBN isn't in the book databases")).toBeVisible();
  await expect(page.getByRole("link", { name: "Search by title" })).toBeVisible();
});

test("a lookup while offline says so and can be retried", async ({ page, context }) => {
  await page.goto("add/?method=isbn");
  await page.getByLabel("ISBN").fill(PRIDE.isbn13);
  await context.setOffline(true);
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.getByText("The lookup didn't work")).toBeVisible();
  await expect(page.getByRole("link", { name: "Upload a file instead" })).toBeVisible();

  await context.setOffline(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: PRIDE.title })).toBeVisible();
});

function lighthouseText(): string {
  const chapter = (numeral: string, nights: number[]) =>
    [
      `CHAPTER ${numeral}`,
      ...nights.map(
        (night) =>
          `On night ${night} the keeper climbed all one hundred and twelve steps, trimmed the wick and lit the great lamp while gulls wheeled over the rocks below.`,
      ),
    ].join("\n\n");
  return [chapter("I", [1, 2, 3, 4]), chapter("II", [5, 6, 7, 8]), chapter("III", [9, 10, 11, 12])].join("\n\n\n");
}

test("importing a text file shows what was found, then adds the book", async ({ page }) => {
  await page.goto("add/?method=upload");
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "the-lighthouse-keeper.txt", mimeType: "text/plain", buffer: Buffer.from(lighthouseText()) });

  await expect(page.getByText("3 chapters")).toBeVisible();
  await expect(page.getByText("On night 1 the keeper climbed")).toBeVisible();
  await page.getByLabel("Title").fill("The Lighthouse Keeper");
  await page.getByLabel("Author").fill("Ada Marsh");
  await page.getByRole("button", { name: "Add to library" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "The Lighthouse Keeper" })).toBeVisible();
  await expect(page.getByText("Ada Marsh").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Start speed reading" })).toBeVisible();
});

test("a file that can't be read gets a clear message and other options", async ({ page }) => {
  await page.goto("add/?method=upload");
  await page.locator('input[type="file"]').setInputFiles({
    name: "notes.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: Buffer.from("not a book"),
  });
  await expect(page.getByText("This file couldn't be imported")).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose another file" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Scan pages instead" })).toBeVisible();
});
