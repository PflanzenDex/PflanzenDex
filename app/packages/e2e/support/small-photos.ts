// The small pictures of the keeper's own plants in the e2e stack, which has no image store (US-QS-30). The card list names a
// picture for each plant, and the thumbnail (`size=thumb`) of that picture is answered here. With `serving` false both
// requests fail as they do offline, so a picture that shows then comes from the device's copy.
import { expect, type BrowserContext, type Page } from "@playwright/test";

/** A 1 x 1 lossy WebP: the tests only look that a picture is shown, so any decodable picture does. */
const WEBP = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=", "base64");

/** The switch of the answers: `serving` false lets the requests fail. */
export interface PictureRoutes {
  serving: boolean;
}

/** Answers the own plant list with a picture for each plant and the thumbnails of those pictures, while `serving` holds. */
export async function servePictures(context: BrowserContext): Promise<PictureRoutes> {
  const routes: PictureRoutes = { serving: true };
  // The local calendar day of the runner, not the UTC day (NFR-08).
  const date = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  await context.route(/\/specimens\/cards\?/, async (route) => {
    if (!routes.serving) return route.abort("internetdisconnected");
    const answer = await route.fetch();
    const body = (await answer.json()) as { cards: { id: string }[] };
    const cards = body.cards.map((card) => ({
      ...card,
      photo: { url: `/specimens/${card.id}/measurements/m-${card.id}/photo?v=p-${card.id}`, date },
    }));
    await route.fulfill({ response: answer, json: { ...body, cards } });
  });
  await context.route(/\/photo\?.*size=thumb/, (route) =>
    routes.serving
      ? route.fulfill({ status: 200, contentType: "image/webp", body: WEBP })
      : route.abort("internetdisconnected"),
  );
  return routes;
}

/** The small pictures kept on the device, read from their database (`stored-answers/photos.db.ts`); 0 without one. */
export const storedPictures = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("pflanzendex.photos");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("pictures")) {
            db.close();
            return resolve(0);
          }
          const count = db.transaction("pictures").objectStore("pictures").count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
          count.onerror = () => {
            db.close();
            reject(count.error);
          };
        };
      }),
  );

/**
 * Signs out on the page "Konto" and counts once the sign-out has landed back in the app: on the way the page navigates, and
 * the database of another origin (the sign-in service) is empty anyway.
 */
export async function picturesAfterSignOut(page: Page): Promise<number> {
  const app = new URL(page.url()).origin;
  await page.getByRole("button", { name: "Abmelden", exact: true }).click();
  await expect(page.getByText("Du bist abgemeldet.")).toBeVisible();
  expect(new URL(page.url()).origin).toBe(app);
  return storedPictures(page);
}
