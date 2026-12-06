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
