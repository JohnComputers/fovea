import { expect, test } from "@playwright/test";
import { FAKE_CAMERA_VIDEO } from "./global-setup";
import { PRIDE, mockBookApis } from "./mocks";

// Chrome's fake camera plays a video of the book's ISBN barcode.
test.use({
  permissions: ["camera"],
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${FAKE_CAMERA_VIDEO}`],
  },
});

test.beforeEach(({ context }) => mockBookApis(context));

test("scanning a book's barcode looks it up and adds it to the library", async ({ page }) => {
  await page.goto("add/?method=scan");
  await expect(page.getByRole("heading", { name: PRIDE.title })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(`ISBN ${PRIDE.isbn13}`)).toBeVisible();
  // Still in copyright, so there is no free text: the book is added without it.
  await expect(page.getByText("No free copy was found")).toBeVisible();
  await page.getByRole("button", { name: "Add to library" }).click();

  await expect(page).toHaveURL(/\/book\/\?id=/);
  await expect(page.getByRole("heading", { level: 1, name: PRIDE.title })).toBeVisible();
  await expect(page.getByRole("link", { name: "Look for a free copy" })).toBeVisible();
});
