import numpy as np
from scipy.optimize import linprog

# 1. Inputs from PyTorch 14-Day LSTM Forecast (Expected Unit Demand)
forecasted_demand = np.array([120, 115, 130, 140, 150, 160, 145, 135, 125, 110, 105, 115, 130, 140])

# 2. Parameters
unit_profit = 15.0       # Profit per unit sold ($)
holding_cost = 2.0       # Cost per unit held in stock ($)
shelf_capacity = 200     # Maximum physical shelf capacity
current_stock = 45       # Current shelf stock level

# 3. Formulate Linear Programming Problem
# Objective: Minimize (Holding Costs - Net Profit) => Minimize c^T * x
# Decision Variables: [restock_quantity, markdown_percentage]
c = [holding_cost - unit_profit, -50.0]  # Higher markdowns boost turnover

# Inequality Constraints: A_ub * x <= b_ub
# Restock + Current Stock <= Shelf Capacity
A_ub = [[1, 0]]
b_ub = [shelf_capacity - current_stock]

# Bounds: Restock between 0 and capacity; Markdown between 0% and 30%
bounds = [(0, shelf_capacity - current_stock), (0, 0.30)]

# 4. Solve Linear Program
res = linprog(c, A_ub=A_ub, b_ub=b_ub, bounds=bounds, method='highs')

if res.success:
    optimal_restock = int(res.x[0])
    optimal_markdown = float(res.x[1]) * 100
    print("--- Prescriptive Optimization Results ---")
    print(f"Optimal Restock Quantity: {optimal_restock} units")
    print(f"Recommended Price Markdown: {optimal_markdown:.1f}%")
else:
    print("Optimization failed:", res.message)