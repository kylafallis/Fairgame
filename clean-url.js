/* Shows page addresses without ".html" in the address bar.
   GitHub Pages serves /login from login.html, so both forms open the same
   page. Old links, bookmarks and sign-in emails that still end in .html
   keep working; this only tidies what the address bar shows afterwards.
   The query and #fragment are kept as they are, so sign-in links still work. */
(function () {
  try {
    var p = location.pathname;
    if (!/\.html$/.test(p)) return;
    var clean = p.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
    history.replaceState(history.state, '', clean + location.search + location.hash);
  } catch (e) {}
})();
