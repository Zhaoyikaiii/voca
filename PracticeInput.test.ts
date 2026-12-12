import { effect, Storage } from "nsh";
import { expect, test } from "nsh/test";
import { DB_PATH_STORAGE_KEY } from "./src/settings";
import { createVocaStore } from "./src/store";

test("counts queued English edits once when AppKit still reports the confirmed candidate", async () => {
  await Storage.setItem(DB_PATH_STORAGE_KEY, ":memory:");
  const store = createVocaStore();
  try {
    await new Promise<void>(resolve => {
      effect(() => {
        if (store.ready()) resolve();
      });
    });
    expect(store.currentCard()?.spelling).toBe("achieve");
    store.handleInputChange("ac");
    store.handleCompositionChange(true, "shixian");
    store.handleInputChange("ac实现");
    store.handleCompositionChange(false, "");

    // The app has restored its value, but these native edits were already queued.
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(store.inputValue()).toBe("ac");
    let nativeText = "ac实现";
    for (const key of "hieve") {
      nativeText += key;
      store.handleInputChange(nativeText);
    }

    expect(store.lastReview()?.accuracy).toBe(100);
    expect(store.session().todayCompleted).toBe(1);
    store.refreshStats();
    const keys = store.stats().keyStats;
    expect(keys.reduce((sum, key) => sum + key.totalCount, 0)).toBe(7);
    expect(keys.reduce((sum, key) => sum + key.errorCount, 0)).toBe(0);
  } finally {
    store.dispose();
  }
});
