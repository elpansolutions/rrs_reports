import json

import frappe
from frappe import _
from frappe.utils import flt

HIDDEN_FIELDNAMES = {"warehouse", "item_group", "brand"}
VOUCHER_ITEM_DOCTYPES = (
	"Purchase Invoice",
	"Purchase Receipt",
	"Sales Invoice",
	"Delivery Note",
)


def apply_stock_ledger_override():
	import erpnext.stock.report.stock_ledger.stock_ledger as sl_report

	if getattr(sl_report.execute, "_rrs_patched", False):
		return

	original_execute = sl_report.execute

	def custom_execute(filters=None):
		columns, data = original_execute(filters)
		columns = _customize_columns(columns)
		_populate_mrp(data)
		return columns, data

	custom_execute._rrs_patched = True
	sl_report.execute = custom_execute


def _settings_key(report_name):
	return f"rrs_cols::{frappe.scrub(report_name or '')[:120]}"


def _get_saved_col_settings(report_name, user=None):
	user = user or frappe.session.user
	if not report_name or not user or user == "Guest":
		return {}
	raw = frappe.db.get_default(_settings_key(report_name), parent=user)
	if not raw:
		return {}
	try:
		data = json.loads(raw) if isinstance(raw, str) else raw
		return data if isinstance(data, dict) else {}
	except Exception:
		return {}


@frappe.whitelist()
def save_report_columns(report_name, hidden=None, order=None, added=None):
	if not report_name or frappe.session.user == "Guest":
		return {}

	if isinstance(hidden, str):
		hidden = json.loads(hidden or "[]")
	if isinstance(order, str):
		order = json.loads(order or "[]")
	if isinstance(added, str):
		added = json.loads(added or "[]")

	cur = _get_saved_col_settings(report_name)
	settings = {
		"configured": True,
		"hidden": hidden if hidden is not None else cur.get("hidden", []),
		"order": order if order is not None else cur.get("order", []),
		"added": added if added is not None else cur.get("added", []),
	}
	frappe.db.set_default(_settings_key(report_name), json.dumps(settings), parent=frappe.session.user)
	frappe.db.commit()
	return settings


@frappe.whitelist()
def run_query_report(
	report_name: str,
	filters: str | dict | None = None,
	user: str | None = None,
	ignore_prepared_report: bool = False,
	custom_columns: str | list | None = None,
	is_tree: bool = False,
	parent_field: str | None = None,
	are_default_filters: bool = True,
	js_filters: str | list | None = None,
):
	apply_stock_ledger_override()

	from frappe.desk.query_report import get_data_for_custom_field, run as original_run

	result = original_run(
		report_name=report_name,
		filters=filters,
		user=user,
		ignore_prepared_report=ignore_prepared_report,
		custom_columns=custom_columns,
		is_tree=is_tree,
		parent_field=parent_field,
		are_default_filters=are_default_filters,
		js_filters=js_filters,
	)

	if isinstance(result, dict) and isinstance(result.get("columns"), list):
		settings = _get_saved_col_settings(report_name, user=user)
		if settings:
			_apply_saved_columns_to_result(result, settings, get_data_for_custom_field)
			result["_rrs_col_settings"] = settings

	return result


def _apply_saved_columns_to_result(result, settings, get_data_for_custom_field):
	columns = result.get("columns") or []
	rows = result.get("result") or []

	added = settings.get("added") or []
	if added:
		existing = {c.get("fieldname") for c in columns if isinstance(c, dict)}
		for spec in added:
			if not isinstance(spec, dict) or not spec.get("col_fieldname"):
				continue
			col_fn = spec["col_fieldname"]
			if col_fn not in existing:
				col_def = {
					"fieldname": col_fn,
					"fieldtype": spec.get("fieldtype") or "Data",
					"label": spec.get("label") or spec.get("field") or col_fn,
					"options": spec.get("options"),
					"width": 100,
					"is_custom_column": True,
				}
				insert_after = spec.get("insert_after")
				idx = next(
					(i for i, c in enumerate(columns) if isinstance(c, dict) and c.get("fieldname") == insert_after),
					-1,
				)
				if idx >= 0:
					columns.insert(idx + 1, col_def)
				else:
					columns.append(col_def)
				existing.add(col_fn)

			link_fn = spec.get("link_fieldname")
			doctype = spec.get("doctype")
			field = spec.get("field")
			if link_fn and doctype and field and rows:
				names = {
					r.get(link_fn)
					for r in rows
					if isinstance(r, dict) and r.get(link_fn)
				}
				if names:
					try:
						custom_data = get_data_for_custom_field(doctype, field, list(names)) or {}
						for r in rows:
							if isinstance(r, dict) and r.get(link_fn) is not None:
								r[col_fn] = custom_data.get(r[link_fn])
					except Exception:
						pass

	order = settings.get("order") or []
	if order:
		rank = {fn: i for i, fn in enumerate(order)}
		columns.sort(key=lambda c: rank.get(c.get("fieldname"), 999999) if isinstance(c, dict) else 999999)

	if settings.get("configured"):
		hidden = set(settings.get("hidden") or [])
		for col in columns:
			if isinstance(col, dict) and col.get("fieldname"):
				col["hidden"] = 1 if col["fieldname"] in hidden else 0

	result["columns"] = columns


def _customize_columns(columns):
	filtered = [col for col in columns if col.get("fieldname") not in HIDDEN_FIELDNAMES]
	mrp_col = {
		"label": _("MRP"),
		"fieldname": "mrp",
		"fieldtype": "Currency",
		"width": 100,
		"options": "Company:company:default_currency",
	}

	for idx, col in enumerate(filtered):
		if col.get("fieldname") == "stock_uom":
			filtered.insert(idx + 1, mrp_col)
			return filtered

	filtered.append(mrp_col)
	return filtered


def _populate_mrp(data):
	if not data:
		return

	batch_nos = {row.get("batch_no") for row in data if isinstance(row, dict) and row.get("batch_no")}
	batch_mrp_map = {}
	if batch_nos and frappe.db.has_column("Batch", "custom_custom_mrp"):
		for b in frappe.get_all(
			"Batch",
			filters={"name": ["in", list(batch_nos)]},
			fields=["name", "custom_custom_mrp"],
		):
			if flt(b.custom_custom_mrp):
				batch_mrp_map[b.name] = flt(b.custom_custom_mrp)

	bundle_nos = {
		row.get("serial_and_batch_bundle")
		for row in data
		if isinstance(row, dict) and row.get("serial_and_batch_bundle") and not row.get("batch_no")
	}
	bundle_mrp_map = {}
	if bundle_nos and frappe.db.has_column("Batch", "custom_custom_mrp"):
		rows = frappe.db.sql(
			"""
			SELECT sbe.parent AS bundle, b.custom_custom_mrp AS mrp
			FROM `tabSerial and Batch Entry` sbe
			INNER JOIN `tabBatch` b ON b.name = sbe.batch_no
			WHERE sbe.parent IN %(bundles)s
			  AND IFNULL(b.custom_custom_mrp, 0) > 0
			""",
			{"bundles": list(bundle_nos)},
			as_dict=True,
		)
		for r in rows:
			bundle_mrp_map.setdefault(r.bundle, flt(r.mrp))

	voucher_map = {}
	for dt in VOUCHER_ITEM_DOCTYPES:
		vouchers = {
			row.get("voucher_no")
			for row in data
			if isinstance(row, dict) and row.get("voucher_type") == dt and row.get("voucher_no")
		}
		if not vouchers:
			continue
		child_dt = f"{dt} Item"
		if not frappe.db.has_column(child_dt, "custom_mrp"):
			continue
		for item in frappe.get_all(
			child_dt,
			filters={"parent": ["in", list(vouchers)]},
			fields=["parent", "item_code", "custom_mrp"],
		):
			if flt(item.custom_mrp):
				voucher_map.setdefault((dt, item.parent, item.item_code), flt(item.custom_mrp))

	for row in data:
		if not isinstance(row, dict):
			continue
		mrp = None
		if row.get("batch_no") in batch_mrp_map:
			mrp = batch_mrp_map[row["batch_no"]]
		elif row.get("serial_and_batch_bundle") in bundle_mrp_map:
			mrp = bundle_mrp_map[row["serial_and_batch_bundle"]]
		elif (row.get("voucher_type"), row.get("voucher_no"), row.get("item_code")) in voucher_map:
			mrp = voucher_map[(row["voucher_type"], row["voucher_no"], row["item_code"])]

		if mrp is not None:
			row["mrp"] = mrp
