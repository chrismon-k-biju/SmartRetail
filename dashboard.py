import base64
import json
import os
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
import pandas as pd
import streamlit as st

API_BASE = os.getenv("SMARTRETAIL_API_URL", "http://127.0.0.1:8000")
SESSION_FILE = Path(__file__).parent / ".streamlit" / ".active_session.json"

st.set_page_config(
    page_title="SmartRetail • Omnichannel Command Center",
    page_icon="🛒",
    layout="wide",
    initial_sidebar_state="expanded",
)

# High-contrast FreshMart light styling (works alongside .streamlit/config.toml)
st.markdown(
    """
    <style>
      .stApp, .stApp p, .stApp label, .stApp span, .stApp h1, .stApp h2, .stApp h3, .stApp h4 {
        color: #111827;
      }
      .block-container {
        padding-top: 1.4rem;
        padding-bottom: 2rem;
        max-width: 1320px;
      }
      .sr-hero {
        background: linear-gradient(120deg, #134219 0%, #1f6626 60%, #2b7a2b 100%);
        color: #ffffff !important;
        padding: 20px 26px;
        border-radius: 16px;
        margin-bottom: 18px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 12px;
        box-shadow: 0 10px 24px rgba(19, 66, 25, 0.16);
      }
      .sr-hero h1 {
        margin: 0;
        font-size: 1.65rem;
        font-weight: 800;
        color: #ffffff !important;
        letter-spacing: -0.02em;
      }
      .sr-hero p {
        margin: 4px 0 0 0;
        font-size: 0.9rem;
        color: #d7f0d4 !important;
      }
      .sr-pill {
        display: inline-block;
        background: rgba(255, 255, 255, 0.18);
        border: 1px solid rgba(255, 255, 255, 0.32);
        color: #ffffff !important;
        padding: 6px 14px;
        border-radius: 999px;
        font-size: 0.82rem;
        font-weight: 700;
      }
      div[data-testid="stMetric"] {
        background: #ffffff;
        border: 1px solid #dce8da;
        border-radius: 14px;
        padding: 14px 18px;
        box-shadow: 0 2px 10px rgba(17, 24, 39, 0.04);
      }
      div[data-testid="stMetricValue"] {
        color: #134219 !important;
        font-weight: 800;
      }
      div[data-testid="stVerticalBlockBorderWrapper"] {
        background: #ffffff;
        border-radius: 16px !important;
      }
      .sr-feed-item {
        background: #ffffff;
        border: 1px solid #dce8da;
        border-left: 4px solid #2b7a2b;
        border-radius: 10px;
        padding: 10px 14px;
        margin-bottom: 8px;
        font-size: 0.86rem;
        color: #111827 !important;
      }
      .sr-feed-item.pos {
        border-left-color: #d97706;
      }
      .sr-feed-meta {
        font-size: 0.75rem;
        color: #6b7280 !important;
        margin-top: 2px;
      }
      .sr-preview-box {
        background: #eef7ed;
        border: 1px solid #b9ddb5;
        border-radius: 12px;
        padding: 14px 16px;
        margin: 10px 0 14px 0;
        font-size: 0.9rem;
        color: #111827 !important;
      }
      .stButton > button[kind="primary"] {
        color: #ffffff !important;
      }
      .stButton > button[kind="primary"] p,
      .stButton > button[kind="primary"] span {
        color: #ffffff !important;
      }
    </style>
    """,
    unsafe_allow_html=True,
)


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


def format_time(iso_str: str) -> str:
    if not iso_str:
        return ""
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        return dt.strftime("%I:%M:%S %p")
    except Exception:
        return iso_str[:19]


def save_persisted_session(token: str, user: dict):
    try:
        SESSION_FILE.parent.mkdir(parents=True, exist_ok=True)
        SESSION_FILE.write_text(
            json.dumps({"token": token, "user": user}), encoding="utf-8"
        )
    except Exception:
        pass


def clear_persisted_session():
    try:
        if SESSION_FILE.exists():
            SESSION_FILE.unlink()
    except Exception:
        pass


def restore_persisted_session():
    if st.session_state.get("jwt_token") and st.session_state.get("user"):
        return
    if not SESSION_FILE.exists():
        return
    try:
        saved = json.loads(SESSION_FILE.read_text(encoding="utf-8"))
        saved_token = saved.get("token", "")
        if not saved_token:
            return
        res = api_request("GET", "/api/v1/auth/me", token=saved_token)
        u = res.get("user")
        if u and u.get("role") in ("floor_manager", "supply_chain_director"):
            st.session_state["jwt_token"] = saved_token
            st.session_state["user"] = u
            st.session_state["selected_branch"] = u.get("branch_id", "ALL")
        else:
            clear_persisted_session()
    except Exception:
        # Expired/invalid token or backend offline
        clear_persisted_session()


def do_login(email: str, password: str):
    res = api_request("POST", "/api/v1/auth/login", {"email": email, "password": password})
    user = res["user"]
    if user["role"] not in ("floor_manager", "supply_chain_director"):
        raise RuntimeError(
            "Only Supply Chain Directors and Floor Managers can sign in to this Dashboard."
        )
    st.session_state["jwt_token"] = res["token"]
    st.session_state["user"] = user
    st.session_state["selected_branch"] = user.get("branch_id", "ALL")
    save_persisted_session(res["token"], user)


for key, default in [
    ("jwt_token", ""),
    ("user", None),
    ("selected_branch", "ALL"),
    ("auto_refresh", True),
    ("refresh_sec", 6),
]:
    if key not in st.session_state:
        st.session_state[key] = default

restore_persisted_session()


def render_login_gate():
    st.markdown(
        """
        <div class="sr-hero">
          <div>
            <h1>🛒 SmartRetail Command Center</h1>
            <p>Real-Time Omnichannel Demand Forecasting &amp; Prescriptive Shelf Optimization</p>
          </div>
          <span class="sr-pill">🔒 Protected by PyJWT RBAC</span>
        </div>
        """,
        unsafe_allow_html=True,
    )

    _, col_center, _ = st.columns([1, 1.35, 1])

    with col_center:
        with st.container(border=True):
            st.subheader("Staff Sign In")
            st.caption(
                "Sign in with your Supply Chain Director or Floor Manager credentials."
            )
            with st.form("jwt_login_form"):
                email = st.text_input("Work Email", placeholder="Enter your work email")
                password = st.text_input("Password", type="password", placeholder="Enter your password")
                submitted = st.form_submit_button(
                    "Sign In", type="primary", use_container_width=True
                )
                if submitted:
                    try:
                        do_login(email, password)
                        st.rerun()
                    except Exception as exc:
                        st.error(f"Sign-in failed: {exc}")


if not st.session_state["jwt_token"] or not st.session_state["user"]:
    render_login_gate()
    st.stop()

token = st.session_state["jwt_token"]
user = st.session_state["user"]
role = user["role"]
is_director = role == "supply_chain_director"
role_label = "Supply Chain Director" if is_director else "Floor Manager"

# Sidebar
with st.sidebar:
    st.markdown(f"### 👤 {user['name']}")
    st.markdown(f"**Role:** `{role_label}`")
    st.caption(user["email"])

    if is_director:
        branch_options = ["ALL", "BRANCH_01", "BRANCH_02", "BRANCH_03"]
        branch_labels = {
            "ALL": "All Store Branches",
            "BRANCH_01": "Branch 01 — Freshville Main",
            "BRANCH_02": "Branch 02 — Downtown Market",
            "BRANCH_03": "Branch 03 — Westside Express",
        }
        cur_idx = (
            branch_options.index(st.session_state["selected_branch"])
            if st.session_state["selected_branch"] in branch_options
            else 0
        )
        selected_branch = st.selectbox(
            "Store Scope",
            branch_options,
            index=cur_idx,
            format_func=lambda x: branch_labels[x],
        )
        st.session_state["selected_branch"] = selected_branch
    else:
        selected_branch = user.get("branch_id", "BRANCH_01")
        st.session_state["selected_branch"] = selected_branch
        st.success(f"Branch Scope: **{selected_branch}**")

    if st.button("Sign Out", use_container_width=True):
        clear_persisted_session()
        st.session_state["jwt_token"] = ""
        st.session_state["user"] = None
        st.rerun()

    st.divider()
    st.markdown("#### 🔄 Live Updates")
    st.session_state["auto_refresh"] = st.toggle(
        "Auto-refresh metrics", value=st.session_state["auto_refresh"]
    )
    st.session_state["refresh_sec"] = st.slider(
        "Interval (seconds)", 3, 20, st.session_state["refresh_sec"]
    )

    with st.expander("🔑 Active JWT Claims"):
        st.json(decode_jwt_payload(token))

    st.divider()
    st.markdown("#### 🔗 Connected Apps")
    st.markdown("- [🛍️ FreshMart Online Store](http://localhost:8000)")
    st.markdown("- [🧾 Supermarket POS Billing](http://localhost:8000/#pos)")

# Hero Header
st.markdown(
    f"""
    <div class="sr-hero">
      <div>
        <h1>🛒 SmartRetail Command Center</h1>
        <p>Live Omnichannel Intelligence • Online Storefront + In-Store POS + PyTorch LSTM + Linear Programming</p>
      </div>
      <div>
        <span class="sr-pill">{'🏢 ' + role_label if is_director else '🏪 ' + role_label}</span>
        <span class="sr-pill">📍 {selected_branch}</span>
      </div>
    </div>
    """,
    unsafe_allow_html=True,
)


def render_staff_management_tab():
    st.subheader("👥 Floor Manager & POS Cashier Accounts")
    st.caption(
        "Create, reassign branch, reset passwords, disable, or remove staff accounts stored in MongoDB (`smartretail_db.users`)."
    )

    try:
        staff_res = api_request("GET", "/api/v1/auth/staff", token=token)
        staff_list = staff_res.get("staff", [])
    except Exception as exc:
        st.error(f"Could not load staff accounts: {exc}")
        return

    col_list, col_create = st.columns([1.35, 1.0], gap="large")

    with col_list:
        with st.container(border=True):
            st.markdown("#### Current Staff Directory")
            if staff_list:
                df = pd.DataFrame(
                    [
                        {
                            "Name": s["name"],
                            "Email": s["email"],
                            "Role": s["role"],
                            "Branch": s["branch_id"],
                            "Status": "🟢 Active" if s["is_active"] else "🔴 Disabled",
                        }
                        for s in staff_list
                    ]
                )
                st.dataframe(df, use_container_width=True, hide_index=True)

            managed = [s for s in staff_list if s["role"] in ("floor_manager", "cashier")]
            if managed:
                st.divider()
                st.markdown("#### Manage Existing Account")
                choice_map = {
                    f"{s['name']} ({s['email']} • {s['role']} • {s['branch_id']})": s
                    for s in managed
                }
                picked_label = st.selectbox("Select Staff Member", list(choice_map.keys()))
                picked = choice_map[picked_label]

                m1, m2, m3 = st.columns(3)
                branches = ["BRANCH_01", "BRANCH_02", "BRANCH_03"]
                b_idx = branches.index(picked["branch_id"]) if picked["branch_id"] in branches else 0
                new_branch = m1.selectbox("Assigned Branch", branches, index=b_idx)
                roles = ["floor_manager", "cashier"]
                r_idx = roles.index(picked["role"]) if picked["role"] in roles else 0
                new_role = m2.selectbox("Role", roles, index=r_idx)
                new_active = m3.checkbox("Account Active", value=picked["is_active"])

                reset_pw = st.text_input(
                    "Reset Password (optional, min 6 chars)",
                    type="password",
                    placeholder="Leave blank to keep current password",
                    key="staff_reset_pw",
                )

                btn1, btn2 = st.columns([2, 1])
                if btn1.button("Save Staff Changes", type="primary", use_container_width=True):
                    payload = {
                        "branch_id": new_branch,
                        "role": new_role,
                        "is_active": new_active,
                    }
                    if reset_pw.strip():
                        payload["new_password"] = reset_pw.strip()
                    try:
                        api_request(
                            "PATCH",
                            f"/api/v1/auth/staff/{picked['email']}",
                            payload,
                            token=token,
                        )
                        st.success(f"Updated account for {picked['email']}!")
                        st.rerun()
                    except Exception as exc:
                        st.error(f"Update failed: {exc}")

                if btn2.button("Delete Account", use_container_width=True):
                    try:
                        api_request("DELETE", f"/api/v1/auth/staff/{picked['email']}", token=token)
                        st.warning(f"Deleted account {picked['email']}.")
                        st.rerun()
                    except Exception as exc:
                        st.error(f"Delete failed: {exc}")

    with col_create:
        with st.container(border=True):
            st.markdown("#### ➕ Create New Staff Account")
            with st.form("create_staff_form", clear_on_submit=True):
                s_name = st.text_input("Full Name", placeholder="e.g. Arjun Menon")
                s_email = st.text_input("Work Email", placeholder="e.g. arjun.floor@smartretail.com")
                s_password = st.text_input("Temporary Password", type="password", placeholder="Min 6 characters")
                s_role = st.selectbox(
                    "Role",
                    ["floor_manager", "cashier"],
                    format_func=lambda r: "Floor Manager (Dashboard + POS)" if r == "floor_manager" else "POS Cashier (Billing Terminal Only)",
                )
                s_branch = st.selectbox("Assigned Branch", ["BRANCH_01", "BRANCH_02", "BRANCH_03"])
                create_btn = st.form_submit_button(
                    "Create Staff Account", type="primary", use_container_width=True
                )
                if create_btn:
                    try:
                        res = api_request(
                            "POST",
                            "/api/v1/auth/staff",
                            {
                                "name": s_name,
                                "email": s_email,
                                "password": s_password,
                                "role": s_role,
                                "branch_id": s_branch,
                            },
                            token=token,
                        )
                        st.success(
                            f"Created {res['staff']['role']} account for **{res['staff']['email']}** ({res['staff']['branch_id']})."
                        )
                        st.rerun()
                    except Exception as exc:
                        st.error(f"Could not create account: {exc}")


def render_live_workspace():
    try:
        data = api_request(
            "GET",
            f"/api/v1/analytics/live?branch_id={selected_branch}",
            token=token,
        )
    except Exception as exc:
        if "HTTP 401" in str(exc):
            st.warning("Your session expired. Please sign in again.")
            clear_persisted_session()
            st.session_state["jwt_token"] = ""
            st.session_state["user"] = None
            st.rerun()
        st.error(f"Cannot reach SmartRetail API at `{API_BASE}`: {exc}")
        return

    tenant = data["tenant_context"]
    perms = tenant["permissions"]
    kpis = data["kpis"]
    recs = data.get("recommendations", [])

    critical_count = sum(1 for r in recs if r["urgency"] == "Critical")
    moderate_count = sum(1 for r in recs if r["urgency"] == "Moderate")

    if critical_count > 0:
        st.warning(
            f"**Attention Needed:** {critical_count} product(s) are at or below shelf reorder level "
            f"and {moderate_count} more could use restocking."
        )
    else:
        st.success(
            f"**All Shelves Healthy:** Live Demand Index is **{kpis['omnichannel_demand_index']}/100** "
            f"across {len(recs)} active products."
        )

    c1, c2, c3, c4, c5 = st.columns(5)
    c1.metric(
        "Shopper Buy Intent",
        f"{kpis['live_propensity_pct']}%",
        f"{kpis['active_sessions']} active session(s)",
    )
    c2.metric(
        "Demand Index (ODI)",
        f"{kpis['omnichannel_demand_index']} / 100",
        f"{kpis['loyalty_checkins_24h']} loyalty check-in(s)",
    )
    c3.metric(
        "14-Day Expected Sales",
        f"{kpis['predicted_14d_demand']:,} units",
        "PyTorch LSTM Forecast",
    )
    c4.metric(
        "Online Store Sales",
        f"${kpis['online_revenue']:,.2f}",
        f"{kpis['online_orders_count']} online order(s)",
    )
    c5.metric(
        f"In-Store POS ({tenant['active_branch']})",
        f"${kpis['pos_revenue']:,.2f}",
        f"{kpis['pos_bills_count']} bill(s) • {kpis['pos_units_sold_24h']} units",
    )

    st.markdown("<div style='height:6px'></div>", unsafe_allow_html=True)

    if is_director:
        tab_overview, tab_actions, tab_staff, tab_audit = st.tabs(
            [
                "📈 Forecast & Live Feed",
                "⚙️ Shelf & Pricing Actions (LP)",
                "👥 Staff Management",
                "🛡️ Audit Trail",
            ]
        )
    else:
        tab_overview, tab_actions = st.tabs(
            ["📈 Store Forecast & Live Feed", "📦 Shelf Replenishment"]
        )
        tab_staff = None
        tab_audit = None

    with tab_overview:
        left_col, right_col = st.columns([1.4, 1.0], gap="large")

        with left_col:
            with st.container(border=True):
                st.subheader("14-Day Sales Forecast")
                forecast_vals = data["forecast_14d"]
                f1, f2, f3 = st.columns(3)
                f1.caption(f"Daily Avg: **{round(sum(forecast_vals)/len(forecast_vals))} units**")
                f2.caption(f"Peak Day: **{max(forecast_vals)} units**")
                f3.caption(f"Lowest Day: **{min(forecast_vals)} units**")

                forecast_df = pd.DataFrame(
                    {
                        "Day": [f"Day {i + 1:02d}" for i in range(len(forecast_vals))],
                        "Expected Units": forecast_vals,
                    }
                ).set_index("Day")
                st.line_chart(forecast_df, color="#2b7a2b", height=300)

        with right_col:
            with st.container(border=True):
                st.subheader("Live Storefront & POS Activity")
                feed = data.get("activity_feed", [])
                if not feed:
                    st.info("Browse FreshMart or ring up a POS bill to watch events stream in live.")
                else:
                    for item in feed[:7]:
                        is_pos = item["channel"] == "OFFLINE_POS"
                        badge = "🏪 In-Store POS" if is_pos else "🌐 Online Store"
                        cls = "sr-feed-item pos" if is_pos else "sr-feed-item"
                        st.markdown(
                            f"""
                            <div class="{cls}">
                              <div><strong>{badge}</strong> &bull; <code>{item['sku']}</code></div>
                              <div>{item['detail']}</div>
                              <div class="sr-feed-meta">{format_time(item.get('timestamp', ''))}</div>
                            </div>
                            """,
                            unsafe_allow_html=True,
                        )

        if is_director and data.get("session_scores"):
            with st.expander("🎯 Live Online Shopper Propensity Breakdown (XGBoost)", expanded=False):
                sess_df = pd.DataFrame(data["session_scores"])
                sess_df["propensity"] = (sess_df["propensity"] * 100).round(1).astype(str) + "%"
                st.dataframe(sess_df, use_container_width=True, hide_index=True)

    with tab_actions:
        with st.container(border=True):
            st.subheader("Inventory Health & Prescriptive Actions")
            if not recs:
                st.info("No active products found in MongoDB.")
            else:
                flt1, flt2, flt3 = st.columns([1.2, 1.2, 1.6])
                categories = ["All Categories"] + sorted({r["category"] for r in recs})
                cat_filter = flt1.selectbox("Filter by Category", categories)
                status_filter = flt2.selectbox(
                    "Filter by Stock Status", ["All Statuses", "Critical", "Moderate", "Optimal"]
                )
                search_sku = flt3.text_input("Search product or SKU", placeholder="e.g. Milk or SKU_001")

                filtered = []
                for r in recs:
                    if cat_filter != "All Categories" and r["category"] != cat_filter:
                        continue
                    if status_filter != "All Statuses" and r["urgency"] != status_filter:
                        continue
                    if search_sku.strip():
                        q = search_sku.strip().lower()
                        if q not in r["name"].lower() and q not in r["sku"].lower():
                            continue
                    filtered.append(r)

                status_map = {
                    "Critical": "🔴 Critical",
                    "Moderate": "🟡 Restock Soon",
                    "Optimal": "🟢 Healthy",
                }
                if filtered:
                    table_df = pd.DataFrame(
                        [
                            {
                                "SKU": r["sku"],
                                "Product": r["name"],
                                "Category": r["category"],
                                "Status": status_map.get(r["urgency"], r["urgency"]),
                                "On Shelf": r["shelf_stock"],
                                "Warehouse": r["warehouse_stock"],
                                "Reserved Online": r["reserved_online"],
                                "Price ($)": f"${r.get('online_price', 0):.2f}",
                                "Active Discount": f"{r['current_markdown_pct']:.0f}%",
                                "Suggested Restock": f"+{r['recommended_restock']}" if r["recommended_restock"] > 0 else "—",
                                "Suggested Discount": f"{r['recommended_markdown_pct']:.0f}%",
                            }
                            for r in filtered
                        ]
                    )
                    st.dataframe(table_df, use_container_width=True, hide_index=True, height=340)
                else:
                    st.info("No products match those filters.")

                st.divider()
                st.markdown("#### ⚡ Guided Live Action Panel")
                if not perms["can_approve_markdowns"]:
                    st.info(
                        "**Floor Manager Mode:** You can move stock from Warehouse → Shelf immediately. "
                        "Dynamic price markdowns require a **Supply Chain Director**."
                    )

                sku_choices = {
                    f"{r['sku']} — {r['name']} ({status_map.get(r['urgency'], r['urgency'])})": r
                    for r in recs
                }
                selected_label = st.selectbox("Choose a Product to Update", list(sku_choices.keys()))
                sel = sku_choices[selected_label]

                a1, a2 = st.columns(2)
                restock_val = a1.number_input(
                    "Units to Move from Warehouse → Shelf",
                    min_value=0,
                    max_value=max(0, int(sel["warehouse_stock"])),
                    value=int(sel["recommended_restock"]),
                )
                markdown_val = a2.number_input(
                    "Dynamic Price Discount (%)",
                    min_value=0.0,
                    max_value=50.0,
                    step=1.0,
                    value=float(
                        sel["recommended_markdown_pct"]
                        if perms["can_approve_markdowns"]
                        else sel["current_markdown_pct"]
                    ),
                    disabled=not perms["can_approve_markdowns"],
                )

                base_price = float(sel.get("online_price", 0))
                curr_eff = round(base_price * (1 - sel["current_markdown_pct"] / 100.0), 2)
                new_eff = round(
                    base_price
                    * (
                        1
                        - (markdown_val if perms["can_approve_markdowns"] else sel["current_markdown_pct"])
                        / 100.0
                    ),
                    2,
                )

                st.markdown(
                    f"""
                    <div class="sr-preview-box">
                      <strong>Live Preview for {sel['name']} ({sel['sku']}):</strong><br/>
                      📦 Shelf Stock: <strong>{sel['shelf_stock']}</strong> &rarr; <strong>{sel['shelf_stock'] + int(restock_val)}</strong> units
                      &nbsp;&nbsp;|&nbsp;&nbsp;
                      🏭 Warehouse: <strong>{sel['warehouse_stock']}</strong> &rarr; <strong>{sel['warehouse_stock'] - int(restock_val)}</strong> units
                      &nbsp;&nbsp;|&nbsp;&nbsp;
                      🏷️ Storefront &amp; POS Price: <strong>${curr_eff:.2f}</strong> &rarr; <strong>${new_eff:.2f}</strong>
                    </div>
                    """,
                    unsafe_allow_html=True,
                )

                if st.button("Apply Live to Website & POS", type="primary"):
                    try:
                        res = api_request(
                            "POST",
                            "/api/v1/analytics/apply-action",
                            {
                                "sku": sel["sku"],
                                "restock_qty": int(restock_val),
                                "markdown_pct": float(
                                    markdown_val
                                    if perms["can_approve_markdowns"]
                                    else sel["current_markdown_pct"]
                                ),
                            },
                            token=token,
                        )
                        st.success(
                            f"Updated {res['sku']} live! New Shelf Stock: {res['new_shelf_stock']} units • "
                            f"Active Discount: {res['new_markdown_pct']}%."
                        )
                    except Exception as exc:
                        st.error(f"Could not apply action: {exc}")

    if tab_staff is not None:
        with tab_staff:
            render_staff_management_tab()

    if tab_audit is not None:
        with tab_audit:
            with st.container(border=True):
                st.subheader("RBAC Action Audit Trail")
                st.caption("Every shelf restock and pricing approval recorded with JWT staff identity.")
                try:
                    audit_data = api_request("GET", "/api/v1/analytics/audit-logs", token=token)
                    logs = audit_data.get("logs", [])
                    if not logs:
                        st.info("No restock or markdown actions have been applied yet.")
                    else:
                        audit_df = pd.DataFrame(
                            [
                                {
                                    "Time": format_time(l.get("created_at", "")),
                                    "Staff": l.get("actor_name", l.get("actor_email")),
                                    "Role": l.get("actor_role"),
                                    "SKU": l.get("sku"),
                                    "Restocked": f"+{l.get('restocked_units', 0)}",
                                    "Discount Change": f"{l.get('previous_markdown_pct', 0)}% → {l.get('new_markdown_pct', 0)}%",
                                }
                                for l in logs
                            ]
                        )
                        st.dataframe(audit_df, use_container_width=True, hide_index=True)
                except Exception as exc:
                    st.error(f"Could not load audit logs: {exc}")

    st.caption(f"Last synced with MongoDB & ML models at {format_time(data['updated_at'])}")


if st.session_state["auto_refresh"]:
    @st.fragment(run_every=st.session_state["refresh_sec"])
    def _live_fragment():
        render_live_workspace()

    _live_fragment()
else:
    render_live_workspace()
