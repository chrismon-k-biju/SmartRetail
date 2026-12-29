import json
import joblib
import pandas as pd
from kafka import KafkaConsumer, KafkaProducer

# Load trained XGBoost model
model = joblib.load('xgboost_propensity_model.joblib')

# Initialize Consumer & Producer
consumer = KafkaConsumer(
    'clickstream-events',
    bootstrap_servers=['localhost:9092'],
    auto_offset_reset='latest',
    value_deserializer=lambda x: json.loads(x.decode('utf-8'))
)

# Active session state store (In-memory aggregator)
sessions = {}

print("Started Real-Time XGBoost Propensity Scoring Engine...")

for message in consumer:
    event = message.value
    sess_id = event['session_id']
    event_type = event['event_type']
    dwell = event.get('dwell_time_seconds', 0)
    
    # Initialize session state if new
    if sess_id not in sessions:
        sessions[sess_id] = {'page_views': 0, 'cart_adds': 0, 'dwell_time_sec': 0, 'removals': 0}
        
    # Aggregate session metrics
    sessions[sess_id]['dwell_time_sec'] += dwell
    if event_type == 'page_view':
        sessions[sess_id]['page_views'] += 1
    elif event_type == 'add_to_cart':
        sessions[sess_id]['cart_adds'] += 1
    elif event_type == 'remove_from_cart':
        sessions[sess_id]['removals'] += 1

    # Format feature vector
    features_df = pd.DataFrame([sessions[sess_id]])
    
    # Run XGBoost Inference (Predict checkout probability)
    prob = model.predict_proba(features_df)[0][1]
    
    print(f"[Session: {sess_id}] SKU: {event['sku']} | Event: {event_type} -> Checkout Propensity: {prob:.2%}")