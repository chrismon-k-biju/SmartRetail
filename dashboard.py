import base64
import json
import os
import time
import urllib.error
import urllib.request
import pandas as pd
import streamlit as st

API_BASE = os.getenv("SMARTRETAIL_API_URL", "http://127.0.0.1:8000")

st.set_page_config(page_title="SmartRetail Secure RBAC Dashboard", layout="wide")


def api_request(method: str, path: str, payload=None, token: str = ""):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(f"{API_BASE}{path}", data=data, headers=headers, method=method)
    try:
        with opener.open(req, timeout=6) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            detail = json.loads(raw).get("detail", raw)
        except Exception:
            detail = raw
        raise RuntimeError(f"HTTP {e.code}: {detail}") from e


def decode_jwt_payload(token: str) -> dict:
    try:
        part = token.split(".")[1]
        part += "=" * (-len(part) % 4)
        return json.loads(base64.urlsafe_b64decode(part).decode("utf-8"))
    except Exception:
        return {}


# Initialize session state
for key, default in [
    ("jwt_token", ""),
    ("user", None),
    ("login_email", ""),
    ("login_password", ""),
    ("selected_branch", "ALL"),
]:
    if key not in st.session_state:
        st.session_state[key] = default


def render_login_gate():
    st.title("🔐 SmartRetail: Multi-Tenant RBAC Portal")
    st.caption(
        "Protected by PyJWT Role-Based Access Control — Sign in as a Floor Manager or Supply Chain Director"
    )

    col_form, col_demo = st.columns([1.15, 1.0], gap="large")

    with col_form:
        with st.form("jwt_login_form"):
            st.subheader("Staff Sign In")
            email = st.text_input("Work Email", value=st.session_state["login_email"], placeholder="director@smartretail.com")
            password = st.text_input("Password", value=st.session_state["login_password"], type="password")
            submitted = st.form_submit_button("Sign In with JWT", type="primary", use_container_width=True)

            if submitted:
                try:
                    res = api_request("POST", "/api/v1/auth/login", {"email": email, "password": password})
                    user = res["user"]
                    if user["role"] not in ("floor_manager", "supply_chain_director"):
                        st.error("Customer accounts cannot access the SmartRetail Operations Dashboard.")
                    else:
                        st.session_state["jwt_token"] = res["token"]
                        st.session_state["user"] = user
                        st.session_state["selected_branch"] = user.get("branch_id", "ALL")
                        st.rerun()
                except Exception as exc:
                    st.error(f"Authentication failed: {exc}")

    with col_demo:
        st.subheader("Quick Demo Role Credentials")
        st.info(
            "**Supply Chain Director (`ALL` Branches):** Full cross-branch analytics, LSTM forecasts, shelf restock, dynamic pricing markdown approvals, and RBAC audit logs."
        )
        if st.button("Use Supply Chain Director Demo", use_container_width=True):
            st.session_state["login_email"] = "director@smartretail.com"
            st.session_state["login_password"] = "director123"
            st.rerun()

        st.success(
            "**Floor Manager (`BRANCH_01` / `BRANCH_02`):** Scoped strictly to assigned store branch. Can monitor POS velocity and execute shelf replenishment, but cannot alter pricing markdowns."
        )
        b1, b2 = st.columns(2)
        if b1.button("Floor Mgr (Branch 01)", use_container_width=True):
            st.session_state["login_email"] = "floor@smartretail.com"
            st.session_state["login_password"] = "floor123"
            st.rerun()
        if b2.button("Floor Mgr (Branch 02)", use_container_width=True):
            st.session_state["login_email"] = "floor2@smartretail.com"
            st.session_state["login_password"] = "floor123"
            st.rerun()


# Gate the entire dashboard behind valid JWT authentication
if not st.session_state["jwt_token"] or not st.session_state["user"]:
    render_login_gate()
    st.stop()

token = st.session_state["jwt_token"]
user = st.session_state["user"]
role = user["role"]
is_director = role == "supply_chain_director"
role_label = "Supply Chain Director" if is_director else "Floor Manager"

# Sidebar: Identity, Tenant Scope, Live Stream Controls, JWT Inspector
with st.sidebar:
    st.markdown(f"### 👤 {user['name']}")
    st.caption(f"Role: **{role_label}** (`{role}`)")
    st.caption(f"Email: `{user['email']}`")

    if is_director:
        branch_options = ["ALL", "BRANCH_01", "BRANCH_02", "BRANCH_03"]
        selected_branch = st.selectbox(
            "Tenant / Branch View",
            branch_options,
            index=branch_options.index(st.session_state["selected_branch"])
            if st.session_state["selected_branch"] in branch_options
            else 0,
        )
        st.session_state["selected_branch"] = selected_branch
    else:
        selected_branch = user.get("branch_id", "BRANCH_01")
        st.session_state["selected_branch"] = selected_branch
        st.info(f"Tenant Scope Locked: **{selected_branch}**")

    if st.button("Sign Out", use_container_width=True):
        st.session_state["jwt_token"] = ""
        st.session_state["user"] = None
        st.rerun()

    st.divider()
    st.header("Live Stream Controls")
    auto_refresh = st.toggle("Auto-Refresh Live Updates", value=True)
    refresh_sec = st.slider("Refresh Interval (seconds)", 2, 15, 5)
    if st.button("Refresh Now", use_container_width=True):
        st.rerun()

    with st.expander("Inspect Active JWT Claims"):
        st.json(decode_jwt_payload(token))

    st.divider()
    st.markdown("**Connected Channels:**")
    st.markdown("- [FreshMart Online Store](http://localhost:8000)")
    st.markdown("- [Supermarket POS Terminal](http://localhost:8000/#pos)")

# Fetch JWT-protected live analytics
try:
    data = api_request(
        "GET",
        f"/api/v1/analytics/live?branch_id={selected_branch}",
        token=token,
    )
except Exception as exc:
    if "HTTP 401" in str(exc):
        st.warning("Your JWT session expired. Please sign in again.")
        st.session_state["jwt_token"] = ""
        st.session_state["user"] = None
        st.rerun()
    st.error(f"Cannot load live analytics from `{API_BASE}`: {exc}")
    st.stop()

tenant = data["tenant_context"]
perms = tenant["permissions"]
kpis = data["kpis"]

st.title("🛒 SmartRetail: Live Omnichannel Command Center")
st.caption(
    f"Signed in as **{role_label}** • Active Scope: **`{tenant['active_branch']}`** • "
    "XGBoost Propensity → Rolling ODI → PyTorch 14-Day LSTM → Linear Programming"
)

# Top KPI Row
c1, c2, c3, c4, c5 = st.columns(5)
c1.metric(
    "Live Checkout Propensity",
    f"{kpis['live_propensity_pct']}%",
    f"{kpis['active_sessions']} active sessions",
)
c2.metric(
    "Omnichannel Demand Index",
    f"{kpis['omnichannel_demand_index']} / 100",
    f"+{kpis['loyalty_checkins_24h']} loyalty check-ins",
)
c3.metric(
    "Predicted 14-Day Demand",
    f"{kpis['predicted_14d_demand']:,} units",
    "PyTorch LSTM",
)
c4.metric(
    "Online Store Revenue",
    f"${kpis['online_revenue']:,.2f}",
    f"{kpis['online_orders_count']} orders",
)
c5.metric(
    f"POS Revenue ({tenant['active_branch']})",
    f"${kpis['pos_revenue']:,.2f}",
    f"{kpis['pos_bills_count']} bills ({kpis['pos_units_sold_24h']} units)",
)

st.divider()

# Role-customized tabs
if is_director:
    tab_main, tab_opt, tab_audit = st.tabs(
        ["📈 Forecast & Live Streams", "⚙️ Supply Chain Optimization (LP)", "🛡️ RBAC Audit Trail"]
    )
else:
    tab_main, tab_opt = st.tabs(
        ["📈 Store Floor Forecast & POS Feed", "📦 Shelf Replenishment Controls"]
    )
    tab_audit = None

with tab_main:
    left_col, right_col = st.columns([1.35, 1.0])
    with left_col:
        st.subheader("14-Day Multi-Step Demand Forecast (PyTorch LSTM + Live ODI)")
        forecast_df = pd.DataFrame(
            {
                "Day": [f"Day {i + 1:02d}" for i in range(len(data["forecast_14d"]))],
                "Predicted Demand (Units)": data["forecast_14d"],
            }
        ).set_index("Day")
        st.line_chart(forecast_df, color="#2b7a2b")

    with right_col:
        st.subheader(f"Live Activity Feed ({tenant['active_branch']})")
        feed = data.get("activity_feed", [])
        if not feed:
            st.info("Browse FreshMart Online or ring up a POS bill to see live events.")
        else:
            feed_df = pd.DataFrame(
                [{"Channel": f["channel"], "SKU": f["sku"], "Activity": f["detail"]} for f in feed[:12]]
            )
            st.dataframe(feed_df, use_container_width=True, hide_index=True, height=300)

    if is_director and data.get("session_scores"):
        st.subheader("Active Online Session Propensity Scores (XGBoost)")
        st.dataframe(pd.DataFrame(data["session_scores"]), use_container_width=True, hide_index=True)

with tab_opt:
    st.subheader("Prescriptive Shelf Replenishment & Dynamic Pricing (Linear Programming)")
    recs = data.get("recommendations", [])
    if recs:
        cols_to_show = [
            "sku",
            "name",
            "category",
            "shelf_stock",
            "warehouse_stock",
            "reserved_online",
            "current_markdown_pct",
            "recommended_restock",
            "recommended_markdown_pct",
            "urgency",
        ]
        rec_df = pd.DataFrame(recs)[cols_to_show]
        rec_df.columns = [
            "SKU",
            "Product",
            "Category",
            "Shelf Stock",
            "Warehouse",
            "Online Reserved",
            "Active Markdown %",
            "Rec. Restock",
            "Rec. Markdown %",
            "Status",
        ]
        st.dataframe(rec_df, use_container_width=True, hide_index=True)

        st.markdown("#### Apply Prescriptive Action Live to MongoDB")
        if not perms["can_approve_markdowns"]:
            st.info(
                "Floor Manager permissions: You can **restock shelves** from warehouse inventory. "
                "Dynamic pricing markdowns require **Supply Chain Director** approval."
            )

        act_col1, act_col2, act_col3, act_col4 = st.columns([2, 1, 1, 1])
        sku_choices = {f"{r['sku']} — {r['name']}": r for r in recs}
        selected_label = act_col1.selectbox("Select SKU", list(sku_choices.keys()))
        sel_rec = sku_choices[selected_label]

        restock_val = act_col2.number_input(
            "Restock Shelf (units)",
            min_value=0,
            max_value=max(0, int(sel_rec["warehouse_stock"])),
            value=int(sel_rec["recommended_restock"]),
        )
        markdown_val = act_col3.number_input(
            "Set Markdown (%)",
            min_value=0.0,
            max_value=50.0,
            step=1.0,
            value=float(
                sel_rec["recommended_markdown_pct"]
                if perms["can_approve_markdowns"]
                else sel_rec["current_markdown_pct"]
            ),
            disabled=not perms["can_approve_markdowns"],
        )
        act_col4.markdown("<div style='height:28px'></div>", unsafe_allow_html=True)
        if act_col4.button("Apply Live", type="primary", use_container_width=True):
            try:
                res = api_request(
                    "POST",
                    "/api/v1/analytics/apply-action",
                    {
                        "sku": sel_rec["sku"],
                        "restock_qty": int(restock_val),
                        "markdown_pct": float(
                            markdown_val
                            if perms["can_approve_markdowns"]
                            else sel_rec["current_markdown_pct"]
                        ),
                    },
                    token=token,
                )
                st.success(
                    f"Applied by `{res['applied_by']}` ({res['role']}): "
                    f"Restocked +{res['restocked_units']} units (Shelf: {res['new_shelf_stock']}) "
                    f"& Markdown: {res['new_markdown_pct']}%."
                )
                time.sleep(0.5)
                st.rerun()
            except Exception as exc:
                st.error(f"Action blocked: {exc}")

if tab_audit is not None:
    with tab_audit:
        st.subheader("Supply Chain Director — RBAC Action Audit Log")
        try:
            audit_data = api_request("GET", "/api/v1/analytics/audit-logs", token=token)
            logs = audit_data.get("logs", [])
            if not logs:
                st.info("No restock or markdown actions have been applied yet.")
            else:
                st.dataframe(pd.DataFrame(logs), use_container_width=True, hide_index=True)
        except Exception as exc:
            st.error(f"Could not load audit logs: {exc}")

st.caption(f"Last synced at: `{data['updated_at']}`")

if auto_refresh:
    time.sleep(refresh_sec)
    st.rerun()
