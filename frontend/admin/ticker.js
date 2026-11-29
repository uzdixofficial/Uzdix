// Runs apart from the page, so background tabs do not slow the dashboard checks down.
setInterval(() => postMessage(null), 15_000);
