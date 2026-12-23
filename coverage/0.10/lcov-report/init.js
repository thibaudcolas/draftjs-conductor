/* eslint-disable */
// Starts the scripts of a page of the multi-file html report. It is a file, unlike inline
// scripts, so that a Content Security Policy like `script-src 'self'` allows it. The single-file
// report starts them for each view in single-file/router.js instead.
addTooltips();
addBlockNavigation();

// each one separately, so that one failing doesn't stop the others
window.addEventListener("load", () => prettyPrint());
window.addEventListener("load", () => addSorting());
