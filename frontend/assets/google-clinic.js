/**
 * LavKare — Google Clinic Auto-Fill UI helpers (Places API via backend only).
 */
(function (root) {
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function searchCardHtml({ query = '', results = [], linked = false, linkedName = '', busy = false, hidden = false } = {}) {
    if (hidden) return '';
    return `
      <div class="lk-gclinic" style="margin:12px 0 16px;padding:14px;border:1px solid #CBD5E1;border-radius:14px;background:#F0F7F7">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <strong style="color:#0D5C5C;font-size:14px">Already on Google Maps? Auto-fill your clinic profile</strong>
          ${linked ? `<span style="font-size:11px;font-weight:800;color:#0D5C5C;background:#fff;border:1px solid #0EA5A4;border-radius:999px;padding:3px 10px">Linked with Google</span>` : ''}
        </div>
        <p style="margin:6px 0 10px;font-size:12px;color:#475569">Search e.g. “Dr. Ananya Mehra, Delhi”. You can still edit every field manually.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <input id="lkGoogleClinicQ" type="search" value="${esc(query)}" placeholder="Doctor or clinic name, city"
            style="flex:1;min-width:180px;min-height:42px;border:1px solid #CBD5E1;border-radius:10px;padding:0 12px;font:inherit">
          <button type="button" id="lkGoogleClinicSearch" ${busy ? 'disabled' : ''}
            style="min-height:42px;border:0;border-radius:10px;padding:0 14px;font:inherit;font-weight:700;background:#0D5C5C;color:#fff;cursor:pointer">
            ${busy ? 'Searching…' : 'Find My Clinic'}
          </button>
        </div>
        ${linkedName ? `<p style="margin:8px 0 0;font-size:12px;color:#0D5C5C;font-weight:600">${esc(linkedName)}</p>` : ''}
        <div id="lkGoogleClinicResults" style="margin-top:10px">
          ${(results || []).map((r) => `
            <button type="button" class="lk-gclinic-pick" data-place-id="${esc(r.placeId)}"
              style="display:block;width:100%;text-align:left;margin:0 0 6px;padding:10px 12px;border:1px solid #CBD5E1;border-radius:10px;background:#fff;cursor:pointer;font:inherit">
              <strong style="color:#0F172A">${esc(r.name)}</strong>
              <div style="font-size:12px;color:#475569;margin-top:2px">${esc(r.address || '')}</div>
            </button>`).join('')}
        </div>
        <p style="margin:8px 0 0;font-size:10px;color:#64748B">Clinic suggestions use Google Places. Powered by Google.</p>
      </div>`;
  }

  async function search(q) {
    if (!root.LavKareAPI) throw new Error('API client missing');
    return root.LavKareAPI.googleClinicSearch(q);
  }

  async function details(placeId) {
    if (!root.LavKareAPI) throw new Error('API client missing');
    return root.LavKareAPI.googleClinicPlace(placeId);
  }

  async function isAvailable() {
    try {
      if (!root.LavKareAPI) return false;
      const st = await root.LavKareAPI.googlePlacesStatus();
      if (st && typeof st.available === 'boolean') return !!st.available;
      const cfg = await root.LavKareAPI.getPublicConfig().catch(() => null);
      return !!(cfg && cfg.placesAutoFillAvailable);
    } catch (_) {
      return false;
    }
  }

  root.LavKareGoogleClinic = {
    searchCardHtml,
    search,
    details,
    isAvailable,
    esc,
  };
})(typeof window !== 'undefined' ? window : globalThis);
