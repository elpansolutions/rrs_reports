__version__ = "0.0.1"

try:
	from rrs_reports.stock_ledger_override import apply_stock_ledger_override

	apply_stock_ledger_override()
except Exception:
	pass
