globalThis.hatakiSharedMedia = (() => {
  const base = 'https://desaxhmaarytrzuuwjgt.supabase.co';
  const apiKey = 'sb_publishable_r_fuuzXZuV0zvvU_Zvdplg_e9xivkC9';
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

  async function api(token, path, post) {
    const response = await fetch(base + path, {
      headers: { apikey: apiKey, Authorization: 'Bearer ' + token,
        ...(post ? { 'Content-Type': 'application/json' } : {}) },
      ...(post ? { method: 'POST', body: JSON.stringify(post) } : {}),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('Shared Hataki data is unavailable. Check your sign-in and try again.');
    return await response.json();
  }

  function text(tag, value) {
    const element = document.createElement(tag);
    element.textContent = value;
    return element;
  }

  async function signed(token, bucket, path) {
    if (!['hataki-videos', 'hataki-cad', 'hataki-quotes'].includes(bucket)) throw new Error('Unknown attachment bucket.');
    const encoded = path.split('/').map(encodeURIComponent).join('/');
    const data = await api(token, '/storage/v1/object/sign/' + bucket + '/' + encoded, { expiresIn: 3600 });
    if (!data.signedURL?.startsWith('/object/sign/')) throw new Error('Could not open the stored file.');
    return base + '/storage/v1' + data.signedURL;
  }

  function button(label, action, status) {
    const control = text('button', label);
    control.type = 'button';
    control.className = 'btn light';
    control.onclick = async () => {
      control.disabled = true;
      status.textContent = '';
      try { await action(control); }
      catch (error) { status.textContent = error.message; }
      finally { control.disabled = false; }
    };
    return control;
  }

  function section(root, title) {
    const panel = document.createElement('section');
    panel.className = 'panel';
    const status = text('p', '');
    status.setAttribute('role', 'status');
    const list = document.createElement('div');
    panel.append(text('h3', title), status, list);
    root.append(panel);
    return { panel, status, list };
  }

  function gallery(root, token) {
    const { panel, status, list } = section(root, 'Shared product videos');
    let offset = 0;
    const pageSize = 24;
    const more = button('Load more videos', () => load(false), status);
    more.hidden = true;

    async function load(reset) {
      if (!token()) { status.textContent = 'Sign in to see shared product videos.'; return; }
      const start = reset ? 0 : offset;
      const rows = await api(token(), '/rest/v1/hataki_product_videos?select=id,title,description,path&order=created_at.desc,id.asc&limit=' + pageSize + '&offset=' + start);
      if (reset) list.replaceChildren();
      for (const row of rows) {
        const card = document.createElement('article');
        const playback = document.createElement('video');
        playback.controls = true;
        playback.playsInline = true;
        playback.preload = 'metadata';
        playback.style.width = '100%';
        playback.style.maxWidth = '640px';
        playback.hidden = true;
        const open = button('Load video', async () => {
          playback.src = await signed(token(), 'hataki-videos', row.path);
          playback.hidden = false;
        }, status);
        card.append(text('h4', row.title), text('p', row.description), open, playback);
        list.append(card);
      }
      offset = start + rows.length;
      more.hidden = rows.length < pageSize;
      status.textContent = offset ? '' : 'No shared product videos.';
    }
    panel.append(button('Refresh videos', () => load(true), status), more);
    load(true).catch(error => { status.textContent = error.message; });
  }

  function documents(root, token, readSnapshot) {
    const { panel, status, list } = section(root, 'Shared purchase invoices');
    async function load() {
      const data = await readSnapshot();
      const purchases = (data?.purchases || []).filter(row => row?.attachmentPath);
      list.replaceChildren();
      for (const row of purchases) {
        const entry = document.createElement('p');
        entry.append(text('strong', row.supplier + ' · ' + row.ref), ' ');
        const link = text('a', 'Open document');
        link.hidden = true;
        link.target = '_blank';
        link.rel = 'noopener';
        const prepare = button('Load purchase invoice', async () => {
          const [bucket, ...parts] = row.attachmentPath.split('/');
          if (bucket === 'hataki-videos') throw new Error('Invalid purchase attachment.');
          link.href = await signed(token(), bucket, parts.join('/'));
          link.hidden = false;
          link.focus();
        }, status);
        entry.append(prepare, ' ', link);
        list.append(entry);
      }
      status.textContent = purchases.length ? '' : 'No shared purchase documents.';
    }
    panel.append(button('Refresh purchase documents', load, status));
    load().catch(error => { status.textContent = error.message; });
  }

  function profit(root, readSnapshot) {
    const { panel, status, list } = section(root, 'Shared internal profit');
    async function load() {
      const data = await readSnapshot();
      const invoices = (data?.invoices || []).filter(row => row?.currency === 'USD' && typeof row.internalProfit === 'number');
      list.replaceChildren();
      for (const row of invoices) {
        const shares = Array.isArray(row.profitPartnerShares)
          ? ' · Partner shares ' + row.profitPartnerShares.map(value => money.format(value)).join(', ') : '';
        list.append(text('p', row.no + ' · Cost ' + money.format(row.internalCost ?? 0) +
          ' · Profit ' + money.format(row.internalProfit) + shares));
      }
      status.textContent = invoices.length ? '' : 'No shared internal profit recorded.';
    }
    panel.append(button('Refresh internal profit', load, status));
    load().catch(error => { status.textContent = error.message; });
  }

  return { api, gallery, documents, profit };
})();
