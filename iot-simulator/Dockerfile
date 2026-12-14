FROM python:3.11-slim
WORKDIR /app
RUN pip install --no-cache-dir confluent-kafka cassandra-driver
COPY producer.py consumer.py ./
