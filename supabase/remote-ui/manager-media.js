(() => {
  const token = () => localStorage.getItem('hataki_access') || '';
  const readSnapshot = async () => {
    if (!token()) throw new Error('Sign in to see shared records.');
    const rows = await hatakiSharedMedia.api(token(), '/rest/v1/hataki_shared_snapshots?select=data');
    if (rows.length !== 1) throw new Error('Shared business records are unavailable.');
    return rows[0].data;
  };

  const features = {
    gallery: root => hatakiSharedMedia.gallery(root, token),
    suppliers: root => hatakiSharedMedia.documents(root, token, readSnapshot),
    profitloss: root => hatakiSharedMedia.profit(root, readSnapshot),
  };
  for (const [page, render] of Object.entries(features)) {
    const pageElement = document.getElementById(page);
    if (!pageElement) continue;
    const root = document.createElement('div');
    pageElement.prepend(root);
    const load = () => { root.replaceChildren(); render(root); };
    document.querySelector('nav button[data-page="' + page + '"]')?.addEventListener('click', load);
    if (pageElement.classList.contains('active')) load();
  }
})();
