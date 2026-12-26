// The server's maximum page size.
export const ballPageSize = 1000;

// Walks ball history page by page, in sequence order, until nothing is left.
export async function forEachBallPage(fetchPage, since, onPage, shouldContinue = () => true) {
  let cursor = since;
  while (shouldContinue()) {
    const page = await fetchPage(cursor);
    if (!shouldContinue()) {
      return;
    }
    onPage(page.balls);
    if (!page.hasMore) {
      return;
    }
    if (!(page.nextSince > cursor)) {
      throw new Error("Ball history pagination did not advance.");
    }
    cursor = page.nextSince;
  }
}
