import type { BrowserContext } from "@playwright/test";

/** The book the fake camera shows and the mocked catalogues know. */
export const PRIDE = { isbn13: "9780141439518", title: "Pride and Prejudice", author: "Jane Austen" };

/** Keeps tests off the real internet: the book catalogues answer from fixtures and anything else fails. */
export async function mockBookApis(context: BrowserContext): Promise<void> {
  await context.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort("internetdisconnected"));
  await context.route("https://www.googleapis.com/books/v1/volumes**", (route) => route.fulfill({ json: { totalItems: 0 } }));
  await context.route("https://openlibrary.org/api/books**", (route) => {
    const key = new URL(route.request().url()).searchParams.get("bibkeys") ?? "";
    const book = { title: PRIDE.title, authors: [{ name: PRIDE.author }], number_of_pages: 480, publish_date: "2003", publishers: [{ name: "Penguin Classics" }] };
    return route.fulfill({ json: key === `ISBN:${PRIDE.isbn13}` ? { [key]: book } : {} });
  });
  await context.route("https://openlibrary.org/isbn/**", (route) => route.fulfill({ status: 404, json: { error: "notfound" } }));
  await context.route("https://openlibrary.org/search.json**", (route) => route.fulfill({ json: { numFound: 0, docs: [] } }));
  await context.route("https://archive.org/advancedsearch.php**", (route) => route.fulfill({ json: { response: { numFound: 0, docs: [] } } }));
}
