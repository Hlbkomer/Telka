"use strict";

browser.runtime.onMessage.addListener(function (request) {
  if (!request || request.target !== "native") {
    return;
  }
  return browser.runtime.sendNativeMessage("com.telka.cast.Extension", request.payload);
});
