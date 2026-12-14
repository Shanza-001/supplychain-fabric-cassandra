'use strict';
const h = React.createElement;
const { useState, useEffect, useCallback } = React;

const ROLES = {
  manufacturer: { label: 'Manufacturer', org: 1 },
  distributor: { label: 'Distributor', org: 2 },
  retailer: { label: 'Retailer', org: 3 },
  customer: { label: 'Customer', org: null },
};
const STAGES = [
  { key: 'MANUFACTURED', label: 'Manufactured' },
  { key: 'WITH_DISTRIBUTOR', label: 'With Distributor' },
  { key: 'WITH_RETAILER', label: 'With Retailer' },
  { key: 'SOLD', label: 'Sold to Customer' },
];
const SAFE_MIN = 2, SAFE_MAX = 8;
const CLS = ['ONE', 'LOCAL_QUORUM', 'QUORUM', 'ALL'];

const fmt = (ts) => new Date(ts).toLocaleString();
const fmtTime = (ts) => new Date(ts).toLocaleTimeString();
const isExcursion = (t) => t > SAFE_MAX || t < SAFE_MIN;

async function api(path, opts) {
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
  return data;
}
const post = (path, body) =>
  api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/* ---------- Timeline ---------- */
function Timeline({ history }) {
  const byStatus = {};
  history.forEach((e) => { if (e.product) byStatus[e.product.status] = e; });
  return h('div', { className: 'timeline' }, STAGES.map((s, i) => {
    const e = byStatus[s.key];
    return h('div', { key: s.key, className: 'stage ' + (e ? 'done' : 'pending') },
      h('div', { className: 'dot' }, e ? '\u2713' : String(i + 1)),
      h('div', null,
        h('div', { className: 'stage-title' }, s.label),
        h('div', { className: 'stage-meta' }, e ? e.product.location + ' \u00b7 ' + fmt(e.timestamp) : 'waiting...'),
        e ? h('div', { className: 'tx', title: e.txId }, 'tx ' + e.txId.slice(0, 14) + '...') : null));
  }));
}

/* ---------- Temperature chart ---------- */
function TempChart({ rows }) {
  if (!rows.length) return h('div', { className: 'empty' }, 'No sensor readings for this product yet.');
  const W = 640, HT = 230, L = 40, R = 12, T = 12, B = 26;
  const temps = rows.map((r) => r.temperature);
  const lo = Math.floor(Math.min(0, ...temps)) - 1;
  const hi = Math.ceil(Math.max(10, ...temps)) + 1;
  const x = (i) => L + (rows.length === 1 ? 0 : (i * (W - L - R)) / (rows.length - 1));
  const y = (t) => T + ((hi - t) * (HT - T - B)) / (hi - lo);
  const ticks = [];
  for (let t = Math.ceil(lo / 2) * 2; t <= hi; t += 2) ticks.push(t);
  const pts = rows.map((r, i) => x(i) + ',' + y(r.temperature)).join(' ');
  return h('svg', { viewBox: '0 0 ' + W + ' ' + HT, className: 'chart' },
    h('rect', { x: L, y: y(SAFE_MAX), width: W - L - R, height: y(SAFE_MIN) - y(SAFE_MAX), className: 'safe' }),
    ticks.map((t) => h('g', { key: 't' + t },
      h('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), className: 'grid' }),
      h('text', { x: L - 6, y: y(t) + 3, textAnchor: 'end' }, t + '\u00b0'))),
    h('polyline', { points: pts, className: 'line' }),
    rows.map((r, i) => isExcursion(r.temperature)
      ? h('circle', { key: 'c' + i, cx: x(i), cy: y(r.temperature), r: 3.5, className: 'bad' }) : null),
    h('text', { x: L, y: HT - 8 }, fmtTime(rows[0].ts)),
    h('text', { x: W - R, y: HT - 8, textAnchor: 'end' }, fmtTime(rows[rows.length - 1].ts)));
}

/* ---------- Actions for the current role ---------- */
function Actions({ role, product, force, notify, onDone }) {
  const [loc, setLoc] = useState('');
  const [cust, setCust] = useState('');
  const [busy, setBusy] = useState(false);
  const st = product.status;
  let action = null;
  if (role === 'manufacturer' && (st === 'MANUFACTURED' || force)) action = { label: 'Ship to Distributor', org: 1 };
  if (role === 'distributor' && (st === 'WITH_DISTRIBUTOR' || force)) action = { label: 'Ship to Retailer', org: 2 };
  if (role === 'retailer' && (st === 'WITH_RETAILER' || force)) action = { label: 'Sell to customer', org: 3, sell: true };

  if (!action) {
    const msg = role === 'customer'
      ? 'Customers can verify the full journey here but cannot change it.'
      : 'Nothing for the ' + ROLES[role].label + ' to do at this stage.';
    return h('div', { className: 'empty' }, msg);
  }

  async function run() {
    if (!loc.trim()) { notify('Enter the new location first', 'err'); return; }
    if (action.sell && !cust.trim()) { notify('Enter the customer ID', 'err'); return; }
    setBusy(true);
    try {
      if (action.sell) {
        await post('/api/products/' + product.id + '/sell', { org: action.org, customerId: cust.trim(), location: loc.trim() });
      } else {
        await post('/api/products/' + product.id + '/transfer', { org: action.org, location: loc.trim() });
      }
      notify('Transaction committed on the ledger', 'ok');
      setLoc(''); setCust('');
      onDone();
    } catch (e) {
      notify('Rejected by chaincode: ' + e.message, 'err');
    } finally { setBusy(false); }
  }

  return h('div', null,
    h('input', { placeholder: 'New location (e.g. Lahore Warehouse)', value: loc, onChange: (e) => setLoc(e.target.value) }),
    action.sell ? h('input', { placeholder: 'Customer ID (e.g. CUSTOMER-001)', value: cust, onChange: (e) => setCust(e.target.value) }) : null,
    h('button', { className: 'btn', disabled: busy, onClick: run }, busy ? 'Submitting...' : action.label));
}

/* ---------- Product detail ---------- */
function ProductDetail({ id, role, force, notify, onChanged }) {
  const [product, setProduct] = useState(null);
  const [history, setHistory] = useState([]);
  const [readings, setReadings] = useState(null);
  const [cl, setCl] = useState('LOCAL_QUORUM');
  const [err, setErr] = useState(null);

  const load = useCallback(async () => {
    try {
      const [p, hist] = await Promise.all([
        api('/api/products/' + id),
        api('/api/products/' + id + '/history'),
      ]);
      setProduct(p);
      setHistory(hist.slice().sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp)));
      setErr(null);
    } catch (e) { setErr(e.message); }
    try { setReadings(await api('/api/products/' + id + '/readings?limit=120&cl=' + cl)); }
    catch (e) { setReadings({ error: e.message, rows: [] }); }
  }, [id, cl]);

  useEffect(() => { setProduct(null); setHistory([]); setReadings(null); }, [id]);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  if (err) return h('div', { className: 'card' }, h('div', { className: 'alert' }, err));
  if (!product) return h('div', { className: 'card' }, h('div', { className: 'empty' }, 'Loading from the ledger...'));

  const rows = readings && readings.rows ? readings.rows.slice().reverse() : [];
  const bad = rows.filter((r) => isExcursion(r.temperature));

  return h('div', null,
    h('div', { className: 'card' },
      h('div', { className: 'row', style: { justifyContent: 'space-between' } },
        h('h2', { style: { margin: 0 } }, product.name),
        h('span', { className: 'badge ' + product.status }, product.status.replace('_', ' '))),
      h('div', { className: 'meta' },
        h('span', null, 'Product ID: ', h('b', null, product.id)),
        h('span', null, 'Batch: ', h('b', null, product.batchNo)),
        h('span', null, 'Current owner: ', h('b', null, product.owner)),
        h('span', null, 'Location: ', h('b', null, product.location)))),
    h('div', { className: 'card' }, h('h3', null, 'Custody timeline (from Hyperledger Fabric)'),
      h(Timeline, { history })),
    h('div', { className: 'card' }, h('h3', null, 'Next step as ' + ROLES[role].label),
      h(Actions, { role, product, force, notify, onDone: () => { load(); onChanged(); } })),
    h('div', { className: 'card' },
      h('h3', null, 'Cold-chain temperature (from Cassandra)'),
      h('div', { className: 'row', style: { marginBottom: 10 } },
        h('span', { className: 'pill' }, 'Consistency level:'),
        h('select', { style: { width: 170, margin: 0 }, value: cl, onChange: (e) => setCl(e.target.value) },
          CLS.map((c) => h('option', { key: c, value: c }, c))),
        readings && readings.latencyMs !== undefined ? h('span', { className: 'pill' }, 'query latency: ' + readings.latencyMs + ' ms') : null,
        readings && readings.count !== undefined ? h('span', { className: 'pill' }, readings.count + ' readings') : null),
      readings && readings.error ? h('div', { className: 'alert' }, 'Cassandra: ' + readings.error) : null,
      bad.length
        ? h('div', { className: 'alert' }, bad.length + ' temperature excursion(s) outside ' + SAFE_MIN + '-' + SAFE_MAX + '\u00b0C in the last ' + rows.length + ' readings')
        : (rows.length ? h('div', { className: 'ok' }, 'All recent readings are within the safe range.') : null),
      h(TempChart, { rows })));
}

/* ---------- Create product (Manufacturer) ---------- */
function CreateForm({ notify, onCreated }) {
  const [f, setF] = useState({ id: '', name: '', batchNo: '', location: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function run() {
    if (!f.id || !f.name || !f.batchNo || !f.location) { notify('Fill in all four fields', 'err'); return; }
    setBusy(true);
    try {
      await post('/api/products', f);
      notify('Product ' + f.id + ' created on the ledger', 'ok');
      onCreated(f.id);
      setF({ id: '', name: '', batchNo: '', location: '' });
    } catch (e) { notify('Rejected by chaincode: ' + e.message, 'err'); }
    finally { setBusy(false); }
  }
  return h('div', { className: 'card' }, h('h3', null, 'Register new product'),
    h('input', { placeholder: 'Product ID (P001, P002 or P003 have sensor data)', value: f.id, onChange: set('id') }),
    h('input', { placeholder: 'Name', value: f.name, onChange: set('name') }),
    h('input', { placeholder: 'Batch number', value: f.batchNo, onChange: set('batchNo') }),
    h('input', { placeholder: 'Location', value: f.location, onChange: set('location') }),
    h('button', { className: 'btn', disabled: busy, onClick: run }, busy ? 'Submitting...' : 'Create product'));
}

/* ---------- App ---------- */
function App() {
  const [role, setRole] = useState('manufacturer');
  const [force, setForce] = useState(false);
  const [products, setProducts] = useState([]);
  const [selected, setSelected] = useState(null);
  const [toast, setToast] = useState(null);
  const [error, setError] = useState(null);

  const notify = useCallback((msg, kind) => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 7000);
  }, []);

  const loadProducts = useCallback(async () => {
    try { setProducts(await api('/api/products')); setError(null); }
    catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { loadProducts(); const t = setInterval(loadProducts, 10000); return () => clearInterval(t); }, [loadProducts]);

  return h('div', null,
    h('header', null,
      h('h1', null, 'Blockchain Supply Chain Traceability',
        h('small', null, 'Hyperledger Fabric (custody) + Apache Cassandra (IoT) \u00b7 Group 08')),
      h('div', { className: 'roles' },
        Object.keys(ROLES).map((k) => h('button', { key: k, className: role === k ? 'on' : '', onClick: () => setRole(k) }, ROLES[k].label)),
        role !== 'customer' ? h('label', null,
          h('input', { type: 'checkbox', style: { width: 'auto', margin: '0 4px 0 0' }, checked: force, onChange: (e) => setForce(e.target.checked) }),
          'show actions at any stage (test access control)') : null)),
    error ? h('div', { className: 'err-banner' }, 'Cannot reach the ledger: ' + error) : null,
    h('main', null,
      h('div', null,
        role === 'manufacturer' ? h(CreateForm, { notify, onCreated: (id) => { setSelected(id); loadProducts(); } }) : null,
        h('div', { className: 'card' }, h('h3', null, 'Products on the ledger'),
          products.length === 0
            ? h('div', { className: 'empty' }, 'No products yet. Switch to Manufacturer and register one.')
            : products.map((p) => h('div', { key: p.id, className: 'prod' + (selected === p.id ? ' sel' : ''), onClick: () => setSelected(p.id) },
                h('div', null, h('b', null, p.name), h('span', null, p.id + ' \u00b7 ' + p.owner)),
                h('span', { className: 'badge ' + p.status }, p.status.replace('_', ' ')))))),
      h('div', null,
        selected
          ? h(ProductDetail, { key: selected, id: selected, role, force, notify, onChanged: loadProducts })
          : h('div', { className: 'card' }, h('div', { className: 'empty' }, 'Select a product to see its full journey.')))),
    toast ? h('div', { className: 'toast ' + toast.kind }, toast.msg) : null);
}

ReactDOM.createRoot(document.getElementById('root')).render(h(App));
