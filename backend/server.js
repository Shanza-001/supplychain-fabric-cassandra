'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const grpc = require('@grpc/grpc-js');
const { connect, signers } = require('@hyperledger/fabric-gateway');
const cassandra = require('cassandra-driver');
const express = require('express');

const CHANNEL = process.env.CHANNEL || 'supplychannel';
const CHAINCODE = process.env.CHAINCODE || 'supplychain';
const PEER_ENDPOINT = process.env.PEER_ENDPOINT || 'localhost:7051';
const PEER_ALIAS = process.env.PEER_ALIAS || 'peer0.org1.example.com';
const CRYPTO_PATH = process.env.CRYPTO_PATH || '/fabric/organizations/peerOrganizations';
const CASSANDRA_HOST = process.env.CASSANDRA_HOST || '127.0.0.1';
const LOCAL_DC = process.env.LOCAL_DC || 'DC1';
const PORT = process.env.PORT || 3000;

const utf8 = new TextDecoder();

// ---------------- Fabric ----------------
// One gRPC connection to peer0.org1; each org signs with its own identity.
let grpcClient = null;
const contracts = {};

function firstFile(dir) {
  const f = fs.readdirSync(dir)[0];
  return fs.readFileSync(path.join(dir, f));
}

function getContract(org) {
  if (!grpcClient) {
    const tlsRootCert = fs.readFileSync(
      path.join(CRYPTO_PATH, 'org1.example.com/peers/peer0.org1.example.com/tls/ca.crt'));
    grpcClient = new grpc.Client(PEER_ENDPOINT, grpc.credentials.createSsl(tlsRootCert),
      { 'grpc.ssl_target_name_override': PEER_ALIAS });
  }
  if (!contracts[org]) {
    const base = path.join(CRYPTO_PATH, `org${org}.example.com/users/User1@org${org}.example.com/msp`);
    const credentials = firstFile(path.join(base, 'signcerts'));
    const privateKey = crypto.createPrivateKey(firstFile(path.join(base, 'keystore')));
    const gateway = connect({
      client: grpcClient,
      identity: { mspId: `Org${org}MSP`, credentials },
      signer: signers.newPrivateKeySigner(privateKey),
      evaluateOptions: () => ({ deadline: Date.now() + 10000 }),
      endorseOptions: () => ({ deadline: Date.now() + 20000 }),
      submitOptions: () => ({ deadline: Date.now() + 10000 }),
      commitStatusOptions: () => ({ deadline: Date.now() + 60000 }),
    });
    contracts[org] = gateway.getNetwork(CHANNEL).getContract(CHAINCODE);
  }
  return contracts[org];
}

async function evaluate(org, fn, ...args) {
  const res = await getContract(org).evaluateTransaction(fn, ...args);
  return JSON.parse(utf8.decode(res));
}

async function submit(org, fn, ...args) {
  await getContract(org).submitTransaction(fn, ...args);
}

// ---------------- Cassandra ----------------
const CL = {
  ONE: cassandra.types.consistencies.one,
  LOCAL_ONE: cassandra.types.consistencies.localOne,
  LOCAL_QUORUM: cassandra.types.consistencies.localQuorum,
  QUORUM: cassandra.types.consistencies.quorum,
  ALL: cassandra.types.consistencies.all,
};

const cass = new cassandra.Client({
  contactPoints: [CASSANDRA_HOST],
  localDataCenter: LOCAL_DC,
  keyspace: 'supplychain',
  protocolOptions: { port: 9042 },
});
let cassReady = null;
async function cassClient() {
  if (!cassReady) {
    cassReady = cass.connect().catch((e) => { cassReady = null; throw e; });
  }
  await cassReady;
  return cass;
}

// ---------------- API ----------------
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const wrap = (fn) => (req, res) => fn(req, res).catch((err) => {
  console.error(err.message);
  const msg = err.details && err.details.length
    ? err.details.map((d) => d.message).join('; ')
    : err.message;
  res.status(400).json({ error: msg });
});

function parseOrg(v, dflt) {
  const n = v === undefined ? dflt : parseInt(v, 10);
  if (![1, 2, 3].includes(n)) throw new Error('org must be 1, 2 or 3');
  return n;
}
function need(body, fields) {
  for (const f of fields) {
    if (!body[f] || typeof body[f] !== 'string') throw new Error(`missing field: ${f}`);
  }
}

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.get('/api/products', wrap(async (req, res) => {
  res.json(await evaluate(1, 'GetAllProducts'));
}));

app.get('/api/products/:id', wrap(async (req, res) => {
  res.json(await evaluate(1, 'GetProduct', req.params.id));
}));

app.get('/api/products/:id/history', wrap(async (req, res) => {
  res.json(await evaluate(1, 'GetProductHistory', req.params.id));
}));

app.post('/api/products', wrap(async (req, res) => {
  need(req.body, ['id', 'name', 'batchNo', 'location']);
  const { id, name, batchNo, location } = req.body;
  await submit(1, 'CreateProduct', id, name, batchNo, location);
  res.json({ ok: true, product: await evaluate(1, 'GetProduct', id) });
}));

// body: { org: 1|2, to?: "Org2MSP"|"Org3MSP", location }
app.post('/api/products/:id/transfer', wrap(async (req, res) => {
  need(req.body, ['location']);
  const org = parseOrg(req.body.org, 1);
  const to = req.body.to || (org === 1 ? 'Org2MSP' : 'Org3MSP');
  await submit(org, 'TransferCustody', req.params.id, to, req.body.location);
  res.json({ ok: true, product: await evaluate(1, 'GetProduct', req.params.id) });
}));

// body: { org?: 3, customerId, location }
app.post('/api/products/:id/sell', wrap(async (req, res) => {
  need(req.body, ['customerId', 'location']);
  const org = parseOrg(req.body.org, 3);
  await submit(org, 'SellToCustomer', req.params.id, req.body.customerId, req.body.location);
  res.json({ ok: true, product: await evaluate(1, 'GetProduct', req.params.id) });
}));

// IoT readings from Cassandra; ?limit=100&cl=LOCAL_QUORUM
app.get('/api/products/:id/readings', wrap(async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '100', 10) || 100, 1000);
  const clName = (req.query.cl || 'LOCAL_QUORUM').toUpperCase();
  if (!(clName in CL)) throw new Error('cl must be one of ' + Object.keys(CL).join(', '));
  const c = await cassClient();
  const t0 = process.hrtime.bigint();
  const rs = await c.execute(
    'SELECT ts, sensor_id, temperature, humidity, location FROM sensor_readings WHERE product_id = ? LIMIT ?',
    [req.params.id, limit],
    { prepare: true, consistency: CL[clName] });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  res.json({
    consistency: clName,
    latencyMs: Number(ms.toFixed(2)),
    count: rs.rows.length,
    rows: rs.rows.map((r) => ({
      ts: r.ts, sensorId: r.sensor_id, temperature: r.temperature,
      humidity: r.humidity, location: r.location,
    })),
  });
}));

app.listen(PORT, () => console.log(`Backend listening on port ${PORT}`));
