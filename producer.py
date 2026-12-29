import time
import json
import random
from kafka import KafkaProducer

# Initialize Kafka Producer
producer = KafkaProducer(
    bootstrap_servers=['localhost:9092'],
    value_serializer=lambda v: json.dumps(v).encode('utf-8')
)

print("Started Kafka Producer. Streaming clickstream events...")

sample_skus = ['SKU_101', 'SKU_102', 'SKU_103', 'SKU_104']
event_types = ['page_view', 'add_to_cart', 'remove_from_cart', 'checkout']

try:
    while True:
        event = {
            "session_id": f"sess_{random.randint(1000, 9999)}",
            "sku": random.choice(sample_skus),
            "event_type": random.choice(event_types),
            "dwell_time_seconds": random.randint(5, 120),
            "timestamp": time.time()
        }
        producer.send('clickstream-events', value=event)
        print(f"Sent event: {event}")
        time.sleep(1)  # Stream 1 event per second
except KeyboardInterrupt:
    print("Producer stopped.")