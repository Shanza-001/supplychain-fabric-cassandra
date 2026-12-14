import csv, os, sys, time
from datetime import datetime, timedelta
from cassandra import ConsistencyLevel as CL
from cassandra.cluster import Cluster, ExecutionProfile, EXEC_PROFILE_DEFAULT
from cassandra.policies import DCAwareRoundRobinPolicy

LABEL = sys.argv[1] if len(sys.argv) > 1 else "idle"
TRIALS = int(os.getenv("TRIALS", "100"))

def connect(host, dc):
    p = ExecutionProfile(load_balancing_policy=DCAwareRoundRobinPolicy(local_dc=dc), request_timeout=10)
    c = Cluster([host], execution_profiles={EXEC_PROFILE_DEFAULT: p})
    return c, c.connect("supplychain")

c1, s1 = connect("cassandra-dc1", "DC1")
c2, s2 = connect("cassandra-dc2", "DC2")

ins = s1.prepare("INSERT INTO sensor_readings (product_id, ts, sensor_id, temperature, humidity, location) VALUES (?, ?, ?, ?, ?, ?)")
ins.consistency_level = CL.LOCAL_ONE
sel = s2.prepare("SELECT temperature FROM sensor_readings WHERE product_id = ? AND ts = ?")
sel.consistency_level = CL.LOCAL_ONE

pid = "LAG-" + LABEL
base = datetime.utcnow().replace(microsecond=0)
lags, misses = [], 0
for i in range(TRIALS):
    ts = base + timedelta(milliseconds=i + 1)
    s1.execute(ins, (pid, ts, "LAG", 4.0, 55.0, "lag"))      # acknowledged by DC1 only
    t0 = time.perf_counter()
    while True:
        if s2.execute(sel, (pid, ts)).one():                 # first time DC2 can see it
            lags.append((time.perf_counter() - t0) * 1000)
            break
        if time.perf_counter() - t0 > 5:
            misses += 1
            break
    time.sleep(0.05)

lags.sort()
avg = sum(lags) / len(lags) if lags else 0
p95 = lags[int(len(lags) * 0.95) - 1] if lags else 0
print(f"\nScenario: {LABEL}   trials: {TRIALS}   not visible within 5 s: {misses}")
print(f"Replication lag DC1 -> DC2 (ms): min {lags[0]:.2f}  avg {avg:.2f}  p95 {p95:.2f}  max {lags[-1]:.2f}")

path = "/bench/replication_lag.csv"
new = not os.path.exists(path)
with open(path, "a", newline="") as fh:
    wr = csv.writer(fh)
    if new:
        wr.writerow(["scenario", "trials", "missed", "min_ms", "avg_ms", "p95_ms", "max_ms"])
    wr.writerow([LABEL, TRIALS, misses, round(lags[0], 2), round(avg, 2), round(p95, 2), round(lags[-1], 2)])
c1.shutdown(); c2.shutdown()
