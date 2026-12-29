import torch
import torch.nn as nn
import numpy as np
from torch.utils.data import DataLoader, TensorDataset

# 1. Generate Synthetic Sequential Sales Data + Omnichannel Demand Index (ODI)
np.random.seed(42)
torch.manual_seed(42)

# 365 days of historical data with 2 features: [POS_Sales_Volume, Omnichannel_Demand_Index]
days = 365
pos_sales = np.sin(np.linspace(0, 20, days)) * 50 + 100 + np.random.normal(0, 5, days)
odi_score = (pos_sales * 0.8) + np.random.normal(0, 3, days)

data = np.column_stack((pos_sales, odi_score))

# 2. Create Sliding Window Sequences (Lookback = 30 days -> Predict = 14 days)
X_seq, y_seq = [], []
lookback, forecast_horizon = 30, 14

for i in range(len(data) - lookback - forecast_horizon):
    X_seq.append(data[i : i + lookback])
    y_seq.append(pos_sales[i + lookback : i + lookback + forecast_horizon])

X_tensor = torch.tensor(np.array(X_seq), dtype=torch.float32)
y_tensor = torch.tensor(np.array(y_seq), dtype=torch.float32)

dataset = TensorDataset(X_tensor, y_tensor)
dataloader = DataLoader(dataset, batch_size=16, shuffle=True)

# 3. Define Multi-Step PyTorch LSTM Architecture
class DemandLSTM(nn.Module):
    def __init__(self, input_dim=2, hidden_dim=64, forecast_dim=14):
        super(DemandLSTM, self).__init__()
        self.lstm = nn.LSTM(input_size=input_dim, hidden_size=hidden_dim, batch_first=True)
        self.fc = nn.Linear(hidden_dim, forecast_dim)

    def forward(self, x):
        _, (h_n, _) = self.lstm(x)
        out = self.fc(h_n[-1])
        return out

model = DemandLSTM()
criterion = nn.MSELoss()
optimizer = torch.optim.Adam(model.parameters(), lr=0.005)

# 4. Model Training Loop
print("Training PyTorch 14-Day Multi-Step Forecasting Engine...")
model.train()
for epoch in range(50):
    for X_batch, y_batch in dataloader:
        optimizer.zero_grad()
        predictions = model(X_batch)
        loss = criterion(predictions, y_batch)
        loss.backward()
        optimizer.step()

print(f"Final Epoch Loss: {loss.item():.4f}")

# Save PyTorch Model Checkpoint
torch.save(model.state_dict(), 'lstm_demand_model.pth')
print("Model saved as 'lstm_demand_model.pth'")