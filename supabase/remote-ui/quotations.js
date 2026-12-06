(() => {
  const panel = document.createElement('details');
  panel.className = 'panel';
  const title = document.createElement('summary');
  title.textContent = 'All shared quotations';
  const list = document.createElement('div');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const refreshButton = document.createElement('button');
  refreshButton.type = 'button';
  refreshButton.textContent = 'Refresh quotations';
  const next = document.createElement('button');
  next.type = 'button';
  next.textContent = 'Load more';
  next.hidden = true;
  panel.append(title, status, refreshButton, list, next);
  document.getElementById('quotePicker').before(panel);

  const pageSize = 30;
  let offset = 0;
  let busy = false;
  const auth = () => ({ authorization: 'Bearer ' + token });

  async function assetUrl(bucket, path) {
    const escapedPath = path.split('/').map(encodeURIComponent).join('/');
    const signed = await api('/storage/v1/object/sign/' + bucket + '/' + escapedPath, {
      method: 'POST',
      headers: { ...auth(), 'content-type': 'application/json' },
      body: JSON.stringify({ expiresIn: 120 }),
    });
    return root + '/storage/v1' + signed.signedURL;
  }

  function renderQuote(quote) {
    const entry = document.createElement('details');
    const name = document.createElement('summary');
    name.textContent = quote.client_name + ' · ' + quote.id;
    const specs = document.createElement('p');
    specs.textContent = [
      quote.design_code, quote.ring_size, quote.metal,
      quote.selling_price == null ? 'Price pending' : new Intl.NumberFormat('en-US', {
        style: 'currency', currency: 'USD',
      }).format(Number(quote.selling_price)),
    ].filter(Boolean).join(' · ');
    entry.append(name, specs);
    if (quote.cad_path) {
      const image = document.createElement('img');
      image.alt = 'CAD for ' + quote.id;
      image.style.maxWidth = '100%';
      entry.append(image);
      entry.addEventListener('toggle', async () => {
        if (!entry.open || image.hasAttribute('src')) return;
        try {
          image.src = await assetUrl('hataki-cad', quote.cad_path);
        } catch {
          status.textContent = 'Could not load the CAD image.';
        }
      });
    }
    if (quote.pdf_path) {
      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = 'Open quotation PDF';
      open.addEventListener('click', async () => {
        try {
          location.assign(await assetUrl('hataki-quotes', quote.pdf_path));
        } catch {
          status.textContent = 'Could not open the quotation PDF.';
        }
      });
      entry.append(open);
    }
    return entry;
  }

  async function load(reset) {
    if (busy) return;
    if (!token) {
      status.textContent = 'Sign in to see your shared quotations.';
      return;
    }
    busy = true;
    try {
      const start = reset ? 0 : offset;
      const rows = await api('/rest/v1/hataki_quotations?' + new URLSearchParams({
        select: 'id,client_name,design_code,ring_size,metal,selling_price,cad_path,pdf_path',
        order: 'created_at.desc,id.asc', limit: String(pageSize), offset: String(start),
      }), { headers: auth() });
      if (reset) list.replaceChildren();
      list.append(...rows.map(renderQuote));
      offset = start + rows.length;
      next.hidden = rows.length < pageSize;
      status.textContent = offset ? '' : 'No shared quotations.';
    } catch {
      status.textContent = 'Could not load shared quotations. Sign in and refresh.';
    } finally {
      busy = false;
    }
  }

  panel.addEventListener('toggle', () => { if (panel.open) load(true); });
  refreshButton.addEventListener('click', () => load(true));
  next.addEventListener('click', () => load(false));
})();
