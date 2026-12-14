import json, os, time
from datetime import datetime, timezone
from confluent_kafka import Consumer
from cassandra import ConsistencyLevel
from cassandra.cluster import Cluster, ExecutionProfile, EXEC_PROFILE_DEFAULT
from cassandra.policies import DCAwareRoundRobinPolicy

BOOTSTRAP = os.getenv("KAFKA_BOOTSTRAP", "kafka:29092")
TOPIC = os.getenv("TOPIC", "iot-sensor-events")
CASSANDRA_HOST = os.getenv("CASSANDRA_HOST", "cassandra-dc1")
LOCAL_DC = os.getenv("LOCAL_DC", "DC1")
CL = os.getenv("CONSISTENCY", "LOCAL_QUORUM")

session = None
while session is None:
    try:
        profile = ExecutionProfile(
            load_balancing_policy=DCAwareRoundRobinPolicy(local_dc=LOCAL_DC),
            consistency_level=ConsistencyLevel.name_to_value[CL],
        )
        cluster = Cluster([CASSANDRA_HOST], execution_profiles={EXEC_PROFILE_DEFAULT: profile})
        session = cluster.connect("supplychain")
    except Exception as e:
        print("Waiting for Cassandra...", e, flush=True)
        time.sleep(5)

insert = session.prepare(
    "INSERT INTO sensor_readings (product_id, ts, sensor_id, temperature, humidity, location) "
    "VALUES (?, ?, ?, ?, ?, ?)"
)

consumer = Consumer({
    "bootstrap.servers": BOOTSTRAP,
    "group.id": "cassandra-writer",
    "auto.offset.reset": "earliest",
})
consumer.subscribe([TOPIC])
print(f"Consumer started, writing to {CASSANDRA_HOST} with consistency {CL}", flush=True)

count = 0
while True:
    msg = consumer.poll(1.0)
    if msg is None:
        continue
    if msg.error():
        print("Kafka error:", msg.error(), flush=True)
        continue
    e = json.loads(msg.value())
    ts = datetime.fromtimestamp(e["ts"] / 1000, tz=timezone.utc).replace(tzinfo=None)
    session.execute(insert, (e["product_id"], ts, e["sensor_id"],
                             e["temperature"], e["humidity"], e["location"]))
    count += 1
    if count % 30 == 0:
        print(f"stored {count} readings", flush=True)
