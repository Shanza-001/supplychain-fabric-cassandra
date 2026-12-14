CREATE KEYSPACE IF NOT EXISTS supplychain
  WITH replication = {'class': 'NetworkTopologyStrategy', 'DC1': 1, 'DC2': 1};

USE supplychain;

CREATE TABLE IF NOT EXISTS sensor_readings (
  product_id  text,
  ts          timestamp,
  sensor_id   text,
  temperature double,
  humidity    double,
  location    text,
  PRIMARY KEY (product_id, ts)
) WITH CLUSTERING ORDER BY (ts DESC);
