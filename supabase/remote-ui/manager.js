(() => {
  const backend = 'https://desaxhmaarytrzuuwjgt.supabase.co';
  const apiKey = 'sb_publishable_r_fuuzXZuV0zvvU_Zvdplg_e9xivkC9';
  let busy = false;

  async function importConnectorInvoices() {
    const token = localStorage.getItem('hataki_access');
    if (busy || !navigator.onLine || !token) return;
    busy = true;
    const status = document.getElementById('hatakiInvoiceImportStatus');
    try {
      const response = await fetch(backend + '/rest/v1/hataki_shared_snapshots?select=data', {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + token },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Could not refresh shared invoices.');
      const rows = await response.json();
      if (rows.length !== 1 || !Array.isArray(rows[0].data?.invoices)) return;
      if (token !== localStorage.getItem('hataki_access')) return;
      const existingIds = new Set(db.invoices.map(invoice => invoice.id));
      const existingNumbers = new Set(db.invoices.map(invoice => String(invoice.no).toLowerCase()));
      const additions = [];
      let conflicts = 0;
      for (const invoice of rows[0].data.invoices) {
        if (invoice?.source !== 'hataki-mcp' || !invoice.id || existingIds.has(invoice.id)) continue;
        const number = String(invoice.no).toLowerCase();
        if (existingNumbers.has(number)) {
          conflicts++;
          continue;
        }
        additions.push(invoice);
        existingIds.add(invoice.id);
        existingNumbers.add(number);
      }
      if (additions.length) {
        const updated = { ...db, invoices: [...db.invoices, ...additions] };
        localStorage.setItem(KEY, JSON.stringify(updated));
        db = updated;
        render();
      }
      status.textContent = conflicts
        ? 'Some shared invoice numbers already exist on this phone. Review them in the partner portal.'
        : additions.length ? 'Shared invoices added.' : 'Shared invoices refreshed.';
    } catch {
      status.textContent = 'Shared invoices are unavailable. Try refreshing when signed in.';
    } finally {
      busy = false;
    }
  }

  const invoices = document.getElementById('invoices');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn light';
  button.textContent = 'Refresh shared invoices';
  button.addEventListener('click', importConnectorInvoices);
  const status = document.createElement('p');
  status.id = 'hatakiInvoiceImportStatus';
  status.setAttribute('role', 'status');
  invoices.prepend(button, status);
  document.querySelector('nav button[data-page="invoices"]')?.addEventListener('click', importConnectorInvoices);
  window.addEventListener('pageshow', importConnectorInvoices);
  window.addEventListener('online', importConnectorInvoices);
})();
