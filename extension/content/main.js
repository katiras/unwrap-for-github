"use strict";
/* global Dom, Settings, Autoscroll, Tracker, Menu */

// Unwrap for GitHub. html.unwrap-on switches the styles in unwrap.css on: set at
// once from the cached setting, then whenever the setting changes.
document.documentElement.classList.toggle(Dom.ROOT_CLASS, Settings.enabled);

Settings.start((on) => {
  document.documentElement.classList.toggle(Dom.ROOT_CLASS, on);
  Menu.update(on);
  if (on) Tracker.resume();
  else Autoscroll.stop();
});
