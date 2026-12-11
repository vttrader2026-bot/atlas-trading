
(function () {
  var d = document.documentElement;
  var l;

  try {
    l = window.localStorage.getItem("atlas-trading.lang");
  } catch (e) {
    return;
  }

  if (l !== "ar" && l !== "fr") return;

  d.lang = l;
  d.dir = l === "ar" ? "rtl" : "ltr";
  d.setAttribute("data-lang-pending", l);

  setTimeout(function () {
    if (!d.hasAttribute("data-lang-pending")) return;

    d.removeAttribute("data-lang-pending");
    d.lang = "en";
    d.dir = "ltr";
  }, 4000);
})();
