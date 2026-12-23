// Runs before anything is drawn, so that a link to a machine never shows the landing page first,
// and the way in works while the rest is still on its way. Without scripts there is no landing page.
(() => {
  const { classList } = document.documentElement;
  const linked = () => location.hash.length > 1;
  if (!linked()) classList.add("landing");
  addEventListener("hashchange", () => { if (linked()) classList.remove("landing"); });
  document.addEventListener("click", ({ target }) => { if (target.closest?.("#enter")) classList.remove("landing"); });
})();
