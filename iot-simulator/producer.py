import json, os, random, time
from confluent_kafka import Producer

BOOTSTRAP = os.getenv("KAFKA_BOOTSTRAP", "kafka:29092")
TOPIC = os.getenv("TOPIC", "iot-sensor-events")
PRODUCTS = os.getenv("PRODUCTS", "P001,P002,P003").split(",")
INTERVAL = float(os.getenv("INTERVAL", "1"))
LOCATIONS = ["Karachi Factory", "Lahore Warehouse", "Quetta Pharmacy"]

producer = Producer({"bootstrap.servers": BOOTSTRAP})
sent = 0
print(f"Producer started -> {BOOTSTRAP}/{TOPIC}, products={PRODUCTS}", flush=True)

while True:
    for pid in PRODUCTS:
        temp = random.gauss(4.0, 0.8)          # normal cold-chain: about 2-8 C
        if random.random() < 0.03:             # 3% chance of a temperature excursion
            temp += random.uniform(5, 10)
        event = {
            "product_id": pid,
            "sensor_id": "S-" + pid,
            "ts": int(time.time() * 1000),
            "temperature": round(temp, 2),
            "humidity": round(random.gauss(55, 5), 1),
            "location": random.choice(LOCATIONS),
        }
        producer.produce(TOPIC, key=pid, value=json.dumps(event))
        sent += 1
    producer.poll(0)
    if sent % 30 == 0:
        producer.flush()
        print(f"sent {sent} events", flush=True)
    time.sleep(INTERVAL)
