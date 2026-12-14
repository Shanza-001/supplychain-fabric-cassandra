import csv, os, sys, time
from datetime import datetime, timedelta
from cassandra import ConsistencyLevel as CL
from cassandra.cluster import Cluster, ExecutionProfile, EXEC_PROFILE_DEFAULT
from cassandra.policies import DCAwareRoundRobinPolicy

LABEL = sys.argv[1] if len(sys.argv) > 1 else "run"
N = int(os.getenv("N", "200"))
LEVELS = os.getenv("LEVELS", "ONE,LOCAL_QUORUM,QUORUM,ALL").split(",")

profile = ExecutionProfile(load_balancing_policy=DCAwareRoundRobinPolicy(local_dc="DC1"), request_timeout=10)
cluster = Cluster(["cassandra-dc1"], execution_profiles={EXEC_PROFILE_DEFAULT: profile})
session = cluster.connect("supplychain")

ins = session.prepare("INSERT INTO sensor_readings (product_id, ts, sensor_id, temperature, humidity, location) VALUES (?, ?, ?, ?, ?, ?)")
sel = session.prepare("SELECT temperature FROM sensor_readings WHERE product_id = ? AND ts = ?")
pid = "BENCH-" + LABEL
base = datetime.utcnow().replace(microsecond=0)
counter = 0

for _ in range(30):                      # warm-up so connection setup is not measured
    session.execute("SELECT now() FROM system.local")

def pct(v, p):
    s = sorted(v)
    return s[min(len(s) - 1, int(len(s) * p / 100))]

def timed(stmt, args, cl):
    b = stmt.bind(args)
    b.consistency_level = cl
    t = time.perf_counter()
    session.execute(b)
    return (time.perf_counter() - t) * 1000

rows = []
for level in LEVELS:
    cl = getattr(CL, level)
    w, r, stamps, wf, rf, err = [], [], [], 0, 0, ""
    for _ in range(N):
        counter += 1
        ts = base + timedelta(milliseconds=counter)
        try:
            w.append(timed(ins, (pid, ts, "BENCH", 4.0, 55.0, "bench"), cl))
            stamps.append(ts)
        except Exception as e:
            wf += 1
            err = type(e).__name__
    for ts in stamps:
        try:
            r.append(timed(sel, (pid, ts), cl))
        except Exception as e:
            rf += 1
            err = type(e).__name__
    f = lambda v, p=None: (round(sum(v) / len(v), 2) if p is None else round(pct(v, p), 2)) if v else "-"
    rows.append([LABEL, level, N, len(w), wf, f(w), f(w, 95), len(r), rf, f(r), f(r, 95), err or "-"])

hdr = ["scenario", "consistency", "ops", "write_ok", "write_fail", "write_avg_ms", "write_p95_ms",
       "read_ok", "read_fail", "read_avg_ms", "read_p95_ms", "error"]
print("\n" + "  ".join(h.ljust(13) for h in hdr))
for row in rows:
    print("  ".join(str(c).ljust(13) for c in row))

path = "/bench/consistency.csv"
new = not os.path.exists(path)
with open(path, "a", newline="") as fh:
    wr = csv.writer(fh)
    if new:
        wr.writerow(hdr)
    wr.writerows(rows)
print("\nSaved to ~/supplychain/benchmarks/consistency.csv")
cluster.shutdown()
