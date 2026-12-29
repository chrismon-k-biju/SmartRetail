import joblib
import numpy as np
import pandas as pd
from xgboost import XGBClassifier
from sklearn.model_selection import train_test_split

print("Generating synthetic session training data...")

# Features: [page_views, cart_adds, dwell_time_sec, remove_from_cart]
np.random.seed(42)
n_samples = 2000

page_views = np.random.randin6t(1, 15, size=n_samples)
cart_adds = np.random.randint(0, 5, size=n_samples)
dwell_time = np.random.randint(10, 600, size=n_samples)
removals = np.random.randint(0, 2, size=n_samples)

# Rule-based target: Higher cart_adds and dwell_time increase checkout propensity
score = (cart_adds * 2.5) + (dwell_time / 100.0) + (page_views * 0.5) - (removals * 2.0)
converted = (score > 4.5).astype(int)

X = pd.DataFrame({
    'page_views': page_views,
    'cart_adds': cart_adds,
    'dwell_time_sec': dwell_time,
    'removals': removals
})
y = converted

X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

# Train XGBoost Classifier
model = XGBClassifier(n_estimators=100, max_depth=4, learning_rate=0.1, eval_metric='logloss')
model.fit(X_train, y_train)

print(f"Model trained with Test Accuracy: {model.score(X_test, y_test):.2%}")

# Save the trained model
joblib.dump(model, 'xgboost_propensity_model.joblib')
print("Model saved as 'xgboost_propensity_model.joblib'")